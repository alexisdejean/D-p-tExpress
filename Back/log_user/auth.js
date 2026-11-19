const express = require("express");
const Router = express.Router();
const argon2 = require("argon2");
const JWT = require("jsonwebtoken");
const { JWT_SECRET } = process.env;
const db = require("../db/config");
const RecupRole = require("../middleware/autorisations");
const { verificationToken } = require("../middleware/authentification");

const MAX_TOKEN_LIFETIME_SECONDS = process.env.MAX_TOKEN_LIFETIME_SECONDS ? parseInt(process.env.MAX_TOKEN_LIFETIME_SECONDS) : 60 * 60;
const IDLE_TIMEOUT_SECONDS = process.env.IDLE_TIMEOUT_SECONDS ? parseInt(process.env.IDLE_TIMEOUT_SECONDS) : 15 * 60;

const verifierTokenOptionnel = (req, res, next) => {
    if (!req.cookies || !req.cookies.token) {
        return next();
    }

    return verificationToken(req, res, next);
};

Router.post("/login", async (req, res) => {
    const { identifiant, mot_de_passe } = req.body;
    try {
        const [rows] = await db.query("SELECT id_utilisateur, mot_de_passe FROM utilisateurs WHERE id_utilisateur = ?", [identifiant]);
        if (rows.length === 0) {
            return res.status(404).json({ error: "Identifiant ou mot de passe incorrect" });
        }
        if (rows.length > 1){
            return res.status(406).json({error: "Entrée impossible"});
        }

        const user = rows[0];
        if (!(await argon2.verify(user.mot_de_passe, mot_de_passe))) {
            return res.status(401).json({ error: "Identifiant ou mot de passe incorrect" });
        }

        if (!JWT_SECRET) {
            console.error("JWT_SECRET n'est pas définie dans l'environnement.");
            return res.status(500).json({ error: "La configuration du serveur est incomplète" });
        }

        const role = await RecupRole.deduireRole(user.id_utilisateur);
        if (!role) {
            return res.status(403).json({ error: "Aucun rôle attribué à cet utilisateur" });
        }

        const now = Math.floor(Date.now() / 1000);
        const token = JWT.sign(
            { id: user.id_utilisateur, role: role, lastActivity: now },
            JWT_SECRET,
            { expiresIn: MAX_TOKEN_LIFETIME_SECONDS }
        );
        res.cookie("token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: IDLE_TIMEOUT_SECONDS * 1000
        });
        res.json({ message: "Connexion réussie", token });
    } catch (error) {
        console.error("Erreur lors de la connexion :", error);
        res.status(500).json({ error: "Impossible de se connecter" });
    }
});

Router.post("/logout", verificationToken, (req, res) => {
    res.clearCookie("token");
    res.json({ message: "Déconnexion réussie" });
});

Router.patch("/my_account", verificationToken, RecupRole.autRole(["client","preparateur", "gestionnaire"]), async (req, res) => {
    const body = req.body || {};
    if (body.id_utilisateur !== undefined) {
        return res.status(400).json({ error: "id_utilisateur ne peut pas être modifié" });
    }

    const updates = [];
    const values = [];

    if (body.nom !== undefined) {
        if (typeof body.nom !== "string") {
            return res.status(400).json({ error: "nom doit être du texte" });
        }
        updates.push("nom = ?");
        values.push(body.nom);
    }

    if (body.prenom !== undefined) {
        if (typeof body.prenom !== "string") {
            return res.status(400).json({ error: "prenom doit être du texte" });
        }
        updates.push("prenom = ?");
        values.push(body.prenom);
    }

    if (body.email !== undefined) {
        if (typeof body.email !== "string") {
            return res.status(400).json({ error: "email doit être du texte" });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
            return res.status(400).json({ error: "email doit être une adresse email valide" });
        }
        updates.push("email = ?");
        values.push(body.email);
    }

    if (body.telephone !== undefined) {
        if (typeof body.telephone !== "string") {
            return res.status(400).json({ error: "telephone doit être du texte" });
        }
        updates.push("telephone = ?");
        values.push(body.telephone);
    }

    try {
        if (body.mot_de_passe !== undefined) {
            if (typeof body.mot_de_passe !== "string" || body.mot_de_passe.length === 0) {
                return res.status(400).json({ error: "Le nouveau mot de passe est requis" });
            }
            if (typeof body.ancien_mot_de_passe !== "string") {
                return res.status(400).json({ error: "L'ancien mot de passe est requis" });
            }
            if (body.mot_de_passe.length < 12 || !/[A-Z]/.test(body.mot_de_passe) || !/[a-z]/.test(body.mot_de_passe) || !/[0-9]/.test(body.mot_de_passe) || !/[^A-Za-z0-9]/.test(body.mot_de_passe)) {
                return res.status(400).json({ error: "mot_de_passe doit contenir au moins 12 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial" });
            }

            const [rows] = await db.query(
                "SELECT mot_de_passe FROM utilisateurs WHERE id_utilisateur = ?",
                [req.user.id]
            );
            if (rows.length !== 1) {
                return res.status(404).json({ error: "Utilisateur non trouvé" });
            }
            if (!(await argon2.verify(rows[0].mot_de_passe, body.ancien_mot_de_passe))) {
                return res.status(401).json({ error: "Ancien mot de passe incorrect" });
            }

            updates.push("mot_de_passe = ?");
            values.push(await argon2.hash(body.mot_de_passe));
        }

        if (updates.length === 0) {
            return res.status(400).json({ error: "Aucun champ modifiable fourni" });
        }

        values.push(req.user.id);
        await db.query(
            `UPDATE utilisateurs SET ${updates.join(", ")} WHERE id_utilisateur = ?`,
            values
        );

        res.json({ message: "Compte mis à jour avec succès" });
    } catch (error) {
        console.error("Erreur lors de la mise à jour du compte :", error);
        res.status(500).json({ error: "Impossible de mettre à jour le compte" });
    }
});

// Route EN maintenance pour la réinitialisation du mot de passe
Router.get("/mdp_oublie", (req, res) => {
    res.status(503).json({ error: "La réinitialisation du mot de passe n'est pas configurée." });
});


Router.post("/register", verifierTokenOptionnel, async (req, res) => {
    const { identifiant, email, nom, prenom, mot_de_passe, telephone ,role, adresse_principale } = req.body || {};
    try {
        if (!identifiant || !email || !nom || !prenom || !mot_de_passe || !role) {
            return res.status(400).json({ error: "Tous les champs requis doivent être fournis" });
        }
        if (!["client", "preparateur", "gestionnaire"].includes(role)) {
            return res.status(400).json({ error: "Rôle invalide" });
        }
        if (role !== "client" && !req.user) {
            return res.status(401).json({ error: "Connexion d'un gestionnaire requise pour attribuer ce rôle" });
        }
        if (role !== "client" && req.user.role !== "gestionnaire") {
            return res.status(403).json({ error: "Seul un gestionnaire peut attribuer ce rôle" });
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ error: "email doit être une adresse email valide" });
        }
        if (telephone && !/^\+?[0-9]{7,15}$/.test(telephone)) {
            return res.status(400).json({ error: "telephone doit être un numéro de téléphone valide" });
        }
        if (mot_de_passe && mot_de_passe.length < 12) {
            return res.status(400).json({ error: "mot_de_passe doit contenir au moins 12 caractères" });
        }
        if (mot_de_passe && !/[A-Z]/.test(mot_de_passe)) {
            return res.status(400).json({ error: "mot_de_passe doit contenir au moins une majuscule" });
        }
        if (mot_de_passe && !/[a-z]/.test(mot_de_passe)) {
            return res.status(400).json({ error: "mot_de_passe doit contenir au moins une minuscule" });
        }
        if (mot_de_passe && !/[0-9]/.test(mot_de_passe)) {
            return res.status(400).json({ error: "mot_de_passe doit contenir au moins un chiffre" });
        }
        if (mot_de_passe && !/[^A-Za-z0-9]/.test(mot_de_passe)) {
            return res.status(400).json({ error: "mot_de_passe doit contenir au moins un caractère spécial" });
        }
        const password_hash = await argon2.hash(mot_de_passe);
        await db.query("INSERT INTO utilisateurs (id_utilisateur, email, nom, prenom, telephone, mot_de_passe, statut_compte) VALUES (?, ?, ?, ?, ?, ?, ?)", [identifiant, email, nom, prenom, telephone, password_hash, "actif"]);
        if (role == "preparateur") {
            await db.query("INSERT INTO preparateurs (id_preparateur) VALUES (?)", [identifiant]);
        }
        else if (role == "gestionnaire") {
            await db.query("INSERT INTO gestionnaires (id_gestionnaire) VALUES (?)", [identifiant]);
        }
        else{
            if (adresse_principale == null || adresse_principale.trim() === "") {
                return res.status(400).json({ error: "L'adresse principale est requise pour le rôle client." });
            }
            await db.query("INSERT INTO clients (id_client, adresse_principale) VALUES (?, ?)", [identifiant, adresse_principale]);
        }

        res.status(201).json({ message: "Utilisateur créé avec succès" });
    }

    catch (error) {
        console.error("Erreur lors de l'inscription :", error);
        res.status(500).json({ error: "Impossible de créer l'utilisateur" });
    }
});

module.exports = Router;