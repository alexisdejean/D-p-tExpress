import { useState } from 'react'
import { apiFetch } from '../service/liaison.js'
import './password_reset.css'

const MOT_DE_PASSE_INVALIDE =
  'Le mot de passe doit contenir au moins 12 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.'

const estMotDePasseValide = (motDePasse) =>
  typeof motDePasse === 'string' &&
  motDePasse.length >= 12 &&
  /[A-Z]/.test(motDePasse) &&
  /[a-z]/.test(motDePasse) &&
  /[0-9]/.test(motDePasse) &&
  /[^A-Za-z0-9]/.test(motDePasse)

function PasswordResetPage() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '')
  const [motDePasse, setMotDePasse] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [erreur, setErreur] = useState('')
  const [succes, setSucces] = useState(false)
  const [envoiEnCours, setEnvoiEnCours] = useState(false)

  const jetonValide = /^[a-f0-9]{64}$/.test(token)

  async function reinitialiserMotDePasse(event) {
    event.preventDefault()
    setErreur('')

    if (!jetonValide) {
      setErreur('Ce lien de réinitialisation est invalide ou expiré.')
      return
    }

    if (!estMotDePasseValide(motDePasse)) {
      setErreur(MOT_DE_PASSE_INVALIDE)
      return
    }

    if (motDePasse !== confirmation) {
      setErreur('Les deux mots de passe ne correspondent pas.')
      return
    }

    setEnvoiEnCours(true)
    try {
      await apiFetch('/user/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, mot_de_passe: motDePasse })
      })
      window.history.replaceState({}, '', window.location.pathname)
      setSucces(true)
    } catch (apiErreur) {
      if (apiErreur instanceof Error && apiErreur.message.includes('400')) {
        setErreur('Ce lien est invalide ou expiré.')
      } else {
        setErreur('La réinitialisation a échoué. Réessayez plus tard.')
      }
    } finally {
      setEnvoiEnCours(false)
    }
  }

  return (
    <main className="password-reset">
      <section className="password-reset__card" aria-labelledby="password-reset-title">
        <p className="password-reset__brand">DepotExpress</p>
        <h1 id="password-reset-title">Nouveau mot de passe</h1>

        {succes ? (
          <p className="password-reset__success" role="status">
            Ton mot de passe a été réinitialisé. Tu peux maintenant te connecter.
          </p>
        ) : !jetonValide ? (
          <p className="password-reset__error" role="alert">
            Ce lien de réinitialisation est invalide ou expiré. Demande un nouveau lien.
          </p>
        ) : (
          <>
            <p className="password-reset__intro">
              Choisis un nouveau mot de passe pour ton compte.
            </p>
            <form onSubmit={reinitialiserMotDePasse}>
              <label htmlFor="nouveau-mot-de-passe">Nouveau mot de passe</label>
              <input
                id="nouveau-mot-de-passe"
                type="password"
                autoComplete="new-password"
                required
                value={motDePasse}
                onChange={(event) => setMotDePasse(event.target.value)}
              />
              <p className="password-reset__hint">{MOT_DE_PASSE_INVALIDE}</p>

              <label htmlFor="confirmation-mot-de-passe">Confirmer le mot de passe</label>
              <input
                id="confirmation-mot-de-passe"
                type="password"
                autoComplete="new-password"
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />

              {erreur && (
                <p className="password-reset__error" role="alert">
                  {erreur}
                </p>
              )}

              <button type="submit" disabled={envoiEnCours}>
                {envoiEnCours ? 'Réinitialisation…' : 'Réinitialiser le mot de passe'}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  )
}

export default PasswordResetPage
