import Navigation from '../components/navigation.jsx';
import { useEffect, useState } from 'react';
import { AppelAPI } from '../service/liaison.js';

const PageReglages = () => {
    const [profil, setProfil] = useState({
        nom: '',
        prenom: '',
        email: '',
        telephone: ''
    });
    const [motDePasse, setMotDePasse] = useState({
        ancien_mot_de_passe: '',
        mot_de_passe: ''
    });
    const [message, setMessage] = useState('');
    const [erreur, setErreur] = useState('');

    useEffect(() => {
        let actif = true;

        const chargerProfil = async () => {
            try {
                const utilisateur = await AppelAPI('user/voir_compte');
                if (actif) {
                    setProfil({
                        nom: utilisateur.nom || '',
                        prenom: utilisateur.prenom || '',
                        email: utilisateur.email || '',
                        telephone: utilisateur.telephone || ''
                    });
                }
            } catch (error) {
                if (actif) {
                    setErreur(error instanceof Error ? error.message : 'Impossible de charger le profil.');
                }
            }
        };

        chargerProfil();
        return () => {
            actif = false;
        };
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setMessage('');
        setErreur('');

        const donnees = {
            nom: profil.nom,
            prenom: profil.prenom,
            email: profil.email,
            telephone: profil.telephone
        };

        if (motDePasse.mot_de_passe || motDePasse.ancien_mot_de_passe) {
            donnees.ancien_mot_de_passe = motDePasse.ancien_mot_de_passe;
            donnees.mot_de_passe = motDePasse.mot_de_passe;
        }

        try {
            const resultat = await AppelAPI('user/maj_profil', {
                method: 'PATCH',
                body: JSON.stringify(donnees)
            });
            setMessage(resultat.message);
            setMotDePasse({ ancien_mot_de_passe: '', mot_de_passe: '' });
        } catch (error) {
            setErreur(error instanceof Error ? error.message : 'Impossible de mettre à jour le profil.');
        }
    };

  return (
    <div>
        <Navigation links={[
            { url: '/home', text: 'Accueil' },
            { url: '/reglages', text: 'Réglages' }  
        ]} />
        <h1>Réglages</h1>
        <form onSubmit={handleSubmit}>
            <div>
                <label htmlFor="nom">Nom :</label>
                <input type="text" id="nom" name="nom" value={profil.nom}
                    onChange={(event) => setProfil({ ...profil, nom: event.target.value })} />
            </div>
            <div>
                <label htmlFor="prenom">Prénom :</label>
                <input type="text" id="prenom" name="prenom" value={profil.prenom}
                    onChange={(event) => setProfil({ ...profil, prenom: event.target.value })} />
            </div>
            <div>
                <label htmlFor="email">Adresse e-mail :</label>
                <input type="email" id="email" name="email" value={profil.email}
                    onChange={(event) => setProfil({ ...profil, email: event.target.value })} />
            </div>
            <div>
                <label htmlFor="telephone">Téléphone :</label>
                <input type="tel" id="telephone" name="telephone" value={profil.telephone}
                    onChange={(event) => setProfil({ ...profil, telephone: event.target.value })} />
            </div>
            <div>
                <label htmlFor="ancien_mot_de_passe">Ancien mot de passe :</label>
                <input type="password" id="ancien_mot_de_passe" name="ancien_mot_de_passe"
                    value={motDePasse.ancien_mot_de_passe}
                    onChange={(event) => setMotDePasse({ ...motDePasse, ancien_mot_de_passe: event.target.value })} />
            </div>
            <div>
                <label htmlFor="mot_de_passe">Nouveau mot de passe :</label>
                <input type="password" id="mot_de_passe" name="mot_de_passe"
                    value={motDePasse.mot_de_passe}
                    onChange={(event) => setMotDePasse({ ...motDePasse, mot_de_passe: event.target.value })} />
            </div>
            <button type="submit">Enregistrer</button>
        </form>
        {message && <p role="status">{message}</p>}
        {erreur && <p role="alert">{erreur}</p>}
    </div>
    );
};

export default PageReglages;