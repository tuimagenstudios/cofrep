"use strict";

// Puerta de la app de reseñas en cofrep.com: solo Андрей, Мария y Tuimagen Studio (la misma lista que «Мнение гостя»).
// Usa la sesión de la app del equipo. Para el resto, la página «no existe» (404).
// Entran sin cuenta: el navegador de Krispy, que toca el timbre, y las copias fuera de cofrep.com (APK y piloto local).
(() => {
  const page = document.documentElement;
  const unlock = () => page.classList.remove("locked");
  if (!/^\/automatizarcr\//i.test(location.pathname)) { unlock(); return; }

  const accessKey = "coffee-republic-reviews-access";
  const sessionKey = "coffee-private-session-v1";
  const krispyKey = "coffee-republic-krispy-browser";
  const pushKey = "coffee-republic-review-push-device";
  const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const set = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Se comprueba en cada apertura. */ } };
  const forget = key => { try { localStorage.removeItem(key); } catch { /* Sin almacenamiento. */ } };
  // El tema es el que la persona eligió en la app del equipo; por defecto, claro.
  if (get("coffee-theme-2") === "dark") {
    page.dataset.theme = "dark";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#191310");
  }
  const domReady = new Promise(resolve => {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", resolve, { once: true });
    else resolve();
  });

  if (get(krispyKey)) { unlock(); return; } // Si el servidor ya no lo reconoce, krispy.js borra esta clave.

  const code = new URLSearchParams(location.search).get("krispy");
  if (/^[a-f0-9]{24}$/i.test(code ?? "")) { void pairKrispy(code.toLowerCase()); return; }

  let storedUser = null;
  try { storedUser = JSON.parse(get(sessionKey))?.user?.id ?? null; } catch { /* Sin sesión legible. */ }
  // Quien ya entró en este teléfono abre al instante, también sin internet; el permiso se vuelve a comprobar de fondo.
  const remembered = Boolean(storedUser) && get(accessKey) === storedUser;
  if (remembered) open();
  else void show("<p>Загрузка…</p>");
  void verify();

  function open() {
    unlock();
    void domReady.then(() => {
      document.getElementById("gate")?.remove();
      // Instalada es una app aparte: el enlace a la app del equipo solo se muestra en el navegador.
      document.getElementById("team-app").hidden = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
      // La puerta cerró esta ventana mientras comprobaba el permiso; es la única entrada a la configuración de avisos.
      void installBar(document.querySelector(".masthead"));
      const alerts = document.getElementById("alerts");
      if (new URLSearchParams(location.search).get("avisos") === "1" && !alerts.open) alerts.showModal();
    });
  }

  // Instalador compartido con CR y la app del equipo. En la página 404 no aparece.
  async function installBar(before) {
    try {
      const { mountInstallBar } = await import("/CR/shared/install.js?v=1");
      document.getElementById("cr-install")?.remove();
      mountInstallBar({ key: "reviews", name: "Отзывы гостей", icon: "icons/icon-192.png?v=2", link: location.pathname + "?entrar=1", before });
    } catch { /* Queda el botón de instalar de la app. */ }
  }

  async function show(html, className = "") {
    await domReady;
    page.classList.add("locked");
    // Un diálogo abierto dejaría inactivo el formulario de entrada.
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    let gate = document.getElementById("gate");
    if (!gate) {
      gate = document.createElement("div");
      gate.id = "gate";
      document.body.prepend(gate);
    }
    gate.className = className;
    gate.innerHTML = html;
    return gate;
  }

  async function notFound() {
    await show("<h1>Not Found</h1><p>The requested URL was not found on this server.</p><hr>", "not-found");
    document.title = "404 Not Found";
  }

  async function offline() {
    const gate = await show('<p>Нет связи. Проверьте интернет и попробуйте ещё раз.</p><button class="button primary" type="button">Повторить</button>');
    gate.querySelector("button").addEventListener("click", () => location.reload());
  }

  async function connect() {
    if (!window.supabase) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/CR/shared/supabase.umd.js";
        script.onload = resolve;
        script.onerror = () => reject(new TypeError("Failed to fetch"));
        document.head.append(script);
      });
    }
    // El mismo cliente que CR: comparte la sesión y abre sin VPN.
    const [client, config] = await Promise.all([import("/CR/shared/sb.js?v=11"), import("/CR/shared/config.js?v=4")]);
    return { ...client, ...config };
  }

  async function verify() {
    let client;
    try {
      client = await connect();
      const { data: { session }, error: sessionError } = await client.sb.auth.getSession();
      if (!session) {
        if (sessionError && client.isNetworkError(sessionError)) throw sessionError;
        const invited = new URLSearchParams(location.search).get("entrar") === "1"; // Enlace para instalarla en un celular nuevo.
        const known = invited || get(accessKey) || get(pushKey) || navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
        // En los teléfonos que ya la usan se pide el código por correo; en cualquier otro lado, 404.
        return known ? login(client) : notFound();
      }
      const { data: allowed, error } = await client.sb.rpc("tg_can_view");
      if (error) throw error;
      if (allowed === true) {
        set(accessKey, session.user.id);
        if (page.classList.contains("locked")) open();
        return;
      }
      forget(accessKey);
      return notFound();
    } catch (error) {
      console.error(error);
      if (!remembered) return offline();
    }
  }

  async function login(client) {
    const gate = await show(`<form>
      <img src="logo.svg" width="160" height="55" alt="Coffee Republic">
      <h1>Отзывы гостей</h1>
      <p>Введите почту, с которой вы входите в приложение команды. Мы отправим код.</p>
      <label>Электронная почта<input name="email" type="email" autocomplete="email" required></label>
      <label hidden>Код из письма<input name="code" inputmode="numeric" autocomplete="one-time-code"></label>
      <p role="status"></p>
      <button class="button primary" type="submit">Получить код</button>
    </form>`);
    const form = gate.querySelector("form");
    void installBar(form);
    const { email, code: codeInput } = form.elements;
    const status = form.querySelector("[role=status]");
    const button = form.querySelector("button");
    const post = async (path, body) => {
      const response = await client.net(client.SUPABASE_URL + "/functions/v1/coffee-api/auth/" + path, {
        method: "POST",
        headers: { apikey: client.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(value.error || "Не получилось. Попробуйте ещё раз.");
      return value;
    };
    form.addEventListener("submit", async event => {
      event.preventDefault();
      button.disabled = true;
      status.textContent = "";
      const address = email.value.trim().toLowerCase();
      try {
        if (codeInput.parentElement.hidden) {
          await post("request", { email: address });
          codeInput.parentElement.hidden = false;
          codeInput.required = true;
          email.readOnly = true;
          status.textContent = "Код отправлен на почту.";
          button.textContent = "Войти";
          codeInput.focus();
        } else {
          const { session } = await post("verify", { email: address, token: codeInput.value.trim() });
          const { error } = await client.sb.auth.setSession(session);
          if (error) throw error;
          await verify();
        }
      } catch (error) {
        status.textContent = client.isNetworkError(error) ? "Нет связи. Попробуйте ещё раз." : error.message;
      } finally {
        button.disabled = false;
      }
    });
  }

  // Enlace para volver a vincular el navegador de Krispy sin cuenta: ?krispy=<código de un solo uso del teléfono>.
  async function pairKrispy(oneTimeCode) {
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
    try {
      const api = document.querySelector('meta[name="coffee-push-api"]').content;
      const response = await fetch(api + "krispy-pair", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, code: oneTimeCode }),
      });
      if (!response.ok) return notFound();
      set(krispyKey, token);
      location.replace(location.pathname);
    } catch { return offline(); }
  }
})();
