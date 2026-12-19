const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const db = require("./db/config");
const app = express();
const { verificationToken: authToken } = require("./middleware/authentification");
const userRoutes = require("./log_user/auth");
const { autRole } = require("./middleware/autorisations");
const port = Number(process.env.PORT) || 3000;
const frontendOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const frontendOrigins = [
    frontendOrigin,
    frontendOrigin.replace("://localhost", "://127.0.0.1")
];

app.use(cors({ origin: frontendOrigins, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use("/user", userRoutes);
app.get("/", (req, res) => {
    res.send("Holaaa les gens !");
});

app.get("/health", (req, res) => {
    res.json({ status: "OK" });
});

app.get("/users", authToken, autRole(["gestionnaire"]), async (req, res) => {
    try {
        const [users] = await db.query(
            "SELECT id_utilisateur, nom, email, prenom, statut_compte FROM Vue_Utilisateurs_Admin"
        );
        res.json(users);
    } catch (error) {
        console.error("Erreur lors de la récupération des utilisateurs :", error);
        res.status(500).json({ error: "Impossible de récupérer les utilisateurs" });
    }
});

app.listen(port, "0.0.0.0", () => {
    console.log(`Serveur lancé sur le port http://localhost:${port}`);
});