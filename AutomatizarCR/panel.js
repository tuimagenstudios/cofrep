"use strict";

const platforms = [
  { names: ["2ГИС", "2GIS"], main: "listing", panel: "https://account.2gis.com/", listing: "https://2gis.ru/khabarovsk/firm/70000001017399078/tab/reviews" },
  { names: ["Google Maps", "Google Maps"], main: "listing", panel: "https://business.google.com/", listing: "https://www.google.com/maps/place/Coffee+Republic/@48.478781,135.067409,17z/data=!4m8!3m7!1s0x5efaea21b3c38837:0xaa7355dea957936f!8m2!3d48.478781!4d135.0699839!9m1!1b1!16s%2Fg%2F11b75hskpx?entry=ttu&g_ep=EgoyMDI2MTIxNC4wIKXMDSoASAFQAw%3D%3D" },
  { names: ["Яндекс Карты", "Yandex Maps"], main: "listing", panel: "https://yandex.ru/sprav/1353015756/p/edit/main?ncrnd=66936", listing: "https://yandex.ru/maps/org/kofe_repablik/1353015756/reviews/?ll=135.070022%2C48.478852&z=13" },
  { names: ["Яндекс Еда", "Yandex Eda"], main: "vendor", vendor: "https://vendor.yandex.ru/active" },
];
// Keep platform indices stable for the saved activity and Yandex monitoring.
const platformOrder = [0, 2, 3, 1];
const openedAction = { panel: "openedPanel", listing: "openedListing", request: "openedRequest", vendor: "openedVendor", search: "oldSearch", webReviews: "webReviews" };
const rounds = ["07:00", "09:00", "11:00", "13:00", "15:00", "17:00", "19:00", "21:00"];
const timeZone = "Asia/Vladivostok";
const storageKey = "coffee-republic-v2-panel";
const mobileDevice = navigator.userAgentData?.mobile === true || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const googleMobileListing = "https://maps.app.goo.gl/fw6tLog59gCjSqj17";
const googleAndroidPlace = "https://www.google.com/maps/place/Coffee+Republic,+Ulitsa+Murav'yeva-Amurskogo,+50,+Khabarovsk,+Khabarovsk+Krai,+Rusia,+680000/data=!4m2!3m1!1s0x5efaea21b3c38837:0xaa7355dea957936f!18m1!1e1";
const googleWebSearch = "https://www.google.com/search?q=Coffee+Republic+Muravyova-Amurskogo+50+Khabarovsk+reviews";
const copy = {
  navigation: ["Навигация", "Navegación"],
  area: ["УПРАВЛЕНИЕ РЕПУТАЦИЕЙ", "GESTIÓN DE REPUTACIÓN"],
  title: ["Отзывы гостей", "Reseñas de clientes"],
  address: ["Хабаровск, улица Муравьёва-Амурского, 50", "Jabárovsk, calle Muraviova-Amurskogo, 50"],
  localTime: ["Местное время", "Hora del local"],
  zone: ["Хабаровск · UTC+10", "Jabárovsk · UTC+10"],
  sources: ["Площадки", "Plataformas"],
  activity: ["История нажатий", "Actividad manual"],
  activityInfo: ["Здесь отмечены нажатия на ссылки. Открытие страницы не проверяется.", "Se registran los enlaces que tocaste. La app no puede confirmar si se abrieron."],
  noVisits: ["Вы ещё не нажимали на ссылки.", "Todavía no tocaste ningún enlace."],
  clearVisits: ["Очистить историю", "Borrar historial"],
  openedPanel: ["Кабинет", "Panel de respuestas"],
  openedListing: ["Карточка", "Ficha pública"],
  openedRequest: ["Форма отзыва", "Formulario de reseña"],
  openedVendor: ["Кабинет партнёра", "Panel del comercio"],
  schedule: ["График проверок", "Horario de vigilancia"],
  scheduleInfo: ["Восемь проверок по времени Хабаровска.", "Ocho rondas previstas en horario de Jabárovsk."],
  notActive: ["Мониторинг не запущен", "Vigilancia sin activar"],
  manual: ["Ручной доступ", "Acceso manual"],
  lastCheck: ["Последняя проверка", "Última comprobación"],
  nextCheck: ["Следующая проверка", "Próximo control"],
  panel: ["Открыть для ответа", "Abrir para responder"],
  listing: ["Посмотреть отзывы", "Ver reseñas públicas"],
  openMaps: ["Открыть в Google Maps", "Abrir en Google Maps"],
  businessPanel: ["Ответить в профиле компании", "Responder en el panel de empresa"],
  oldSearch: ["Поиск в Google", "Búsqueda en Google"],
  webReviews: ["Отзывы в браузере", "Ver reseñas en el navegador"],
  findOnGoogle: ["Найти кафе в Google", "Buscar Coffee Republic en Google"],
  moreGoogle: ["Другие способы открытия", "Más opciones para abrir las reseñas"],
  nativeGoogle: ["Открыть в приложении Google Maps", "Usar la app Google Maps"],
  nativeChrome: ["Открыть в Chrome", "Usar Chrome"],
  mapsAttempt: ["Открываем Google Maps…", "Abriendo Google Maps…"],
  reviewsAttempt: ["Открываем отзывы…", "Abriendo las reseñas…"],
  externalHelp: ["Если карта закрылась, найдите кафе в Google.", "Si se cerró el mapa, probá la búsqueda de Google."],
  shareReviews: ["Поделиться ссылкой", "Compartir enlace"],
  copyReviews: ["Скопировать ссылку на отзывы", "Copiar enlace de reseñas"],
  reviewsCopied: ["Ссылка скопирована. Вставьте её в Chrome.", "Enlace copiado. Pegalo en Chrome."],
  copyManually: ["Скопируйте ссылку и вставьте её в Chrome.", "Copiá el enlace y pegalo en Chrome."],
  mapsReviews: ["В Google Maps откройте «Отзывы» и выберите «Сначала новые».", "En Maps tocá «Opiniones» o «Reseñas» y elegí «Recientes»."],
  request: ["Открыть форму отзыва", "Abrir formulario de reseña"],
  vendor: ["Открыть кабинет партнёра", "Abrir panel del comercio"],
  choose: ["Выберите кофейню в кабинете площадки.", "Seleccioná la cafetería en el panel de la plataforma."],
  alerts: ["Уведомления", "Avisos"],
  newReview: ["Новый отзыв", "Nueva reseña"],
  pushEnable: ["Включить уведомления", "Activar notificaciones"],
  pushRetry: ["Проверить снова", "Volver a comprobar"],
  pushBlocked: ["Уведомления заблокированы. Разрешите их для cofrep.com в настройках Chrome.", "Las notificaciones están bloqueadas. Permitilas para cofrep.com en la configuración de Chrome."],
  pushOffline: ["Нет связи со службой уведомлений.", "No se pudo conectar con el servicio de avisos."],
  pushInactive: ["На этом устройстве уведомления не включены.", "Las notificaciones no están activas en este dispositivo."],
  pushDisable: ["Отключить уведомления", "Desactivar notificaciones"],
  pushTest: ["Проверить уведомления", "Probar notificación"],
  pushReady: ["Уведомления включены на этом устройстве.", "Las notificaciones están activadas en este dispositivo."],
  pushWorking: ["Подключение к службе уведомлений…", "Conectando con el servicio de notificaciones…"],
  pushFailed: ["Не удалось настроить уведомления. Проверьте интернет и разрешение в браузере.", "No se pudo completar la operación. Revisá la conexión y el permiso en el navegador."],
  pushQueued: ["Проверочное уведомление поставлено в очередь.", "El aviso de prueba quedó en cola."],
  pushSent: ["Уведомление отправлено на это устройство.", "El aviso se envió a este dispositivo."],
  pushRate: ["Подождите минуту и попробуйте снова.", "Esperá un minuto antes de volver a comprobar el aviso."],
  pushRenew: ["Нажмите «Включить уведомления», чтобы повторно подключить это устройство.", "Tocá Activar notificaciones para volver a conectar este dispositivo."],
  alertEmpty: ["Новых уведомлений пока нет. Они появятся после подключения проверок.", "Todavía no hay avisos. Aparecerán cuando se conecte la vigilancia."],
  close: ["Закрыть", "Cerrar"],
  install: ["Установить", "Instalar"],
  installIos: ["iPhone и iPad. В Safari нажмите «Поделиться», затем «На экран Домой».", "iPhone y iPad. En Safari, tocá Compartir y luego Añadir a pantalla de inicio."],
  installMac: ["Mac. В Safari откройте «Файл» → «Добавить в Dock».", "Mac. En Safari, elegí Archivo → Añadir al Dock."],
  installChromium: ["Android и Windows. В Chrome или Edge откройте меню и выберите установку приложения. В Chrome на Android этот пункт может называться «Добавить на главный экран».", "Android y Windows. Abrí el menú de Chrome o Edge y elegí instalar la app. En Chrome para Android puede aparecer como Añadir a pantalla de inicio."],
  updateAvailable: ["Доступна новая версия", "Hay una versión nueva"],
  update: ["Обновить", "Actualizar"],
  pilot: ["Пилот · Яндекс Карты", "Piloto · Yandex Maps"],
  partial: ["Частичное покрытие", "Cobertura parcial"],
  error: ["Ошибка проверки", "Error de comprobación"],
  paused: ["Площадка ограничила доступ. Проверки приостановлены.", "La plataforma limitó el acceso. Vigilancia pausada."],
  running: ["Идёт проверка", "Revisión en curso"],
  check: ["Проверить сейчас", "Revisar ahora"],
  waiting: ["Повторная проверка доступна через 10 минут после предыдущей.", "Podés volver a revisar 10 minutos después del último intento."],
  noAlerts: ["Сохранённых уведомлений нет.", "No hay avisos registrados."],
  read: ["Отметить прочитанным", "Marcar como leído"],
  switchLanguage: ["Cambiar a español", "Переключить на русский"],
  krispySetup: ["Подключение Krispy", "Vincular Krispy"],
  krispyRing: ["Позвонить · Krispy", "Tocar timbre · Krispy"],
  googleTest: ["Проверить звонок Google Maps", "Probar timbre de Google Maps"],
  googleSending: ["Отправляем тест…", "Enviando prueba…"],
  googleAccepted: ["Сервис принял тест для всех телефонов.", "El servicio aceptó la prueba para todos los teléfonos."],
  googlePartial: ["Часть отправок не удалась. Принято", "Falló parte del envío. El servicio aceptó"],
  googleFailed: ["Не удалось отправить тест.", "Falló el envío de la prueba."],
  googleUnknown: ["Нет подтверждения от сервиса.", "No se pudo confirmar el envío."],
  googleWait: ["Подождите минуту между проверками.", "Esperá un minuto entre pruebas."],
  krispyPublicOnly: ["Нет открытой страницы отзывов", "Sin ficha pública de reseñas"],
  krispyCreateCode: ["Создать одноразовый код", "Generar código de un solo uso"],
  krispyCode: ["Одноразовый код", "Código de un solo uso"],
  krispyCodeReady: ["Введите код в браузере Krispy в течение 10 минут.", "Ingresá este código en el navegador de Krispy dentro de 10 minutos."],
  krispyPair: ["Подключить", "Vincular"],
  krispyPairHelp: ["Введите код с телефона, который будет получать уведомления.", "Ingresá el código del celular que recibirá los avisos."],
  krispyRevoke: ["Отключить Krispy", "Desvincular Krispy"],
  krispyOwnerHelp: ["Этот телефон будет получать уведомления Krispy.", "Este teléfono recibirá los avisos de Krispy."],
  krispyLinked: ["Браузер Krispy подключён.", "El navegador de Krispy está vinculado."],
  krispyLinkedStatus: ["Krispy подключён", "Krispy vinculado"],
  krispyUnlinkedStatus: ["Krispy не подключён здесь", "Krispy sin vincular aquí"],
  linkUnknown: ["Связь с Krispy не подтверждена.", "No se pudo confirmar el vínculo con Krispy."],
  krispyPhoneLinked: ["Этот телефон подключён к Krispy.", "Este teléfono está vinculado a Krispy."],
  krispyAddPhone: ["Добавить телефон", "Añadir teléfono"],
  krispyAddPhoneHelp: ["Введите одноразовый код с нового телефона.", "Ingresá el código del teléfono que querés añadir."],
  krispyRecipients: ["Подключено телефонов", "Teléfonos vinculados"],
  krispyReviewId: ["Идентификатор нового отзыва", "Identificador de la reseña nueva"],
  krispyReviewHelp: ["Введите неизменяемый идентификатор нового публичного отзыва.", "Ingresá el identificador estable de la reseña pública nueva."],
  krispySend: ["Отправить уведомление", "Enviar aviso"],
  krispySent: ["Уведомление принято службой доставки.", "El servicio de notificaciones aceptó el aviso."],
  krispyDuplicate: ["Уведомление об этом отзыве уже отправлено.", "Ya se envió un aviso por esta reseña."],
  krispyMarked: ["Krispy отметил", "Krispy marcó"],
  krispyPending: ["Отмечено · ожидает отправки", "Marcado · envío pendiente"],
  krispyBadCode: ["Код недействителен или просрочен.", "El código no es válido o venció."],
  krispyFailed: ["Не удалось выполнить действие. Повторите попытку.", "No se pudo completar la acción. Volvé a intentarlo."],
};

function readState() {
  try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
}

const saved = readState() || {};
let language = saved.language === "es" ? "es" : "ru";
let monitor = null;
let checking = false;
let visits = Array.isArray(saved.visits)
  ? saved.visits.filter(visit => platforms[visit.platform] && Object.prototype.hasOwnProperty.call(openedAction, visit.kind) && Number.isFinite(visit.at)).slice(0, 10)
  : [];
const byId = id => document.getElementById(id);
const t = key => copy[key][language === "ru" ? 0 : 1];
const nameFor = platform => platform.names[language === "ru" ? 0 : 1];

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function renderChildren(parent, children) {
  parent.textContent = "";
  parent.append(...children);
}

function saveState() {
  try { localStorage.setItem(storageKey, JSON.stringify({ language, visits })); } catch { /* State stays available in this tab. */ }
}

function dateLabel(date, options) {
  return new Intl.DateTimeFormat(language, { ...options, timeZone, hourCycle: "h23" }).format(date);
}

function renderClock() {
  const now = new Date();
  byId("clock").dateTime = now.toISOString();
  byId("clock").textContent = dateLabel(now, { hour: "2-digit", minute: "2-digit" });
}

function renderVisits() {
  const list = byId("visits");
  byId("clear-visits").disabled = visits.length === 0;
  renderChildren(list, visits.map(visit => {
    const item = node("li");
    const action = openedAction[visit.kind];
    item.append(
      node("span", nameFor(platforms[visit.platform]) + " · " + t(action)),
      node("time", dateLabel(visit.at, { dateStyle: "short", timeStyle: "short" }), "muted"),
    );
    return item;
  }));
  if (!visits.length) list.append(node("li", t("noVisits"), "muted"));
}

function officialLink(platform, index, kind) {
  const googlePhone = mobileDevice && index === 1;
  const primary = googlePhone ? "listing" : platform.panel ? "panel" : platform.main;
  const mobileMaps = mobileDevice && index === 1 && kind === "listing";
  const webReviews = index === 1 && kind === "webReviews";
  const bundledPanel = location.origin === "https://appassets.androidplatform.net";
  const label = mobileMaps ? "openMaps" : googlePhone && kind === "panel" ? "businessPanel" : kind;
  const link = node("a", t(label), "button" + (kind === primary ? " primary" : ""));
  // Use ordinary HTTPS anchors, including when opened from a messaging app.
  link.href = mobileMaps ? googleMobileListing : webReviews ? platform.listing : platform[kind];
  link.target = bundledPanel ? "_self" : "_blank";
  link.rel = "noopener noreferrer";
  link.addEventListener("click", () => {
    if (mobileMaps || webReviews) {
      const feedback = link.parentElement.querySelector("[data-google-feedback]");
      if (feedback) {
        feedback.hidden = false;
        const opening = t(mobileMaps ? "mapsAttempt" : "reviewsAttempt");
        feedback.textContent = opening;
        setTimeout(() => {
          if (feedback.textContent === opening) feedback.textContent = t("externalHelp");
        }, 1400);
      }
    }
    visits = [{ platform: index, kind, at: Date.now() }, ...visits].slice(0, 10);
    saveState();
    renderVisits();
  });
  return link;
}

function appendReviewOptions(container, platform, index) {
  if (!mobileDevice || index !== 1) return;
  container.append(officialLink(platform, index, "webReviews"));
  if (location.origin === "https://appassets.androidplatform.net") return;
  // Keep a same-tab search available outside both Maps URL patterns.
  const search = node("a", t("findOnGoogle"), "button");
  search.href = googleWebSearch;
  search.target = "_self";
  search.rel = "noreferrer";
  container.append(search);
  const copyLink = node("button", t("copyReviews"), "button");
  copyLink.type = "button";
  const message = node("p", "", "muted");
  message.dataset.googleFeedback = "";
  message.setAttribute("role", "status");
  message.hidden = true;
  copyLink.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(platform.listing);
      message.textContent = t("reviewsCopied");
      message.hidden = false;
    } catch {
      message.hidden = true;
      window.prompt(t("copyManually"), platform.listing);
    }
  });
  const options = node("details", "", "google-options");
  options.append(node("summary", t("moreGoogle")));
  if (/Android/i.test(navigator.userAgent)) {
    // Keep explicit app launches as a second choice for Google custom tabs.
    for (const [label, target, packageName, backup] of [
      ["nativeGoogle", googleAndroidPlace, "com.google.android.apps.maps", googleMobileListing],
      ["nativeChrome", platform.listing, "com.android.chrome", platform.listing],
    ]) {
      const link = node("a", t(label), "button");
      link.href = "intent://" + target.slice("https://".length) + "#Intent;scheme=https;package=" +
        packageName + ";S.browser_fallback_url=" + encodeURIComponent(backup) + ";end";
      link.rel = "noopener noreferrer";
      options.append(link);
    }
  }
  options.append(copyLink);
  if (navigator.share) {
    const share = node("button", t("shareReviews"), "button");
    share.type = "button";
    share.addEventListener("click", async () => {
      try {
        await navigator.share({ url: platform.listing });
      } catch (error) {
        if (error.name !== "AbortError") {
          message.textContent = t("externalHelp");
          message.hidden = false;
        }
      }
    });
    options.append(share);
  }
  container.append(options, message);
}

function renderMonitorState() {
  const badge = byId("monitor-state");
  if (!krispyApi) {
    badge.hidden = false;
    badge.textContent = t(monitor ? "pilot" : "notActive");
    return;
  }
  const linked = krispyLinked || krispyOwnerLinked === true;
  badge.hidden = !linked && krispyOwnerLinked === null;
  badge.textContent = badge.hidden ? "" : t(linked ? "krispyLinkedStatus" : "krispyUnlinkedStatus");
}

function renderPlatforms() {
  renderMonitorState();
  renderChildren(byId("source-cards"), platformOrder.map(index => {
    const platform = platforms[index];
    const pilot = index === 2 ? monitor : null;
    const card = node("article", "", "card");
    const heading = node("div", "", "section-head");
    const state = pilot && pilot.last ? pilot.last.state : null;
    heading.append(node("h3", nameFor(platform)), node("span", t(state || "manual"), "status"));
    const checks = node("dl", "", "checks");
    for (const key of ["lastCheck", "nextCheck"]) {
      const field = node("div");
      const date = pilot && (key === "lastCheck" ? pilot.lastSuccessful : pilot.next);
      const value = date
        ? dateLabel(new Date(date), { dateStyle: "short", timeStyle: "short" })
        : "—";
      field.append(node("dt", t(key)), node("dd", value));
      checks.append(field);
    }
    const actions = node("div", "", "card-actions");
    if (platform.panel) actions.append(officialLink(platform, index, "panel"));
    actions.append(officialLink(platform, index, platform.main));
    appendReviewOptions(actions, platform, index);
    if (pilot) {
      const check = node("button", t(checking ? "running" : "check"), "button");
      check.type = "button";
      check.disabled = checking;
      check.addEventListener("click", async () => {
        checking = true;
        const label = check.textContent;
        check.disabled = true;
        check.textContent = t("running");
        try {
          const response = await fetch("./api/check", { method: "POST" });
          if (response.status === 429) {
            const result = await response.json();
            window.alert(t(result.error === "paused" ? "paused" : "waiting"));
          }
          else if (!response.ok) window.alert(t("error"));
        } catch { window.alert(t("error")); }
        finally {
          checking = false;
          check.disabled = false;
          check.textContent = label;
          await updateMonitor();
        }
      });
      actions.append(check);
    }
    card.append(heading, checks, actions, node("p", t(mobileDevice && index === 1 ? "mapsReviews" : "choose"), "muted"));
    decorateKrispyCard(card, actions, index);
    return card;
  }));
}

function renderAlerts() {
  const alerts = monitor ? monitor.alerts : krispyAlerts;
  const unread = monitor ? monitor.unread : krispyUnread;
  byId("alert-count").textContent = String(unread);
  byId("bell").setAttribute("aria-label", t("alerts") + " · " + unread);
  byId("alert-empty").textContent = t(monitor || krispyOwnerLinked ? "noAlerts" : "alertEmpty");
  byId("alert-empty").hidden = alerts.length > 0;
  renderChildren(byId("alert-list"), alerts.map(alert => {
    const index = monitor ? 2 : krispySources.indexOf(alert.platform);
    const platform = platforms[index];
    const item = node("li");
    item.append(node("strong", t("newReview") + " · " + nameFor(platform)));
    if (alert.sentAt) {
      const time = node("time", dateLabel(new Date(alert.sentAt), { dateStyle: "short", timeStyle: "short" }), "muted");
      time.dateTime = alert.sentAt;
      item.append(time);
    }
    if (platform.listing) item.append(officialLink(platform, index, "listing"));
    appendReviewOptions(item, platform, index);
    if (!alert.read) {
      const mark = node("button", t("read"));
      mark.type = "button";
      mark.addEventListener("click", async () => {
        mark.disabled = true;
        try {
          if (monitor) {
            const response = await fetch("./api/alerts/" + encodeURIComponent(alert.id) + "/read", { method: "POST" });
            if (!response.ok) throw new Error();
            await updateMonitor();
          } else await updateKrispyInbox(alert.id);
        } catch {
          window.alert(t("error"));
        } finally {
          mark.disabled = false;
        }
      });
      item.append(mark);
    }
    return item;
  }));
}

async function updateMonitor() {
  if (location.protocol !== "http:" || location.hostname !== "127.0.0.1") return;
  try {
    const response = await fetch("./api/monitor", { cache: "no-store" });
    if (!response.ok) return;
    monitor = await response.json();
    renderPlatforms();
    renderAlerts();
  } catch { /* Retain the last successful view. */ }
}

function render() {
  document.documentElement.lang = language;
  document.title = "Coffee Republic · " + t("title");
  for (const element of document.querySelectorAll("[data-copy]")) element.textContent = t(element.dataset.copy);
  for (const element of document.querySelectorAll("[data-label]")) element.setAttribute("aria-label", t(element.dataset.label));
  byId("language").textContent = language === "ru" ? "Español" : "Русский";
  byId("language").lang = language === "ru" ? "es" : "ru";
  byId("language").setAttribute("aria-label", t("switchLanguage"));
  renderClock();
  renderPlatforms();
  renderVisits();
  renderAlerts();
}

byId("language").addEventListener("click", () => {
  language = language === "ru" ? "es" : "ru";
  saveState();
  render();
});
byId("bell").addEventListener("click", () => byId("alerts").showModal());
byId("clear-visits").addEventListener("click", () => {
  visits = [];
  saveState();
  renderVisits();
});
const activity = byId("activity");
activity.open = location.hash === "#activity";
for (const link of document.querySelectorAll(".masthead a[href^='#']")) {
  link.addEventListener("click", () => { activity.open = link.hash === "#activity"; });
}
window.addEventListener("hashchange", () => { activity.open = location.hash === "#activity"; });
if (new URLSearchParams(location.search).get("avisos") === "1") byId("alerts").showModal();
renderChildren(byId("rounds"), rounds.map(hour => node("li", hour)));
render();
setInterval(renderClock, 15000);
void updateMonitor();
setInterval(updateMonitor, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) void updateMonitor(); });
