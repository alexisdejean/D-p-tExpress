const db = require("../db/config");

const deduireRole = async (idUtilisateur) => {
    const [clients] = await db.query(
        "SELECT 1 FROM Client WHERE id_client = ?",
        [idUtilisateur]
    );
    if (clients.length > 0) {
        return "client";
    }

    const [preparateurs] = await db.query(
        "SELECT 1 FROM Preparateur WHERE id_preparateur = ?",
        [idUtilisateur]
    );
    if (preparateurs.length > 0) {
        return "preparateur";
    }

    const [gestionnaires] = await db.query(
        "SELECT 1 FROM Gestionnaire WHERE id_gestionnaire = ?",
        [idUtilisateur]
    );
    if (gestionnaires.length > 0) {
        return "gestionnaire";
    }

    return null;
};

const autRole = (rolesAutorises) => {
    const roles = Array.isArray(rolesAutorises) ? rolesAutorises : [rolesAutorises];

    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ error: "Authentification requise" });
        }

        const roleUtilisateur = req.user.role;
        if (!roles.includes(roleUtilisateur)) {
            return res.status(403).json({ error: "Accès refusé" });
        }

        next();
    };
};

module.exports = { deduireRole, autRole };
