"use strict";

// Conexión con el servidor de reseñas (server/). Login por correo + código.
// La dirección del servidor va en <meta name="cr-api"> o, para pruebas, con ?api=https://...
const apiKey = "coffee-republic-api-base";
const sessionKey = "coffee-republic-session";

const remote = (() => {
  const params = new URLSearchParams(location.search);
  try {
    if (params.has("api")) {
      const value = params.get("api");
      if (value) localStorage.setItem(apiKey, value.replace(/\/+$/, ""));
      else localStorage.removeItem(apiKey);
    }
  } catch { /* sin almacenamiento */ }
  let base = document.querySelector('meta[name="cr-api"]')?.content?.trim() || "";
  try { base = localStorage.getItem(apiKey) || base; } catch { /* idem */ }
  let token = "";
  try { token = localStorage.getItem(sessionKey) || ""; } catch { /* idem */ }

  const platforms = {
    google: "Google Maps", yandex: "Яндекс Карты", "2gis": "2ГИС", yandex_eda: "Яндекс Еда", demo: "Демо",
  };

  function setToken(value) {
    token = value;
    try { value ? localStorage.setItem(sessionKey, value) : localStorage.removeItem(sessionKey); } catch { /* idem */ }
  }

  async function call(method, path, body) {
    const response = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && !path.startsWith("/api/auth/")) {
      setToken("");
      document.dispatchEvent(new Event("remote-login-required"));
    }
    if (!response.ok && !(path.endsWith("/publish") && data.status)) {
      const error = new Error(data.error || "http_" + response.status);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  return {
    enabled: Boolean(base),
    platforms,
    get loggedIn() { return Boolean(token); },
    call,
    // Paso 1: pedir el código al correo. devCode solo llega en pruebas locales.
    async requestCode(email) { return call("POST", "/api/auth/request", { email: String(email || "").trim().toLowerCase() }); },
    // Paso 2: verificar el código y quedar con sesión abierta.
    async verifyCode(email, code) {
      const data = await call("POST", "/api/auth/verify", { email: String(email || "").trim().toLowerCase(), code: String(code || "").replace(/\D/g, "") });
      setToken(data.token);
      return data.user;
    },
    async logout() {
      try { await call("POST", "/api/logout"); } catch { /* el token se borra igual */ }
      setToken("");
    },
  };
})();
