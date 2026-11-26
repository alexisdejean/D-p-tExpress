const db = require("../db/config");

const deduireRole = async (idUtilisateur) => {
    const [rows] = await db.query(
        "SELECT role FROM Vue_Authentification WHERE id_utilisateur = ? AND statut_compte = 'actif'",
        [idUtilisateur]
    );
    if (rows.length === 1) {
        return rows[0].role;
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