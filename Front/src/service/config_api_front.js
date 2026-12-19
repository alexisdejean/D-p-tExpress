const apiUrl = new URL(import.meta.env.VITE_API_URL || "http://localhost:3001");
if (import.meta.env.DEV && apiUrl.hostname === "localhost") {
    apiUrl.hostname = window.location.hostname;
}

const config = { API_URL: apiUrl.toString().replace(/\/$/, "") };

export default config;