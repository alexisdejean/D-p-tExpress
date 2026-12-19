import {BrowserRouter as Router, Route, Routes} from 'react-router-dom'
import LoginPage from '../pages/login.jsx'
import PageIncription from '../pages/signup.jsx'
import HomePage from '../pages/home.jsx'
import PasswordResetPage from '../pages/password_reset.jsx'
import PageReglages from '../pages/reglages.jsx'


import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { AppelAPI } from './liaison.js'



const RouteProtect = ({ role_auth, children }) => {
    const ROLES = role_auth || ["client"];
    const location = useLocation()
    const [verification, setVerification] = useState({
        pathname: '',
        session: null,
        terminee: false
    })

    useEffect(() => {
        let actif = true

        const verifierSession = async () => {
            let session = null

            try {
                session = await AppelAPI('user/session')
            } catch (error) {
                console.error('Impossible de vérifier la session :', error)
            } finally {
                if (actif) {
                    setVerification({
                        pathname: location.pathname,
                        session,
                        terminee: true
                    })
                }
            }
        }

        verifierSession()
        return () => {
            actif = false
        }
    }, [location.pathname])

    if (verification.pathname !== location.pathname || !verification.terminee) {
        return <p>Vérification de la session…</p>
    }

    if (!verification.session) {
        return <Navigate to="/" replace />
    }

    if (!ROLES.includes(verification.session.role)) {
        return <Navigate to="/home" replace />
    }

    return children
}

const Routeur = () => {
    return (
        <Router>
            <Routes>
                <Route path="/reset-password" element={<PasswordResetPage />} />
                <Route path="/" element={<LoginPage />} />
                
                <Route path="/home" element={
                        <RouteProtect role_auth={["gestionnaire", "client", "preparateur"]}>
                            <HomePage role_user={[""]}/> # Vérifier quel rôle possède l'utilisateur qui se connecte, ça permet de changer l'interface en fonction de l'utilisateur
                        </RouteProtect>
                    }
                />
                <Route path="/reglages" element={
                        <RouteProtect role_auth={["gestionnaire", "client", "preparateur"]}>
                            <PageReglages />
                        </RouteProtect>
                    }
                />
                <Route path="/inscription" element={<PageIncription />} />
                
            </Routes>
        </Router>
    )
}

export default Routeur;

