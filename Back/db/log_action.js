const express = require('express');
const router = express.Router();
const db = require('./config');
const { verificationToken: authToken } = require('../middleware/authentification');
const { autRole } = require('../middleware/autorisations');


router.post('/log_action', authToken, async (req, res) => {
    const { action, etat } = req.body;
    const dateHeure = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const userId = req.user.id_utilisateur;/*
    const ecrireAction = async () => {
        try {
            await db.query(
                'INSERT INTO Log_Action (id_utilisateur, action, date_heure, etat) VALUES (?, ?, ?, ?)',
                [userId, action, dateHeure, etat]
            );
            res.status(201).json({ message: 'Action enregistrée avec succès' });
        }
        catch (error) {
            console.error('Erreur lors de l\'enregistrement de l\'action :', error);
            res.status(500).json({ error: 'Impossible d\'enregistrer l\'action' });
        }
    }
    await ecrireAction();
    */
});

module.exports = router;