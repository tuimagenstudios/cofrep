"use strict";

const krispySources = ["2gis", "google-maps", "yandex-maps", null];
const krispyBrowserKey = "coffee-republic-krispy-browser";
const krispyDeviceKey = "coffee-republic-review-push-device";
const krispyApi = location.origin === "https://cofrep.com"
  ? document.querySelector('meta[name="coffee-push-api"]')?.content
  : null;
let krispyLinked = false;
let krispyOwnerLinked = null;
let krispyMarks = [];
let krispySubmit;
let krispyAlerts = [];
let krispyUnread = 0;
let krispyInboxUpdate = Promise.resolve();

async function krispyRequest(action, data) {
  const response = await fetch(krispyApi + "krispy-" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (body.marks) setKrispyMarks(body.marks);
    throw response.status;
  }
  return response.json();
}

function setKrispyMarks(marks) {
  krispyMarks = marks;
  renderPlatforms();
  renderPhoneLinkState();
}

function renderPhoneLinkState() {
  const status = byId("phone-link-state");
  if (!status || !krispyApi) return;
  const key = krispyLinked ? "krispyLinked" : krispyOwnerLinked === true ? "krispyPhoneLinked"
    : krispyOwnerLinked === false ? "krispyUnlinkedStatus" : "linkUnknown";
  krispyText("phone-link-state", key);
}

async function krispyDevice() {
  const token = localStorage.getItem(krispyDeviceKey);
  if (!token || !navigator.serviceWorker || !("PushManager" in window) ||
      Notification.permission !== "granted") return null;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? { endpoint: subscription.endpoint, token } : null;
}

function updateKrispyInbox(id) {
  const request = krispyInboxUpdate.catch(() => {}).then(async () => {
    const device = await krispyDevice();
    const state = device
      ? await krispyRequest(id ? "read" : "inbox", id ? { ...device, id } : device)
      : { alerts: [], unread: 0 };
    krispyAlerts = state.alerts;
    krispyUnread = state.unread;
    renderAlerts();
  });
  krispyInboxUpdate = request;
  return request;
}

async function refreshKrispy() {
  if (!krispyApi) return;
  const token = localStorage.getItem(krispyBrowserKey);
  if (token) {
    try {
      const state = await krispyRequest("status", { token });
      krispyLinked = true;
      setKrispyMarks(state.marks);
      return state;
    } catch (error) {
      if (error !== 401) {
        krispyText("phone-link-state", "linkUnknown");
        return;
      }
      localStorage.removeItem(krispyBrowserKey);
    }
  }
  krispyLinked = false;
  const device = await krispyDevice();
  const state = device ? await krispyRequest("owner", device) : null;
  krispyOwnerLinked = state?.linked === true;
  setKrispyMarks(state?.marks ?? []);
  return state;
}

function krispyText(id, key) {
  const element = byId(id);
  element.dataset.copy = key;
  element.textContent = t(key);
}

function showKrispyDialog(title, message) {
  krispyText("krispy-title", title);
  krispyText("krispy-status", message);
  byId("krispy-form").hidden = true;
  byId("krispy-owner").hidden = true;
  byId("krispy-code-output").hidden = true;
  byId("krispy-code-output").value = "";
  byId("krispy-input").value = "";
  byId("krispy-recipients").hidden = true;
  krispySubmit = null;
  byId("krispy-dialog").showModal();
}

function showKrispyForm(label, submit, pattern, action) {
  krispyText("krispy-label", label);
  krispyText("krispy-submit", submit);
  byId("krispy-input").pattern = pattern;
  byId("krispy-form").hidden = false;
  krispySubmit = action;
  byId("krispy-input").focus();
}

async function openKrispySettings() {
  byId("alerts").close();
  showKrispyDialog("krispySetup", "pushWorking");
  const state = await refreshKrispy();
  if (!byId("krispy-dialog").open) return;
  if (!krispyLinked && state) {
    krispyText("krispy-status", state.linked ? "krispyPhoneLinked" : "krispyOwnerHelp");
    byId("krispy-revoke").hidden = !state.linked;
    byId("krispy-owner").hidden = false;
    return;
  }
  krispyText("krispy-status", krispyLinked ? "krispyAddPhoneHelp" : "krispyPairHelp");
  if (krispyLinked) showKrispyRecipients(state?.recipients);
  showKrispyForm("krispyCode", krispyLinked ? "krispyAddPhone" : "krispyPair", "[a-fA-F0-9]{24}", async code => {
    const token = localStorage.getItem(krispyBrowserKey) ?? Array.from(crypto.getRandomValues(new Uint8Array(32)), byte =>
      byte.toString(16).padStart(2, "0")).join("");
    const result = await krispyRequest("pair", { token, code: code.toLowerCase() });
    localStorage.setItem(krispyBrowserKey, token);
    krispyLinked = true;
    setKrispyMarks(result.marks);
    byId("krispy-form").hidden = true;
    krispyText("krispy-status", "krispyLinked");
    showKrispyRecipients(result.recipients);
  });
}

function showKrispyRecipients(count) {
  const element = byId("krispy-recipients");
  element.hidden = !Number.isInteger(count);
  if (!element.hidden) element.textContent = t("krispyRecipients") + " · " + count;
}

// Keep the lock and result when a refresh or a language change rebuilds the card.
let googleTestBusy = false;
let googleTestResult = "";
let googleTestCounts = "";
function updateGoogleTest() {
  const button = byId("google-test");
  if (!button) return;
  button.disabled = googleTestBusy;
  const status = byId("google-test-result");
  status.hidden = !googleTestResult;
  status.textContent = googleTestResult ? t(googleTestResult) + googleTestCounts : "";
}

async function testGoogleBell() {
  if (googleTestBusy) return;
  googleTestBusy = true;
  googleTestResult = "googleSending";
  googleTestCounts = "";
  updateGoogleTest();
  try {
    const token = localStorage.getItem(krispyBrowserKey);
    if (!token) throw 401;
    const { accepted, total } = await krispyRequest("google-test", { token });
    if (!Number.isInteger(total) || total < 1 || !Number.isInteger(accepted) || accepted < 0 || accepted > total) {
      throw new Error("Invalid test response");
    }
    googleTestResult = accepted === total ? "googleAccepted" : accepted ? "googlePartial" : "googleFailed";
    googleTestCounts = " (" + accepted + "/" + total + ")";
  } catch (error) {
    googleTestResult = error === 429 ? "googleWait" : typeof error === "number" ? "googleFailed" : "googleUnknown";
  } finally {
    updateGoogleTest();
    setTimeout(() => {
      googleTestBusy = false;
      updateGoogleTest();
    }, 60000);
  }
}

function decorateKrispyCard(card, actions, index) {
  const platform = krispySources[index];
  const mark = krispyMarks.find(item => item.platform === platform);
  if (mark && krispyLinked) { // Vista simple: el aviso de Krispy solo se ve en el navegador de Krispy.
    const date = dateLabel(new Date(mark.marked_at), { dateStyle: "short", timeStyle: "short" });
    const status = mark.sent_at ? "krispyMarked" : "krispyPending";
    const outcome = Number.isInteger(mark.attempted)
      ? t("krispyAcceptedCount") + " " + mark.accepted + "/" + mark.attempted
      : t(status);
    card.append(node("p", outcome + " · " + date, "status"));
  }
  if (!krispyLinked) return;
  if (!platform) {
    const unavailable = node("button", t("krispyRing"), "button");
    unavailable.type = "button";
    unavailable.disabled = true;
    actions.append(unavailable);
    card.append(node("p", t("krispyPublicOnly"), "muted"));
    return;
  }
  const bell = node("button", t("krispyRing"), "button");
  bell.type = "button";
  bell.setAttribute("aria-label", t("krispyRing") + " · " + nameFor(platforms[index]));
  bell.addEventListener("click", () => {
    showKrispyDialog("krispyRing", "krispyReviewHelp");
    showKrispyForm("krispyReviewId", "krispySend", "[a-zA-Z0-9_.:\\-]{4,200}", async reviewId => {
      const token = localStorage.getItem(krispyBrowserKey);
      const result = await krispyRequest("ring", { token, platform, reviewId });
      setKrispyMarks(result.marks);
      byId("krispy-form").hidden = true;
      krispyText("krispy-status", result.duplicate ? "krispyDuplicate" : "krispySent");
    });
  });
  actions.append(bell);
  if (platform === "google-maps") {
    const test = node("button", t("googleTest"), "button");
    test.id = "google-test";
    test.type = "button";
    test.addEventListener("click", testGoogleBell);
    actions.append(test);
    const status = node("p", "", "muted");
    status.id = "google-test-result";
    status.setAttribute("role", "status");
    card.append(status);
    queueMicrotask(updateGoogleTest);
  }
}

if (krispyApi) {
  document.addEventListener("DOMContentLoaded", () => {
    byId("krispy-open").hidden = false;
    byId("krispy-open").addEventListener("click", () => {
      void openKrispySettings().catch(() => krispyText("krispy-status", "krispyFailed"));
    });
    byId("krispy-form").addEventListener("submit", async event => {
      event.preventDefault();
      const submit = byId("krispy-submit");
      submit.disabled = true;
      try {
        await krispySubmit(byId("krispy-input").value.trim());
      } catch (error) {
        const key = error === 404 ? "krispyBadCode" : error === 409 ? "krispyPending" : error === 502 ? "krispyIncomplete"
          : error === 429 ? "pushRate" : "krispyFailed";
        krispyText("krispy-status", key);
        if (error === 401) void refreshKrispy().catch(() => {});
      } finally {
        submit.disabled = false;
      }
    });
    byId("krispy-owner").addEventListener("click", async event => {
      const button = event.target;
      if (!["krispy-code", "krispy-revoke"].includes(button.id) || button.disabled) return;
      button.disabled = true;
      try {
        const device = await krispyDevice();
        if (!device) throw new Error();
        if (button.id === "krispy-code") {
          const result = await krispyRequest("code", device);
          const output = byId("krispy-code-output");
          output.value = result.code;
          output.hidden = false;
          output.select();
          krispyText("krispy-status", "krispyCodeReady");
        } else {
          await krispyRequest("revoke", device);
          krispyOwnerLinked = false;
          renderPlatforms();
          byId("krispy-revoke").hidden = true;
          byId("krispy-code-output").hidden = true;
          byId("krispy-code-output").value = "";
          krispyText("krispy-status", "krispyOwnerHelp");
        }
      } catch {
        krispyText("krispy-status", "krispyFailed");
      } finally {
        button.disabled = false;
      }
    });
    const state = node("p", t("linkUnknown"), "muted");
    state.id = "phone-link-state";
    state.setAttribute("role", "status");
    byId("krispy-open").before(state);
    const refresh = () => {
      if (!document.hidden) void refreshKrispy().catch(() => krispyText("phone-link-state", "linkUnknown"));
    };
    const refreshInbox = () => { if (!document.hidden) void updateKrispyInbox().catch(() => {}); };
    document.addEventListener("visibilitychange", refresh);
    document.addEventListener("visibilitychange", refreshInbox);
    byId("bell").addEventListener("click", refreshInbox);
    navigator.serviceWorker?.addEventListener("message", event => {
      if (event.source === navigator.serviceWorker.controller && event.data?.type === "COFFEE_REVIEW_RECEIVED") {
        window.setTimeout(refreshInbox, 1000);
      }
    });
    window.addEventListener("online", refreshInbox);
    window.setInterval(refreshInbox, 30000);
    refresh();
    refreshInbox();
  });
}
