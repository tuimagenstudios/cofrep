"use strict";

const installDialog = document.getElementById("installDialog");
const deviceChoice = document.getElementById("installDevice");
const installButton = document.getElementById("installNow");
const installSteps = document.getElementById("installSteps");
const installStatus = document.getElementById("installStatus");
const appWindow = matchMedia("(display-mode: standalone)");
const servedSecurely = isSecureContext && ["http:", "https:"].includes(location.protocol);
let installPrompt;

function currentDevice() {
  const agent = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(agent) || (/Macintosh/i.test(agent) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(agent)) return "android";
  return /Macintosh|Mac OS/i.test(agent) ? "mac" : "desktop";
}

function showInstallInstructions() {
  const installed = appWindow.matches || navigator.standalone === true;
  installSteps.textContent = t("install." + deviceChoice.value);
  installStatus.textContent = !servedSecurely ? t("install.secure") : installed ? t("install.installed") : "";
  installButton.hidden = !installPrompt || installed || deviceChoice.value !== currentDevice();
}

deviceChoice.value = currentDevice();
document.getElementById("installOpen").addEventListener("click", () => {
  showInstallInstructions();
  installDialog.showModal();
});
deviceChoice.addEventListener("change", showInstallInstructions);
document.addEventListener("review-language-change", showInstallInstructions);

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  showInstallInstructions();
});
window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  if (installDialog.open) installDialog.close();
});
installButton.addEventListener("click", async () => {
  if (!installPrompt) return;
  const prompt = installPrompt;
  installPrompt = undefined;
  showInstallInstructions();
  try { await prompt.prompt(); } catch { /* The browser menu remains available. */ }
});

if (servedSecurely && "serviceWorker" in navigator) {
  const worker = navigator.serviceWorker;
  const updateNotice = document.getElementById("appUpdate");
  let loadedRelease = document.querySelector('meta[name="coffee-republic-release"]')?.content;

  function checkAppRelease() {
    if (!document.hidden && navigator.onLine) worker.controller?.postMessage({ type: "CHECK_APP_RELEASE" });
  }

  worker.addEventListener("message", event => {
    if (event.source !== worker.controller || event.data?.type !== "APP_RELEASE") return;
    loadedRelease ??= event.data.revision;
    updateNotice.hidden = event.data.revision === loadedRelease;
  });
  worker.addEventListener("controllerchange", checkAppRelease);
  document.addEventListener("visibilitychange", checkAppRelease);
  window.addEventListener("focus", checkAppRelease);
  window.addEventListener("online", checkAppRelease);
  window.setInterval(checkAppRelease, 5 * 60 * 1000);
  document.getElementById("applyAppUpdate").addEventListener("click", () => location.reload());
  checkAppRelease();
  worker.register("./service-worker.js", { updateViaCache: "none" }).catch(error => {
    console.error("Offline app registration failed:", error);
  });
}
