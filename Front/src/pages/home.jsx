import { useState } from 'react';
import { AppelAPI } from '../service/liaison.js';
import { useNavigate } from 'react-router-dom';
import Navigation from '../components/navigation.jsx';

const HomePage = () => {
  const [erreur, setErreur] = useState('');
  const navigate = useNavigate();

  const handleLogout = async () => {
    setErreur('');
    try {
      await AppelAPI('user/logout', {
        method: 'POST',
      });
      navigate('/');
    } catch (error) {
      console.error('Erreur lors de la déconnexion:', error);
      setErreur(error instanceof Error ? error.message : 'La déconnexion a échoué.');
    }
  };

  return (
    <div>
      <Navigation links={[
        { url: '/home', text: 'Accueil' },
        { url: '/reglages', text: 'Réglages' }
      ]} />
      <h1>Bienvenue sur la page d'accueil</h1>
      {erreur && <p role="alert">{erreur}</p>}
      <button onClick={handleLogout}>Se déconnecter</button>
    </div>
  );
};

export default HomePage;