import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppelAPI } from '../service/liaison.js';
import {Formulaire, Input} from '../components/form.jsx'

const LoginPage = () => {
  const navigate = useNavigate();
  const [erreur, setErreur] = useState('');
  const [envoiEnCours, setEnvoiEnCours] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErreur('');
    setEnvoiEnCours(true);

    try {
      await AppelAPI('user/login', {
        method: 'POST',
        body: JSON.stringify({
          identifiant: event.currentTarget.identifiant.value,
          mot_de_passe: event.currentTarget.password.value
        })
      });
      navigate('/home');
    } catch (error) {
      console.error('Erreur lors de la connexion:', error);
      setErreur(error instanceof Error ? error.message : 'La connexion a échoué.');
    } finally {
      setEnvoiEnCours(false);
    }
  };

  return (
    <div className="login-page">
        <h1>Connexion</h1>
        <Formulaire
            onSubmit={handleSubmit}
            liens={
                <>
                    <Link to="/reset-password">Mot de passe oublié ?</Link>
                    <Link to="/inscription">S'inscrire</Link>
                </>
            }
        >
            <div>
                <label htmlFor="identifiant">Identifiant :</label>
                <Input type="text" name="identifiant" id="identifiant" required />
            </div>
            <div>
                <label htmlFor="password">Mot de passe :</label>
                <Input type="password" name="password" id="password" required />
            </div>
            <button type="submit" disabled={envoiEnCours}>
                {envoiEnCours ? 'Connexion en cours...' : 'Se connecter'}
            </button>
        </Formulaire>
        {erreur && <p role="alert">{erreur}</p>}
    </div>
  );
}


export default LoginPage;