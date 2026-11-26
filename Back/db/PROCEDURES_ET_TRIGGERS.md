# Procédures stockées et triggers de la base

Ce document décrit le comportement de la base MySQL/MariaDB du projet.
Les procédures stockées sont appelées avec `CALL`; les triggers s'exécutent
automatiquement lors d'une opération SQL.

> Point important : l'application Node.js authentifie les utilisateurs et fournit
> leur identifiant aux procédures. Les paramètres SQL ne remplacent pas une
> vérification d'authentification côté API.

## Statuts des commandes

| Code | Libellé |
|---|---|
| 1 | En attente |
| 2 | Affectée |
| 3 | En préparation |
| 4 | Préparée |
| 5 | Expédiée |
| 6 | Annulée |

Transitions normales :

```text
1 -> 2 -> 3 -> 4 -> 5
1 -> 6
2 -> 6
3 -> 2 pour une réaffectation
3 -> 6
```

## Triggers

### Adresses et rôles

| Trigger | Événement | Fonction |
|---|---|---|
| `trg_client_bu` | `BEFORE UPDATE` sur `Client` | Empêche de retirer ou archiver l'adresse principale d'un client. |
| `trg_carnet_adresse_bu` | `BEFORE UPDATE` sur `Carnet_Adresse` | Interdit l'archivage de l'adresse principale. Une autre adresse doit d'abord être choisie. |
| `trg_client_bi` | `BEFORE INSERT` sur `Client` | Refuse l'identifiant s'il appartient déjà à un préparateur ou à un gestionnaire. |
| `trg_preparateur_bi` | `BEFORE INSERT` sur `Preparateur` | Refuse l'identifiant s'il appartient déjà à un client ou à un gestionnaire. |
| `trg_gestionnaire_bi` | `BEFORE INSERT` sur `Gestionnaire` | Refuse l'identifiant s'il appartient déjà à un client ou à un préparateur. |

Ces triggers imposent une **héritage exclusif** : chaque utilisateur possède
exactement un rôle.

### Comptes

| Trigger | Événement | Fonction |
|---|---|---|
| `trg_utilisateurs_bu` | `BEFORE UPDATE` sur `Utilisateurs` | Empêche toute modification du statut d'un compte anonymisé supprimé vers `actif` ou `inactif`. |

### Commandes

| Trigger | Événement | Fonction |
|---|---|---|
| `trg_commande_bi` | `BEFORE INSERT` sur `Commande` | Vérifie que le client est actif. Lors d'une affectation initiale, vérifie que le gestionnaire supervise réellement le préparateur. |
| `trg_commande_bu` | `BEFORE UPDATE` sur `Commande` | Rend le client et l'adresse immuables. Lors d'une affectation ou réaffectation, vérifie supervision, compte actif, présence du jour et limite de trois commandes en cours. |
| `trg_commande_ai` | `AFTER INSERT` sur `Commande` | Ajoute automatiquement le statut initial `En attente`, sauf pendant un import historique. |
| `trg_commande_au` | `AFTER UPDATE` sur `Commande` | Crée une notification persistée lorsque un préparateur est affecté à une commande. |

La limite de trois commandes en cours concerne les statuts `Affectée` et
`En préparation`.

### Historique des statuts

| Trigger | Événement | Fonction |
|---|---|---|
| `trg_memoriser_bi` | `BEFORE INSERT` sur `Memoriser` | Vérifie le premier statut, l'ordre des transitions, la chronologie, l'affectation du préparateur, la présence d'au moins une ligne, le scan complet et l'impression du ticket. |
| `trg_memoriser_ai` | `AFTER INSERT` sur `Memoriser` | Notifie le client à partir du statut `Affectée`. Si le client annule, notifie aussi son gestionnaire. |

En mode import historique, les contrôles sont différés à
`controle_coherence()`. Cela permet de charger les données dans un ordre adapté
à l'import plutôt que selon les transitions en temps réel.

### Lignes de commande

| Trigger | Événement | Fonction |
|---|---|---|
| `trg_regrouper_bi` | `BEFORE INSERT` sur `Regrouper` | Interdit l'ajout d'une ligne après prise en charge et refuse un produit indisponible. |
| `trg_regrouper_bu` | `BEFORE UPDATE` sur `Regrouper` | Rend le produit, la commande et le prix immuables. Interdit une quantité modifiée après prise en charge et empêche les scans hors statut `En préparation`. |
| `trg_regrouper_au` | `AFTER UPDATE` sur `Regrouper` | Lors d'un nouveau scan, inscrit l'action dans `Historique_Produit` et crée une sortie de stock négative. |

### Stock et produits

| Trigger | Événement | Fonction |
|---|---|---|
| `trg_mouvement_bi` | `BEFORE INSERT` sur `Mouvement_Stock` | Empêche une sortie dont le total ferait passer le stock sous zéro. |
| `trg_mouvement_ai` | `AFTER INSERT` sur `Mouvement_Stock` | Applique le mouvement au produit, désactive un produit épuisé et prévient les gestionnaires actifs si le stock passe sous le seuil. |
| `trg_produit_bi` | `BEFORE INSERT` sur `Produit` | Exige un stock initial nul. Le stock initial doit être créé par un mouvement de stock. |
| `trg_produit_bu` | `BEFORE UPDATE` sur `Produit` | Interdit toute modification directe du stock et refuse de rendre disponible un produit dont le stock est nul. |

Les mises à jour internes du stock utilisent une variable de session
`@stock_via_mouvement` pour autoriser temporairement `trg_mouvement_ai`.

### Historique produit et tickets

| Trigger | Événement | Fonction |
|---|---|---|
| `trg_historique_bi` | `BEFORE INSERT` sur `Historique_Produit` | Exige un EAN pour un scan. Autorise un signalement uniquement sur une commande affectée ou en préparation. |
| `trg_historique_ai` | `AFTER INSERT` sur `Historique_Produit` | Crée une notification pour le gestionnaire de la commande et les gestionnaires qui supervisent le préparateur. |
| `trg_ticket_bi` | `BEFORE INSERT` sur `Ticket` | Interdit l'impression d'un ticket si aucun préparateur n'est affecté. |

Les triggers ayant pour finalité d'envoyer une notification ne garantissent
pas une livraison temps réel : ils écrivent dans `Notification`. Pour du
WebSocket, le backend doit aussi émettre l'événement côté application.

## Procédures stockées

### Comptes et droits

#### Inscription d'un client

La table temporaire est créée par `creation_bdd_v3.sql`. Pour une base qui
existe déjà, exécuter `OTP_INSCRIPTION.sql`. Configurer `RESEND_API_KEY` et
`RESEND_FROM_EMAIL` dans `Back/.env`.

- `POST /user/register` reçoit les informations du client et envoie un code
  à six chiffres. Il ne crée pas encore le compte; il répond `202`.
- `POST /user/verify_email` reçoit `{ "email": "...", "code": "123456" }`.
  Si le code est valide, il crée le compte et l'adresse principale; le client
  peut ensuite se connecter.

Le code expire après 10 minutes, est limité à cinq tentatives et ne peut être
renvoyé qu'une fois par minute.

#### `creer_client`

```sql
CALL creer_client(
  p_id, p_email, p_mdp, p_telephone, p_nom, p_prenom,
  p_numero, p_rue, p_code_postal, p_ville
);
```

Crée dans une seule transaction l'utilisateur, son rôle client, son adresse
principale et la référence vers cette adresse. Toutes les données de l'adresse
sont obligatoires.

#### `creer_preparateur`

```sql
CALL creer_preparateur(
  p_gestionnaire, p_id, p_email, p_mdp,
  p_telephone, p_nom, p_prenom
);
```

Vérifie que le gestionnaire existe, crée le compte préparateur, établit la
supervision et inscrit son statut actif initial dans `Modifier`.

#### `creer_gestionnaire`

```sql
CALL creer_gestionnaire(p_id, p_email, p_mdp, p_telephone, p_nom, p_prenom);
```

Crée dans une seule transaction l'utilisateur et son rôle gestionnaire.

#### `changer_statut_compte`

```sql
CALL changer_statut_compte(p_gestionnaire, p_utilisateur, p_statut);
```

Permet au gestionnaire actif de passer un compte à `actif` ou `inactif`.
Refuse de modifier un compte supprimé/anonymisé. Pour les préparateurs,
l'opération est enregistrée dans `Modifier`.

#### `anonymiser_utilisateur`

```sql
CALL anonymiser_utilisateur(p_id);
```

Remplace les données personnelles par des valeurs anonymes, rend le mot de passe
inutilisable, anonymise l'ensemble du carnet d'adresses, supprime les
notifications et invalide les demandes de réinitialisation. Le compte passe au
statut `supprime` et ne peut jamais être réactivé.

### Mot de passe oublié

Le backend Node.js doit générer le jeton aléatoire et effectuer les hachages.
La base ne reçoit que l'empreinte SHA-256 pour les demandes et le hachage
Argon2 pour les nouveaux mots de passe. Configurer `RESEND_API_KEY`,
`RESEND_FROM_EMAIL` (ou `RESEND_FROM` pour compatibilité) et `FRONTEND_URL`
(ou `FRONTEND_ORIGIN`) dans `Back/.env`.

#### `demander_reinitialisation_mdp`

```sql
CALL demander_reinitialisation_mdp(p_email, p_token_hash);
```

Enregistre une empreinte pendant 60 minutes pour un compte actif. Une nouvelle
demande remplace les jetons précédents, sauf si une demande a été faite depuis
moins d'une minute. L'appel retourne `autorise`.

Le même résultat est retourné pour une adresse inconnue ou pour un délai
insuffisant afin de ne pas révéler l'existence d'un compte.

#### `verifier_jeton_mdp`

```sql
CALL verifier_jeton_mdp(p_token_hash);
```

Retourne `valide = 1` si le jeton existe, n'est pas expiré et appartient à un
compte actif.

#### `reinitialiser_mdp`

```sql
CALL reinitialiser_mdp(p_token_hash, p_nouveau_mdp_hash);
```

Consomme atomiquement le jeton, remplace le mot de passe par le hachage Argon2
fourni par Node.js, invalide les autres jetons du compte et retourne son e-mail.
Un second appel avec le même jeton échoue.

#### `annuler_reinitialisation_mdp`

```sql
CALL annuler_reinitialisation_mdp(p_token_hash);
```

Supprime un jeton lorsque l'envoi du lien a échoué.

#### `purger_reinitialisations_mdp`

```sql
CALL purger_reinitialisations_mdp();
```

Supprime tous les jetons expirés. Peut être exécutée périodiquement par une
tâche planifiée.

### Profil

#### `modifier_profil`

```sql
CALL modifier_profil(p_utilisateur, p_nom, p_prenom, p_email, p_telephone);
```

Modifie le nom, le prénom, l'e-mail et le téléphone d'un compte actif.
Vérifie que l'e-mail et le téléphone ne sont pas déjà utilisés.

#### `changer_mdp_connecte`

```sql
CALL changer_mdp_connecte(p_utilisateur, p_nouveau_mdp_hash);
```

Remplace le mot de passe d'un compte actif après vérification de l'ancien
mot de passe par l'application. Cette procédure invalide aussi les liens de
réinitialisation en attente.

#### `modifier_compte`

```sql
CALL modifier_compte(
  p_utilisateur, p_nom, p_prenom, p_email, p_telephone,
  p_nouveau_mdp_hash
);
```

Regroupe la modification du profil et du mot de passe. Le nouveau mot de passe
est facultatif. L'application doit déjà avoir validé l'ancien mot de passe.

### Carnet d'adresses

| Procédure | Appel | Fonction |
|---|---|---|
| `ajouter_adresse` | `CALL ajouter_adresse(client, numero, rue, code_postal, ville, principale, @id);` | Ajoute une adresse ou réactive une adresse archivée. Retourne son identifiant dans `@id`. Peut la définir comme adresse principale. |
| `modifier_adresse` | `CALL modifier_adresse(client, adresse, numero, rue, code_postal, ville);` | Modifie une adresse appartenant au client, sans créer de doublon. |
| `definir_adresse_principale` | `CALL definir_adresse_principale(client, adresse);` | Change l'adresse principale. L'ancienne reste disponible dans le carnet. |
| `supprimer_adresse` | `CALL supprimer_adresse(client, adresse);` | Supprime une adresse sans historique. Si elle a été utilisée par une commande, elle est archivée. Refuse la suppression de l'adresse principale. |

### Commandes

#### `creer_commande`

```sql
CALL creer_commande(p_client, p_adresse, @id_commande);
```

Crée une commande pour une adresse appartenant au client. Si l'adresse est
`NULL`, l'adresse principale est utilisée. Le trigger `trg_commande_ai`
enregistre immédiatement le statut `En attente`.

#### `ajouter_ligne_commande`

```sql
CALL ajouter_ligne_commande(p_commande, p_ean, p_quantite);
```

Ajoute un produit disponible à une commande ou augmente sa quantité déjà
existante. Vérifie la disponibilité du produit et que la quantité demandée
n'excède pas le stock. Le prix est copié depuis le catalogue.

#### `annuler_commande`

```sql
CALL annuler_commande(p_commande, p_utilisateur);
```

Le client peut annuler aux statuts `En attente` ou `Affectée`. Le gestionnaire
peut aussi annuler jusqu'au statut `En préparation`. Une commande préparée
ou livrée ne peut plus être annulée.

### Affectation

#### `affecter_commande`

```sql
CALL affecter_commande(p_commande, p_preparateur, p_gestionnaire);
```

Affecte ou réaffecte une commande. Les contrôles sont vérifiés par les
triggers : supervision, préparateur actif, présence et nombre de commandes
en cours. Lors du passage de `En attente` ou de la réaffectation depuis
`En préparation`, la procédure ajoute le statut `Affectée`.

### Préparation

#### `pointer_presence`

```sql
CALL pointer_presence(p_preparateur);
```

Enregistre une présence pour le jour courant. Le préparateur doit être actif
et ne peut pas pointer deux fois le même jour.

#### `scanner_produit`

```sql
CALL scanner_produit(p_commande, p_ean, p_preparateur);
```

Vérifie que la commande appartient au préparateur et contient encore des unités
du produit. Au premier scan, passe la commande en `En préparation`, puis
incrémente la quantité scannée. La transaction rassemble le changement de
statut et le scan. Le trigger associé inscrit le mouvement de stock.

#### `imprimer_ticket`

```sql
CALL imprimer_ticket(p_commande, p_preparateur, @id_ticket);
```

Vérifie l'affectation du préparateur, puis retourne le prochain numéro de ticket
pour cette commande.

#### `changer_statut_commande`

```sql
CALL changer_statut_commande(p_commande, p_utilisateur, p_statut);
```

Permet au préparateur affecté ou à un gestionnaire de passer une commande aux
statuts `En préparation`, `Préparée` ou `Livrée`. Les statuts `Affectée` et
`Annulée` doivent être gérés par leurs procédures dédiées.

#### `signaler_probleme`

```sql
CALL signaler_probleme(
  p_commande, p_utilisateur, p_ean,
  p_motif, p_commentaire
);
```

Journalise un problème sur un produit ou sur toute la commande. Le produit,
lorsqu'il est indiqué, doit appartenir à la commande. Cette action crée une
entrée dans `Historique_Produit` et des notifications aux gestionnaires
concernés.

### Stock

#### `enregistrer_mouvement_stock`

```sql
CALL enregistrer_mouvement_stock(p_ean, p_utilisateur, p_quantite, p_motif);
```

Réservée aux gestionnaires. Une quantité positive représente une entrée et une
quantité négative une sortie. Le trigger correspondant vérifie puis applique
le mouvement au stock.

### Notifications

#### `marquer_notifications_lues`

```sql
CALL marquer_notifications_lues(p_utilisateur);
```

Marque comme lues toutes les notifications non lues de l'utilisateur.

### Contrôle de cohérence

#### `controle_coherence`

```sql
CALL controle_coherence();
```

Retourne une ligne par règle avec le nombre d'anomalies trouvées.

Les contrôles portent notamment sur :

- l'héritage exclusif des rôles ;
- les adresses principales absentes ou archivée ;
- le statut initial des commandes ;
- les commandes sans ligne ;
- la chronologie et les transitions des statuts ;
- l'affectation des préparateurs ;
- la supervision gestionnaire/préparateur ;
- les produits scannés pour les commandes préparées ou livrées ;
- les tickets manquants ;
- l'égalité entre le stock et la somme des mouvements ;
- les affectations à des préparateurs absents.

L'objectif après un import est d'obtenir `nb = 0` pour toutes les lignes.

## Procédure technique temporaire

`_ajouter_fk_adresse_principale()` est utilisée uniquement lors de l'exécution
du script de création pour ajouter la clé étrangère circulaire de
`Client.id_adresse_principale` vers `Carnet_Adresse`.

Elle vérifie l'existence de la contrainte dans `information_schema`, puis crée
la contrainte seulement si nécessaire. Elle est supprimée avec
`DROP PROCEDURE` à la fin de son exécution et ne fait pas partie des services
appelés par l'application.
