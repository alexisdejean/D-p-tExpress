
import config from "./config_api_front.js";

export async function AppelAPI(endpoint, options = {}) {
    let etat = "Inconnu";
    const url = `${config.API_URL.replace(/\/$/, "")}/${endpoint.replace(/^\//, "")}`;

    const response = await fetch(url, {
        ...options,
        credentials: options.credentials || "include",
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });

    if (!response.ok) {
        throw new Error(`Erreur API : ${response.status}`);
    }

    if (response.status === 204) {
        return null;
    }

    etat = response.status === 200 ? "Succès" : "Échec";
    await LogAction(endpoint, etat);
    return await response.json();

}

export async function LogAction(action, etat) {
    try {
        await fetch(`${config.API_URL.replace(/\/$/, "")}/log_action`, {
            credentials: 'include',
            method: 'POST',
            body: JSON.stringify({ action, etat })
        });
    } catch (error) {
        console.error('Erreur lors de la journalisation de l\'action :', error);
    }
}
