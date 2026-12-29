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

  const localPush = location.hostname === "127.0.0.1";
  const endpoint = document.querySelector('meta[name="coffee-push-api"]');
  const supportsPush = (localPush || location.origin === "https://cofrep.com") && endpoint && "PushManager" in window;
  workers.register("./service-worker.js", { updateViaCache: "none" }).then(result => {
    registration = result;
    checkRelease();
    if (supportsPush) return startPushControls(workers.ready, localPush ? "./api/push/" : endpoint.content, !localPush);
  }).catch(error => {
    console.error("Offline app registration failed:", error);
    if (!supportsPush) return;
    document.getElementById("push-controls").hidden = false;
    const status = document.getElementById("push-status");
    status.dataset.copy = "pushFailed";
    status.textContent = t("pushFailed");
    const reload = document.getElementById("push-toggle");
    reload.dataset.copy = "pushRetry";
    reload.textContent = t("pushRetry");
    reload.onclick = () => location.reload();
  });
}

async function startPushControls(ready, api, remote) {
  const toggle = document.getElementById("push-toggle");
  const test = document.getElementById("push-test");
  const status = document.getElementById("push-status");
  const tokenKey = "coffee-republic-review-push-device";
  let token = null;
  let enabled = false;
  let renewOnActivation = false;

  function setText(element, key) {
    element.dataset.copy = key;
    element.textContent = t(key);
  }

  function showState() {
    setText(toggle, enabled ? "pushDisable" : "pushEnable");
    test.disabled = !enabled;
  }

  let publicKey, pushManager, subscription;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.id = "push-retry";
  setText(retry, "pushRetry");
  test.after(retry);

  async function sendToMonitor(path, data) {
    const response = await fetch(api + path, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, token }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw response.status;
  }

  function saveSubscription() {
    return sendToMonitor("subscribe", { subscription, lang: document.documentElement.lang });
  }

  async function checkSubscription() {
    if (retry.disabled) return;
    retry.disabled = toggle.disabled = test.disabled = true;
    enabled = false;
    setText(status, "pushWorking");
    try {
      if (Notification.permission === "denied") {
        setText(status, "pushBlocked");
        return;
      }
      const config = await fetch(api + "config", { cache: "no-store", signal: AbortSignal.timeout(12000) });
      if (!config.ok) throw new Error("Push configuration unavailable");
      ({ publicKey } = await config.json());
      let timeout;
      try {
        subscription = await Promise.race([
          ready.then(registration => {
            pushManager = registration.pushManager;
            return pushManager.getSubscription();
          }),
          new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("Push not ready")), 12000); }),
        ]);
      } finally { clearTimeout(timeout); }
      if (remote) token = localStorage.getItem(tokenKey);
      if ((!remote || token) && subscription && Notification.permission === "granted") {
        await saveSubscription();
        renewOnActivation = false;
        enabled = true;
      }
      showState();
      toggle.disabled = false;
      setText(status, enabled ? "pushReady" : "pushInactive");
      if (remote && enabled) void refreshKrispy().catch(() => krispyText("phone-link-state", "linkUnknown"));
    } catch (error) {
      // A temporary failure must not discard an existing subscription or device link.
      if (error === 409 || error === 410) {
        renewOnActivation = true;
        showState();
        toggle.disabled = false;
        setText(status, "pushRenew");
      } else setText(status, error === 429 ? "pushRate" : "pushOffline");
    } finally {
      retry.disabled = false;
    }
  }
  retry.addEventListener("click", checkSubscription);
  document.getElementById("push-controls").hidden = false;
  await checkSubscription();

  async function withFeedback(action) {
    retry.disabled = true;
    toggle.disabled = true;
    test.disabled = true;
    setText(status, "pushWorking");
    try { await action(); } catch (error) {
      if (error === 410 || error === 409) {
        renewOnActivation = true;
        enabled = false;
        setText(status, "pushRenew");
      } else setText(status, error === 429 ? "pushRate" : "pushFailed");
    }
    finally { retry.disabled = toggle.disabled = false; showState(); }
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
      if (renewOnActivation && subscription) {
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription = subscription || await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      renewOnActivation = false;
      await saveSubscription();
      enabled = true;
      setText(status, "pushReady");
      if (remote) void refreshKrispy().catch(() => krispyText("phone-link-state", "linkUnknown"));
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
