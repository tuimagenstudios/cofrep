"use strict";

if (window.isSecureContext && "serviceWorker" in navigator &&
    ["http:", "https:"].includes(location.protocol) && location.hostname !== "appassets.androidplatform.net") {
  const installButton = document.getElementById("install-open");
  const installGuide = document.getElementById("install-guide");
  const standalone = matchMedia("(display-mode: standalone)");
  let installPrompt;

  function showInstallButton() {
    installButton.hidden = standalone.matches || navigator.standalone === true;
  }

  showInstallButton();
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    showInstallButton();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = undefined;
    installButton.hidden = true;
    if (installGuide.open) installGuide.close();
  });
  installButton.addEventListener("click", async () => {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = undefined;
      try {
        await prompt.prompt();
        return;
      } catch { /* The browser's installation menu is still available. */ }
    }
    installGuide.showModal();
  });

  const workers = navigator.serviceWorker;
  const notice = document.getElementById("app-update");
  const release = document.querySelector('meta[name="coffee-republic-release"]');
  let loadedRelease = release && release.content;
  let registration;

  function checkRelease() {
    if (document.hidden || !navigator.onLine) return;
    if (workers.controller) workers.controller.postMessage({ type: "CHECK_APP_RELEASE" });
    if (registration) registration.update().catch(() => {});
  }

  workers.addEventListener("message", event => {
    if (event.source !== workers.controller || !event.data || event.data.type !== "APP_RELEASE") return;
    if (!loadedRelease) loadedRelease = event.data.revision;
    notice.hidden = event.data.revision === loadedRelease;
  });
  workers.addEventListener("controllerchange", checkRelease);
  document.addEventListener("visibilitychange", checkRelease);
  window.addEventListener("online", checkRelease);
  window.setInterval(checkRelease, 5 * 60 * 1000);
  document.getElementById("app-reload").addEventListener("click", () => location.reload());

  workers.register("./service-worker.js", { updateViaCache: "none" }).then(result => {
    registration = result;
    checkRelease();
    const localPush = location.hostname === "127.0.0.1";
    const endpoint = document.querySelector('meta[name="coffee-push-api"]');
    if ((localPush || location.origin === "https://cofrep.com") && endpoint && "PushManager" in window) {
      void startPushControls(workers.ready, localPush ? "./api/push/" : endpoint.content, !localPush).catch(() => {});
    }
  }).catch(error => console.error("Offline app registration failed:", error));
}

async function startPushControls(ready, api, remote) {
  const toggle = document.getElementById("push-toggle");
  const test = document.getElementById("push-test");
  const status = document.getElementById("push-status");
  const tokenKey = "coffee-republic-review-push-device";
  let token = remote ? localStorage.getItem(tokenKey) : null;
  let enabled = false;

  function setText(element, key) {
    element.dataset.copy = key;
    element.textContent = t(key);
  }

  function showState() {
    setText(toggle, enabled ? "pushDisable" : "pushEnable");
    test.disabled = !enabled;
  }

  let publicKey;
  try {
    const config = await fetch(api + "config", { cache: "no-store" });
    if (!config.ok) throw new Error("Push configuration unavailable");
    ({ publicKey } = await config.json());
  } catch {
    if (remote) {
      document.getElementById("push-controls").hidden = false;
      toggle.disabled = true;
      setText(status, "pushFailed");
    }
    return;
  }
  const { pushManager } = await ready;
  let subscription = await pushManager.getSubscription();

  async function sendToMonitor(path, data) {
    const response = await fetch(api + path, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, token }),
    });
    if (!response.ok) throw response.status;
  }

  function saveSubscription() {
    return sendToMonitor("subscribe", { subscription, lang: document.documentElement.lang });
  }

  if ((!remote || token) && subscription && Notification.permission === "granted") {
    await saveSubscription().then(() => { enabled = true; }).catch(() => {});
  }
  showState();
  if (enabled) setText(status, "pushReady");
  document.getElementById("push-controls").hidden = false;

  async function withFeedback(action) {
    toggle.disabled = true;
    test.disabled = true;
    setText(status, "pushWorking");
    try { await action(); } catch (error) {
      if (error === 410 || error === 409) {
        if (subscription) await subscription.unsubscribe().catch(() => {});
        subscription = null;
        enabled = false;
        setText(status, "pushRenew");
      } else setText(status, error === 429 ? "pushRate" : "pushFailed");
    }
    finally { toggle.disabled = false; showState(); }
  }

  toggle.addEventListener("click", () => withFeedback(async () => {
    if (enabled) {
      await sendToMonitor("unsubscribe", { endpoint: subscription.endpoint });
      enabled = false;
      await subscription.unsubscribe();
      subscription = null;
      delete status.dataset.copy;
      status.textContent = "";
    } else {
      if (remote && !token) {
        token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
        localStorage.setItem(tokenKey, token);
      }
      const base64 = publicKey.replace(/-/g, "+").replace(/_/g, "/");
      const applicationServerKey = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      subscription = subscription || await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      await saveSubscription();
      enabled = true;
      setText(status, "pushReady");
    }
  }));

  test.addEventListener("click", () => withFeedback(async () => {
    await sendToMonitor("test", { endpoint: subscription.endpoint });
    setText(status, remote ? "pushSent" : "pushQueued");
  }));

  document.getElementById("language").addEventListener("click", () => {
    if (enabled) void saveSubscription().catch(() => {});
  });
}
