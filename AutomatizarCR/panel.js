"use strict";

const platforms = [
  { names: ["2ГИС", "2GIS"], panel: "https://account.2gis.com/", listing: "https://2gis.ru/khabarovsk/firm/70000001017399078/tab/reviews" },
  { names: ["Google Maps", "Google Maps"], panel: "https://business.google.com/", listing: "https://www.google.com/maps/place/Coffee+Republic/data=!4m2!3m1!1s0x5efaea21b3c38837:0xaa7355dea957936f" },
  { names: ["Яндекс Карты", "Yandex Maps"], panel: "https://business.yandex.ru/sprav/", listing: "https://yandex.com/maps/org/kofe_repablik/1353015756/reviews/" },
  { names: ["Яндекс Еда", "Yandex Eda"] },
];
const rounds = ["07:00", "09:00", "11:00", "13:00", "15:00", "17:00", "19:00", "21:00"];
const timeZone = "Asia/Vladivostok";
const storageKey = "coffee-republic-v2-panel";
const copy = {
  navigation: ["Навигация", "Navegación"],
  area: ["УПРАВЛЕНИЕ РЕПУТАЦИЕЙ", "GESTIÓN DE REPUTACIÓN"],
  title: ["Отзывы гостей", "Reseñas de clientes"],
  address: ["Хабаровск, улица Муравьёва-Амурского, 50", "Jabárovsk, calle Muraviova-Amurskogo, 50"],
  localTime: ["Местное время", "Hora del local"],
  zone: ["Хабаровск · UTC+10", "Jabárovsk · UTC+10"],
  sources: ["Площадки", "Plataformas"],
  activity: ["Открытые площадки", "Actividad manual"],
  activityInfo: ["История открытий в этом браузере.", "Historial de aperturas en este navegador."],
  noVisits: ["Пока ничего не открывали.", "Todavía no abriste ninguna plataforma."],
  openedPanel: ["Открыт кабинет", "Panel abierto"],
  openedListing: ["Открыта карточка", "Ficha abierta"],
  schedule: ["График проверок", "Horario de vigilancia"],
  scheduleInfo: ["Восемь проверок по времени Хабаровска.", "Ocho rondas previstas en horario de Jabárovsk."],
  notActive: ["Мониторинг не запущен", "Vigilancia sin activar"],
  manual: ["Ручной доступ", "Acceso manual"],
  pending: ["Нужна настройка", "Pendiente de configurar"],
  lastCheck: ["Последняя проверка", "Última comprobación"],
  nextCheck: ["Следующая проверка", "Próximo control"],
  panel: ["Открыть для ответа", "Abrir para responder"],
  listing: ["Посмотреть отзывы", "Ver reseñas públicas"],
  choose: ["Выберите кофейню в кабинете площадки.", "Seleccioná la cafetería en el panel de la plataforma."],
  missing: ["Ссылка на кабинет кофейни ожидает подтверждения.", "Falta confirmar el enlace al panel de esta cafetería."],
  alerts: ["Уведомления", "Avisos"],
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
};

function readState() {
  try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
}

const saved = readState() || {};
let language = saved.language === "es" ? "es" : "ru";
let monitor = null;
let checking = false;
let visits = Array.isArray(saved.visits)
  ? saved.visits.filter(visit => platforms[visit.platform] && ["panel", "listing"].includes(visit.kind) && Number.isFinite(visit.at)).slice(0, 10)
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
  renderChildren(list, visits.map(visit => {
    const item = node("li");
    const action = visit.kind === "panel" ? "openedPanel" : "openedListing";
    item.append(
      node("span", nameFor(platforms[visit.platform]) + " · " + t(action)),
      node("time", dateLabel(visit.at, { dateStyle: "short", timeStyle: "short" }), "muted"),
    );
    return item;
  }));
  if (!visits.length) list.append(node("li", t("noVisits"), "muted"));
}

function officialLink(platform, index, kind) {
  const link = node("a", t(kind), "button" + (kind === "panel" ? " primary" : ""));
  link.href = platform[kind];
  link.target = location.origin === "https://appassets.androidplatform.net" ? "_self" : "_blank";
  link.rel = "noopener noreferrer";
  link.addEventListener("click", () => {
    visits = [{ platform: index, kind, at: Date.now() }, ...visits].slice(0, 10);
    saveState();
    renderVisits();
  });
  return link;
}

function renderPlatforms() {
  byId("monitor-state").textContent = t(monitor ? "pilot" : "notActive");
  renderChildren(byId("source-cards"), platforms.map((platform, index) => {
    const pilot = index === 2 ? monitor : null;
    const card = node("article", "", "card");
    const heading = node("div", "", "section-head");
    const state = pilot && pilot.last ? pilot.last.state : null;
    heading.append(node("h3", nameFor(platform)), node("span", t(state || (platform.panel ? "manual" : "pending")), "status"));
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
    if (platform.panel) {
      actions.append(officialLink(platform, index, "panel"), officialLink(platform, index, "listing"));
    } else {
      const pending = node("button", t("panel"), "button");
      pending.disabled = true;
      actions.append(pending);
    }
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
    card.append(heading, checks, actions, node("p", t(platform.panel ? "choose" : "missing"), "muted"));
    return card;
  }));
}

function renderAlerts() {
  const alerts = monitor ? monitor.alerts : [];
  byId("alert-count").textContent = String(monitor ? monitor.unread : 0);
  byId("alert-empty").textContent = t(monitor ? "noAlerts" : "alertEmpty");
  byId("alert-empty").hidden = alerts.length > 0;
  renderChildren(byId("alert-list"), alerts.map(alert => {
    const item = node("li");
    const title = node("strong", "Yandex Maps · " + alert.rating + "/5");
    const detail = node("p", alert.text, "muted");
    const detected = node("time", dateLabel(new Date(alert.detected), { dateStyle: "short", timeStyle: "short" }), "muted");
    detected.dateTime = alert.detected;
    item.append(title, detected, detail, officialLink(platforms[2], 2, "panel"));
    if (!alert.read) {
      const mark = node("button", t("read"));
      mark.type = "button";
      mark.addEventListener("click", async () => {
        try {
          const response = await fetch("./api/alerts/" + encodeURIComponent(alert.id) + "/read", { method: "POST" });
          if (!response.ok) throw new Error();
          await updateMonitor();
        } catch { window.alert(t("error")); }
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
renderChildren(byId("rounds"), rounds.map(hour => node("li", hour)));
render();
setInterval(renderClock, 15000);
void updateMonitor();
setInterval(updateMonitor, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) void updateMonitor(); });
