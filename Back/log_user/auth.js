const express = require("express");
const Router = express.Router();
const chiffrement = require("node:crypto");
const { Resend } = require("resend");
const argon2 = require("argon2");
const JWT = require("jsonwebtoken");
const { JWT_SECRET } = process.env;
const db = require("../db/config");
const RecupRole = require("../middleware/autorisations");
const { verificationToken, verifierTokenOptionnel} = require("../middleware/authentification");
const EMAIL_EXPEDITEUR = process.env.RESEND_FROM_EMAIL || process.env.RESEND_FROM;
const URL_FRONTEND = process.env.FRONTEND_URL || process.env.FRONTEND_ORIGIN;

const DUREE_MAX_JETON_SECONDES = process.env.MAX_TOKEN_LIFETIME_SECONDS
    ? parseInt(process.env.MAX_TOKEN_LIFETIME_SECONDS, 10)
    : 60 * 60;
const DUREE_INACTIVITE_SECONDES = process.env.IDLE_TIMEOUT_SECONDS
    ? parseInt(process.env.IDLE_TIMEOUT_SECONDS, 10)
    : 15 * 60;
const DUREE_REINITIALISATION_MDP_MINUTES = 30;
const MESSAGE_REINITIALISATION_MDP =
    "Si un compte est associé à cette adresse, un lien de réinitialisation va être envoyé.";
const DUREE_VALIDITE_CODE_MINUTES = 10;
const NOMBRE_MAX_TENTATIVES_CODE = 5;
const MDP_ERREUR_FORMAT =
    "Le mot de passe doit contenir au moins 12 caractères, "
    + "une majuscule, une minuscule, un chiffre et un caractère spécial";
const LIEN_MDP_EXPIRATION = "Le lien de réinitialisation est invalide ou expiré";
const IDENTIFIANT_UTILISE =
    "Cet identifiant, cette adresse e-mail ou ce téléphone est déjà utilisé.";

const estValideMDP = (motDePasse) =>
    typeof motDePasse === "string" &&
    motDePasse.length >= 12 &&
    /[A-Z]/.test(motDePasse) &&
    /[a-z]/.test(motDePasse) &&
    /[0-9]/.test(motDePasse) &&
    /[^A-Za-z0-9]/.test(motDePasse);


Router.post("/login", async (req, res) => {
    const { identifiant, mot_de_passe } = req.body || {};
    if (!identifiant || typeof mot_de_passe !== "string" || mot_de_passe.length === 0) {
        return res.status(400).json({ error: "Identifiant et mot de passe requis" });
    }
    try {
        const [lignes] = await db.query(
            `SELECT id_utilisateur, mot_de_passe, role
             FROM Vue_Authentification
             WHERE id_utilisateur = ?
             AND statut_compte = 'actif'`,
            [identifiant]
        );
        if (lignes.length === 0) {
            return res.status(404).json({ error: "Identifiant ou mot de passe incorrect" });
        }
        if (lignes.length > 1){
            return res.status(406).json({error: "Entrée impossible"});
        }

        const utilisateur = lignes[0];
        if (!(await argon2.verify(utilisateur.mot_de_passe, mot_de_passe))) {
            return res.status(401).json({ error: "Identifiant ou mot de passe incorrect" });
        }

        if (!JWT_SECRET) {
            console.error("JWT_SECRET n'est pas définie dans l'environnement.");
            return res.status(500).json({ error: "La configuration du serveur est incomplète" });
        }

        if (!utilisateur.role) {
            return res.status(403).json({ error: "Aucun rôle attribué à cet utilisateur" });
        }

        const maintenant = Math.floor(Date.now() / 1000);
        const jeton = JWT.sign(
            {
                id: utilisateur.id_utilisateur,
                role: utilisateur.role,
                lastActivity: maintenant
            },
            JWT_SECRET,
            { expiresIn: DUREE_MAX_JETON_SECONDES }
        );
        res.cookie("token", jeton, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: DUREE_INACTIVITE_SECONDES * 1000
        });
        res.json({ message: "Connexion réussie" });
    } catch (erreur) {
        console.error("Erreur lors de la connexion :", erreur);
        res.status(500).json({ error: "Impossible de se connecter" });
    }
});

Router.post("/logout", verifierTokenOptionnel, (req, res) => {
    if (req.cookies.token) {
        res.clearCookie("token");
    }
    res.json({ message: "Déconnexion réussie" });
});


Router.patch("/my_account", verificationToken, RecupRole.autRole(["client", "preparateur", "gestionnaire"]),
    async (req, res) => {

        const donnees = req.body || {};
        
        if (donnees.id_utilisateur !== undefined) {
            return res.status(400).json({
                error: "id_utilisateur ne peut pas être modifié"
            });
        }

    const modificationProfil = ["nom", "prenom", "email", "telephone"].some((champ) => donnees[champ] !== undefined);

    const modificationMotDePasse = donnees.mot_de_passe !== undefined;

    if (!modificationProfil && !modificationMotDePasse) {
        return res.status(400).json({ error: "Aucun champ modifiable fourni" });
    }

    if (donnees.nom !== undefined) {
        if (typeof donnees.nom !== "string") {
            return res.status(400).json({ error: "Le nom doit être du texte" });
        }
    }

    if (donnees.prenom !== undefined) {
        if (typeof donnees.prenom !== "string") {
            return res.status(400).json({ error: "Le prénom doit être du texte" });
        }
    }

    if (donnees.email !== undefined) {
        if (typeof donnees.email !== "string") {
            return res.status(400).json({ error: "L'email doit être du texte" });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donnees.email)) {
            return res.status(400).json({ error: "L'email doit être une adresse email valide" });
        }
    }

    if (donnees.telephone !== undefined) {
        if (typeof donnees.telephone !== "string") {
            return res.status(400).json({ error: "Le téléphone doit être du texte" });
        }
    }

    if (modificationMotDePasse) {
        if (
            typeof donnees.mot_de_passe !== "string" || donnees.mot_de_passe.length === 0 || donnees.mot_de_passe.trim().length === 0
        ) {
            return res.status(400).json({ error: "Le nouveau mot de passe est requis" });
        }
        if (typeof donnees.ancien_mot_de_passe !== "string") {
            return res.status(400).json({ error: "L'ancien mot de passe est requis" });
        }
        if (!estValideMDP(donnees.mot_de_passe)) {
            return res.status(400).json({ error: MDP_ERREUR_FORMAT });
        }
    }

    try {
        const [lignes] = await db.query(
            `SELECT mot_de_passe, email, nom, prenom, telephone
             FROM Vue_Profil_Utilisateur
             WHERE id_utilisateur = ?
             AND statut_compte = 'actif'`,
            [req.user.id]
        );
        if (lignes.length !== 1) {
            return res.status(404).json({ error: "Utilisateur non trouvé" });
        }

        let empreinteMotDePasse = null;
        if (modificationMotDePasse) {
            if (!(await argon2.verify(lignes[0].mot_de_passe, donnees.ancien_mot_de_passe))
            ) {
                return res.status(401).json({ error: "Ancien mot de passe incorrect" });
            }
            empreinteMotDePasse = await argon2.hash(donnees.mot_de_passe);
        }

        await db.query(
            "CALL modifier_compte(?, ?, ?, ?, ?, ?)",
            [
                req.user.id,
                donnees.nom === undefined ? lignes[0].nom : donnees.nom,
                donnees.prenom === undefined ? lignes[0].prenom : donnees.prenom,
                donnees.email === undefined ? lignes[0].email : donnees.email,
                donnees.telephone === undefined ? lignes[0].telephone : donnees.telephone,
                empreinteMotDePasse
            ]
        );

        res.json({ message: "Compte mis à jour avec succès" });
    } catch (erreur) {
        console.error("Erreur lors de la mise à jour du compte :", erreur);
        res.status(500).json({ error: "Impossible de mettre à jour le compte" });
    }
});



// Demande un lien de réinitialisation sans révéler si l'adresse possède un compte.
Router.post("/mdp_oublie", async (req, res) => {
    const { email } = req.body || {};
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return res.json({ message: MESSAGE_REINITIALISATION_MDP });
    }


    if (
        !process.env.RESEND_API_KEY || !EMAIL_EXPEDITEUR || !URL_FRONTEND
    ) {
        console.error(
            "RESEND_API_KEY, RESEND_FROM_EMAIL (ou RESEND_FROM) et "
            + "FRONTEND_URL (ou FRONTEND_ORIGIN) doivent être configurées."
        );
        return res.status(503).json({
            error: "Le service de réinitialisation n'est pas configuré"
        });
    }

    let tokenHash;
    try {
        const token = chiffrement.randomBytes(32).toString("hex");
        // La base ne conserve que l'empreinte du jeton ; le jeton brut est envoyé par e-mail.
        tokenHash = chiffrement.createHash("sha256").update(token).digest("hex");
        const [requestResults] = await db.query(
            "CALL demander_reinitialisation_mdp(?, ?)",
            [normalizedEmail, tokenHash]
        );

        const requestRows = requestResults[0];
        if (!requestRows || !requestRows[0] || Number(requestRows[0].autorise) !== 1) {
            return res.json({ message: MESSAGE_REINITIALISATION_MDP });
        }

        const resetUrl = new URL("/reset-password", URL_FRONTEND);
        resetUrl.searchParams.set("token", token);

        const resend = new Resend(process.env.RESEND_API_KEY);
        const { error } = await resend.emails.send({
            from: EMAIL_EXPEDITEUR,
            to: normalizedEmail,
            subject: "Réinitialisation de votre mot de passe",
            text:
                `Pour réinitialiser votre mot de passe, ouvrez ce lien `
                + `(valable ${DUREE_REINITIALISATION_MDP_MINUTES} minutes) : ${resetUrl}`,
            html:
                `<p>Vous avez demandé la réinitialisation de votre mot de passe.</p>`
                + `<p><a href="${resetUrl}">Choisir un nouveau mot de passe</a></p>`
                + `<p>Ce lien expire dans ${DUREE_REINITIALISATION_MDP_MINUTES} minutes. `
                + `Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.</p>`
        });
        if (error) {
            throw new Error(`Erreur Resend : ${error.message}`);
        }

        return res.json({ message: MESSAGE_REINITIALISATION_MDP });
    } catch (error) {
        if (tokenHash) {
            try {
                await db.query("CALL annuler_reinitialisation_mdp(?)", [tokenHash]);
            } catch (cleanupError) {
                console.error("Erreur lors de la suppression du lien non envoyé :", cleanupError);
            }
        }
        console.error("Erreur lors de la demande de réinitialisation :", error);
        return res.status(500).json({ error: "Impossible d'envoyer le lien de réinitialisation" });
    }
});

// Vérifie le jeton reçu par e-mail avant de remplacer le mot de passe et d'invalider la session.
Router.post("/reset-password", async (req, res) => {
    const { token, mot_de_passe } = req.body || {};
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
        return res.status(400).json({ error: LIEN_MDP_EXPIRATION });
    }
    if (!estValideMDP(mot_de_passe)) {
        return res.status(400).json({ error: MDP_ERREUR_FORMAT });
    }

    try {
        const tokenHash = chiffrement.createHash("sha256").update(token).digest("hex");
        const [verificationResults] = await db.query("CALL verifier_jeton_mdp(?)", [tokenHash]);
        const verificationRows = verificationResults[0];
        if (!verificationRows || !verificationRows[0] || Number(verificationRows[0].valide) !== 1) {
            return res.status(400).json({ error: LIEN_MDP_EXPIRATION });
        }

        const passwordHash = await argon2.hash(mot_de_passe);
        await db.query("CALL reinitialiser_mdp(?, ?)", [tokenHash, passwordHash]);
        res.clearCookie("token");
        return res.json({ message: "Mot de passe réinitialisé avec succès" });
    } catch (error) {
        if (
            error.code === "ER_SIGNAL_EXCEPTION"
            && error.sqlMessage === "Lien invalide, expiré ou déjà utilisé"
        ) {
            return res.status(400).json({ error: LIEN_MDP_EXPIRATION });
        }
        console.error("Erreur lors de la réinitialisation du mot de passe :", error);
        return res.status(500).json({ error: "Impossible de réinitialiser le mot de passe" });
    }
});


Router.post("/register", verifierTokenOptionnel, async (req, res) => {
    const {
        identifiant, email, nom, prenom, mot_de_passe, telephone, role = "client",
        numero, rue, code_postal, ville
    } = req.body || {};
    const emailNormalise = typeof email === "string" ? email.trim().toLowerCase() : "";
    const adresseEstRequise = role === "client";

    try {
        if (!identifiant || !emailNormalise || !nom || !prenom || !mot_de_passe || !telephone) {
            return res.status(400).json({ error: "Tous les champs requis doivent être fournis" });
        }
        if (!["client", "preparateur", "gestionnaire"].includes(role)) {
            return res.status(400).json({ error: "Rôle invalide" });
        }
        if (role !== "client" && !req.user) {
            return res.status(401).json({
                error: "Connexion d'un gestionnaire requise pour attribuer ce rôle"
            });
        }
        if (role !== "client" && req.user.role !== "gestionnaire") {
            return res.status(403).json({ error: "Seul un gestionnaire peut attribuer ce rôle" });
        }
        if (
            adresseEstRequise
            && [numero, rue, code_postal, ville].some(
                (value) => typeof value !== "string" || value.trim() === ""
            )
        ) {
            return res.status(400).json({
                error: "Le numéro, la rue, le code postal et la ville "
                    + "de l'adresse principale sont requis."
            });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalise)) {
            return res.status(400).json({ error: "L'email doit être une adresse email valide" });
        }
        if (telephone && !/^\+?[0-9]{7,15}$/.test(telephone)) {
            return res.status(400).json({
                error: "Le téléphone doit être un numéro de téléphone valide"
            });
        }
        if (adresseEstRequise && !/^[0-9]{5}$/.test(code_postal)) {
            return res.status(400).json({ error: "Le code postal doit contenir 5 chiffres." });
        }
        if (!estValideMDP(mot_de_passe)) {
            return res.status(400).json({ error: MDP_ERREUR_FORMAT });
        }

        const hashMotDePasse = await argon2.hash(mot_de_passe);

        if (role === "preparateur") {
            await db.query(
                "CALL creer_preparateur(?, ?, ?, ?, ?, ?, ?)",
                [req.user.id, identifiant, emailNormalise, hashMotDePasse, telephone, nom, prenom]
            );
        }
        else if (role === "gestionnaire") {
            await db.query(
                "CALL creer_gestionnaire(?, ?, ?, ?, ?, ?)",
                [identifiant, emailNormalise, hashMotDePasse, telephone, nom, prenom]
            );
        }
        else {
            if (!process.env.RESEND_API_KEY || !EMAIL_EXPEDITEUR) {
                console.error(
                    "RESEND_API_KEY et RESEND_FROM_EMAIL (ou RESEND_FROM) "
                    + "doivent être configurées."
                );
                return res.status(503).json({ error: "L'envoi des e-mails n'est pas configuré" });
            }

            const codeOtp = chiffrement.randomInt(100000, 1000000).toString();
            const empreinteCodeOtp = await argon2.hash(codeOtp);
            const [inscriptionsEnAttente] = await db.query(
                `SELECT date_envoi > DATE_SUB(NOW(), INTERVAL 60 SECOND) AS recent
                 FROM Inscription_Client_En_Attente
                 WHERE email = ?`,
                [emailNormalise]
            );
            if (
                inscriptionsEnAttente.length > 0
                && Number(inscriptionsEnAttente[0].recent) === 1
            ) {
                return res.status(429).json({
                    error: "Un code vient d'être envoyé. "
                        + "Réessayez dans une minute."
                });
            }

            if (inscriptionsEnAttente.length > 0) {
                await db.query(
                    `UPDATE Inscription_Client_En_Attente
                     SET id_utilisateur = ?, mdp = ?, telephone = ?, nom = ?, prenom = ?,
                         numero = ?, rue = ?, code_postal = ?, ville = ?, code_hash = ?,
                         tentatives = 0, date_expiration = DATE_ADD(NOW(), INTERVAL 10 MINUTE),
                         date_envoi = NOW()
                     WHERE email = ?`,
                    [identifiant, hashMotDePasse, telephone, nom, prenom, numero.trim(), rue.trim(),
                        code_postal, ville.trim(), empreinteCodeOtp, emailNormalise]
                );
            } else {
                await db.query(
                    `INSERT INTO Inscription_Client_En_Attente
                     (email, id_utilisateur, mdp, telephone, nom, prenom, numero, rue,
                      code_postal, ville, code_hash, date_expiration)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
                    [emailNormalise, identifiant, hashMotDePasse, telephone, nom, prenom,
                        numero.trim(), rue.trim(), code_postal, ville.trim(), empreinteCodeOtp]
                );
            }

            try {
                const clientEnvoiEmail = new Resend(process.env.RESEND_API_KEY);
                const { error: erreurEnvoi } = await clientEnvoiEmail.emails.send({
                    from: EMAIL_EXPEDITEUR,
                    to: emailNormalise,
                    subject: "Votre code de validation DepotExpress",
                    text:
                        `Votre code de validation est ${codeOtp}. `
                        + `Il expire dans ${DUREE_VALIDITE_CODE_MINUTES} minutes.`,
                    html:
                        `<p>Votre code de validation DepotExpress :</p>`
                        + `<p><strong>${codeOtp}</strong></p>`
                        + `<p>Il expire dans ${DUREE_VALIDITE_CODE_MINUTES} minutes.</p>`
                });
                if (erreurEnvoi) {
                    throw new Error(`Erreur Resend : ${erreurEnvoi.message}`);
                }
            } catch (erreur) {
                await db.query(
                    "DELETE FROM Inscription_Client_En_Attente WHERE email = ? AND code_hash = ?",
                    [emailNormalise, empreinteCodeOtp]
                );
                throw erreur;
            }

            return res.status(202).json({
                message: "Un code de validation a été envoyé par e-mail."
            });
        }

        return res.status(201).json({ message: "Utilisateur créé avec succès" });
    }
    catch (erreur) {
        console.error("Erreur lors de l'inscription :", erreur);
        if (erreur.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: IDENTIFIANT_UTILISE });
        }
        return res.status(500).json({ error: "Impossible de créer l'utilisateur" });
    }
});

Router.post("/verify_email",async (req, res) => {
    const { email, code: codeOtp } = req.body || {};
    const emailNormalise = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalise) ||
        typeof codeOtp !== "string" || !/^\d{6}$/.test(codeOtp)) {
        return res.status(400).json({ error: "Code invalide ou expiré" });
    }

    try {
        const [lignesInscription] = await db.query(
            `SELECT id_utilisateur, mdp, telephone, nom, prenom, numero, rue, code_postal,
                    ville, code_hash, tentatives, date_expiration > NOW() AS non_expire
             FROM Inscription_Client_En_Attente WHERE email = ?`,
            [emailNormalise]
        );

        if (lignesInscription.length === 0) {
            return res.status(400).json({ error: "Code invalide ou expiré" });
        }

        const inscription = lignesInscription[0];
        if (Number(inscription.non_expire) !== 1) {
            await db.query(
                "DELETE FROM Inscription_Client_En_Attente WHERE email = ? AND code_hash = ?",
                [emailNormalise, inscription.code_hash]
            );
            return res.status(400).json({ error: "Code invalide ou expiré" });
        }
        if (Number(inscription.tentatives) >= NOMBRE_MAX_TENTATIVES_CODE) {
            return res.status(429).json({
                error: "Trop de tentatives. Recommencez l'inscription."
            });
        }

        if (!(await argon2.verify(inscription.code_hash, codeOtp))) {
            await db.query(
                `UPDATE Inscription_Client_En_Attente
                 SET tentatives = tentatives + 1
                 WHERE email = ?`,
                [emailNormalise]
            );
            return res.status(400).json({ error: "Code invalide ou expiré" });
        }

        await db.query(
            "CALL creer_client(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [inscription.id_utilisateur, emailNormalise, inscription.mdp, inscription.telephone,
                inscription.nom, inscription.prenom, inscription.numero, inscription.rue,
                inscription.code_postal, inscription.ville]
        );
        await db.query(
            "DELETE FROM Inscription_Client_En_Attente WHERE email = ? AND code_hash = ?",
            [emailNormalise, inscription.code_hash]
        );

        return res.status(201).json({
            message: "E-mail validé. Vous pouvez maintenant vous connecter."
        });
    } catch (erreur) {
        console.error("Erreur lors de la validation de l'inscription :", erreur);
        if (erreur.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: IDENTIFIANT_UTILISE });
        }
        return res.status(500).json({ error: "Impossible de valider l'inscription" });
    }
});


Router.get("/voir_compte", verificationToken, RecupRole.autRole(["client", "preparateur", "gestionnaire"]), async (req, res) =>{
    const idUser = req.user.id;
    try {
        const [ligne] = await db.query( "SELECT id_utilisateur, email, nom, prenom, telephone, statut_compte FROM vue_profil_utilisateur WHERE id_utilisateur = ? ", [idUser])
        if (ligne.length !== 1){
            return res.status(404).json({error: "Utilisateur non trouvé"})
        }
        return res.status(200).json(ligne[0])
    }
    catch (error){
        console.error(error)
        return res.status(500).json({error: "Erreur serveur"})
    }

});

Router.get("/session", verifierTokenOptionnel, (req, res) => {
    if (!req.user) {
        return res.status(401).json({ error: "Utilisateur non connecté" });
    }  
    res.json({ id_utilisateur: req.user.id, role: req.user.role });
});

Router.patch("/maj_profil", verificationToken, async (req, res) => {
    const donnees = req.body || {};
    const modificationProfil = ["nom", "prenom", "email", "telephone"]
        .some((champ) => donnees[champ] !== undefined);
    const modificationMotDePasse = donnees.mot_de_passe !== undefined;

    if (!modificationProfil && !modificationMotDePasse) {
        return res.status(400).json({ error: "Aucun champ modifiable fourni" });
    }
    if (donnees.nom !== undefined && typeof donnees.nom !== "string") {
        return res.status(400).json({ error: "Le nom doit être du texte" });
    }
    if (donnees.prenom !== undefined && typeof donnees.prenom !== "string") {
        return res.status(400).json({ error: "Le prénom doit être du texte" });
    }
    if (donnees.email !== undefined) {
        if (typeof donnees.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donnees.email)) {
            return res.status(400).json({ error: "Le champ email doit être une adresse email valide" });
        }
    }
    if (donnees.telephone !== undefined && typeof donnees.telephone !== "string") {
        return res.status(400).json({ error: "Le téléphone doit être du texte" });
    }

    if (modificationMotDePasse) {
        if (typeof donnees.mot_de_passe !== "string" || donnees.mot_de_passe.trim().length === 0) {
            return res.status(400).json({ error: "Le nouveau mot de passe est requis" });
        }
        if (typeof donnees.ancien_mot_de_passe !== "string") {
            return res.status(400).json({ error: "L'ancien mot de passe est requis" });
        }
        if (!estValideMDP(donnees.mot_de_passe)) {
            return res.status(400).json({ error: MDP_ERREUR_FORMAT });
        }
    }

    try {
        const [lignes] = await db.query(
            `SELECT mot_de_passe, email, nom, prenom, telephone
             FROM Vue_Profil_Utilisateur
             WHERE id_utilisateur = ?
             AND statut_compte = 'actif'`,
            [req.user.id]
        );
        if (lignes.length !== 1) {
            return res.status(404).json({ error: "Utilisateur non trouvé" });
        }

        let empreinteMotDePasse = null;
        if (modificationMotDePasse) {
            if (!(await argon2.verify(lignes[0].mot_de_passe, donnees.ancien_mot_de_passe))) {
                return res.status(401).json({ error: "Ancien mot de passe incorrect" });
            }
            empreinteMotDePasse = await argon2.hash(donnees.mot_de_passe);
        }

        await db.query(
            "CALL modifier_compte(?, ?, ?, ?, ?, ?)",
            [
                req.user.id,
                donnees.nom === undefined ? lignes[0].nom : donnees.nom,
                donnees.prenom === undefined ? lignes[0].prenom : donnees.prenom,
                donnees.email === undefined ? lignes[0].email : donnees.email,
                donnees.telephone === undefined ? lignes[0].telephone : donnees.telephone,
                empreinteMotDePasse
            ]
        );

        res.status(200).json({ message: "Profil mis à jour avec succès" });
    } catch (erreur) {
        console.error("Erreur lors de la mise à jour du profil :", erreur);
        res.status(500).json({ error: "Impossible de mettre à jour le profil" });
    }
});


module.exports = Router;