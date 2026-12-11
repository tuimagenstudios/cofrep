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
  }).catch(error => console.error("Offline app registration failed:", error));
}
