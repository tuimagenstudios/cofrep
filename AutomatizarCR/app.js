"use strict";

const $ = id => document.getElementById(id);
const demoMode = new URLSearchParams(location.search).get("demo") === "1";
const storageKey = "coffee-republic-demo-reviews-v1";
const soundKey = "coffee-republic-sound-preference";
const templatesKey = "coffee-republic-reply-templates-v1";
const channels = ["Яндекс Карты", "2ГИС", "Google Maps"];
const samples = [
  ["Анна", 5, "Отличный флэт уайт и очень дружелюбные ребята за стойкой. Обязательно вернусь!", 0, true],
  ["Михаил", 2, "Кофе понравился, но заказ пришлось ждать почти 25 минут. Было бы здорово предупреждать о времени ожидания.", 1, true],
  ["Елена", 4, "Уютно, особенно утром. Хотелось бы больше вариантов десертов без сахара.", 2, false],
  ["Дмитрий", 5, "Взял капучино с собой. Быстро и вкусно.", 1, false],
  ["Ольга", 3, "Очень вкусные завтраки, но вечером было шумно.", 0, false],
];

function exampleReviews() {
  return samples.map(([name, rating, text, channel, unread], index) => ({
    id: String(index + 1), name, rating, text, channel: channels[channel], unread, demo: true,
    date: Date.now() - (index + 1) * 3600000, draft: "", saved: "",
  }));
}

function stored(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function loadReviews() {
  if (!demoMode) return [];
  const savedDemo = stored(storageKey);
  if (Array.isArray(savedDemo)) return savedDemo.filter(review => review?.demo === true);
  const legacy = stored("coffee-republic-reviews-v1");
  if (!Array.isArray(legacy)) return exampleReviews();
  // Only known examples from the old prototype may cross into the demo store.
  const examples = legacy.filter(review => review && review.demo !== false && samples.some(
    ([name, rating, text, channel]) => review.name === name && review.rating === rating &&
      review.text === text && review.channel === channels[channel]));
  return examples.length ? examples.map(review => ({ ...review, demo: true })) : exampleReviews();
}
const reviews = loadReviews();
const defaultTemplates = [
  { id: "positive", name: "Положительный отзыв", text: "Спасибо, что поделились впечатлением! Будем рады видеть вас снова в Coffee Republic." },
  { id: "concern", name: "Замечание гостя", text: "Спасибо, что рассказали о своём визите. Нам жаль, что впечатление оказалось таким. Передадим ваш отзыв команде и разберёмся в ситуации." },
];
const savedTemplates = stored(templatesKey);
let templates = Array.isArray(savedTemplates) ? savedTemplates.filter(template =>
  template && typeof template.id === "string" && typeof template.name === "string" && typeof template.text === "string") : [...defaultTemplates];
let activeId = reviews[0]?.id;
let audio;
let sound = false;
let wantsSound = stored(soundKey) === true;
let toastTimer;
let sampleIndex = 0;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function persist() {
  return demoMode && store(storageKey, reviews);
}

function notify(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5500);
}

function ring() {
  if (!sound || audio?.state !== "running") return;
  const start = audio.currentTime;
  [660, 880, 1047].forEach((frequency, index) => {
    const time = start + index * .15;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = "sine";
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(.001, time);
    volume.gain.exponentialRampToValueAtTime(.18, time + .025);
    volume.gain.exponentialRampToValueAtTime(.001, time + .24);
    tone.connect(volume).connect(audio.destination);
    tone.start(time);
    tone.stop(time + .25);
  });
}

function ratingText(rating) {
  return "★".repeat(rating) + "☆".repeat(5 - rating);
}

function channelName(channel) {
  if (channel === channels[0]) return t("channels.yandex");
  if (channel === channels[1]) return t("channels.2gis");
  return channel;
}

function getVisible() {
  const query = $("search").value.trim().toLocaleLowerCase(reviewLanguage);
  const source = $("sourceFilter").value;
  const status = $("statusFilter").value;
  return reviews.filter(review => {
    const matchesText = [review.name, review.text, review.channel, channelName(review.channel)].some(value =>
      value.toLocaleLowerCase(reviewLanguage).includes(query));
    const matchesStatus = !status || ({
      new: review.unread, pending: review.replyStatus !== "published", draft: Boolean(review.draft),
      saved: Boolean(review.saved),
    })[status];
    return matchesText && (!source || review.channel === source) && matchesStatus;
  });
}

function renderList() {
  const visible = getVisible();
  $("reviewList").replaceChildren(...visible.map(review => {
    const item = element("li");
    const button = element("button");
    button.type = "button";
    if (review.id === activeId) button.setAttribute("aria-current", "true");
    const row = element("span", undefined, "row");
    row.append(element("strong", review.name), element("span", ratingText(review.rating), "stars"));
    const meta = element("span", undefined, "message-meta");
    meta.append(element("span", channelName(review.channel)));
    if (review.unread) meta.append(element("span", t("review.new"), "pill"));
    if (review.rating <= 2) meta.append(element("span", t("review.priority"), "pill urgent"));
    if (review.saved) meta.append(element("span", t("reply.local"), "pill"));
    button.append(row, meta, element("span", review.text, "review-excerpt"));
    button.addEventListener("click", () => {
      activeId = review.id;
      review.unread = false;
      persist();
      render();
      if (matchMedia("(max-width: 720px)").matches) $("detail").scrollIntoView({ block: "start" });
    });
    item.append(button);
    return item;
  }));
  if (!visible.length) $("reviewList").append(element("li", t(demoMode ? "inbox.noMatches" : "inbox.noConnection"), "empty"));
  $("average").textContent = reviews.length
    ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toLocaleString(reviewLanguage, { maximumFractionDigits: 1 })
    : "—";
  $("unanswered").textContent = reviews.filter(review => review.replyStatus !== "published").length;
  $("unread").textContent = reviews.filter(review => review.unread).length;
  $("draftCount").textContent = reviews.filter(review => review.draft).length;
}

function renderDetail() {
  const detail = $("detail");
  detail.replaceChildren();
  const review = getVisible().find(record => record.id === activeId);
  if (!review) {
    detail.append(element("p", t("reply.chooseReview"), "muted"));
    return;
  }
  const header = element("div", undefined, "detail-top");
  header.append(element("h3", review.name), element("span", ratingText(review.rating), "stars"));
  const meta = element("div", undefined, "message-meta");
  const dateFormat = new Intl.DateTimeFormat(reviewLanguage, { dateStyle: "medium", timeStyle: "short" });
  meta.append(element("span", channelName(review.channel)), element("span", "· " + dateFormat.format(review.date)));
  if (review.demo) meta.append(element("span", t("review.demo"), "pill"));
  const label = element("label", t("reply.label"));
  label.htmlFor = "reply";
  const reply = element("textarea");
  reply.id = "reply";
  reply.placeholder = t("reply.placeholder");
  reply.value = review.draft || review.saved;
  const actions = element("div", undefined, "actions");
  const save = element("button", t("reply.save"), "primary");
  save.type = "button";
  save.disabled = !reply.value.trim();
  const templateSelect = element("select");
  templateSelect.setAttribute("aria-label", t("templates.choose"));
  fillTemplates(templateSelect, review.rating >= 4 ? "positive" : "concern");
  templateSelect.disabled = !templates.length;
  const template = element("button", t("templates.insert"));
  template.type = "button";
  template.disabled = !templates.length;
  const publish = element("button", t("reply.publish"));
  publish.type = "button";
  publish.disabled = true;
  publish.setAttribute("aria-describedby", "publishStatus");
  const info = element("p", t("reply.publishHint"), "muted publish-note");
  info.id = "publishStatus";
  actions.append(save, templateSelect, template, publish);
  detail.append(header, meta, element("blockquote", review.text, "quote"), label, reply, actions, info);
  if (review.saved) detail.append(element("p", t("reply.savedBadge"), "saved"));

  function updateDraft() {
    review.draft = reply.value === review.saved ? "" : reply.value;
    persist();
    save.disabled = !reply.value.trim();
    renderList();
  }
  reply.addEventListener("input", updateDraft);
  template.addEventListener("click", () => {
    const selected = templates.find(item => item.id === templateSelect.value);
    if (!selected) return;
    const start = reply.value.length;
    const additionalText = (reply.value.trim() ? "\n\n" : "") + selected.text;
    reply.setRangeText(additionalText, start, start, "end");
    updateDraft();
    reply.focus();
  });
  save.addEventListener("click", () => {
    if (!reply.value.trim()) return;
    review.saved = reply.value.trim();
    review.draft = "";
    review.unread = false;
    const saved = persist();
    render();
    notify(saved ? t("reply.saved") : t("reply.storageUnavailable"));
  });
}

function render() {
  renderList();
  renderDetail();
}

function updateSoundLabel() {
  $("sound").textContent = t(sound ? "sound.enabled" : "sound.enable");
  $("soundHint").textContent = t(wantsSound ? "sound.savedPreference" : "sound.hint");
}

$("sound").addEventListener("click", async () => {
  if (sound) {
    sound = false;
    wantsSound = false;
  } else {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      audio ??= new Audio();
      await audio.resume();
      sound = audio.state === "running";
      if (sound) {
        wantsSound = true;
        ring();
      }
    } catch {
      notify(t("sound.unavailable"));
    }
  }
  store(soundKey, wantsSound);
  $("sound").setAttribute("aria-pressed", String(sound));
  updateSoundLabel();
});

$("sample").addEventListener("click", () => {
  if (!demoMode) return;
  const [name, rating, text, channel] = samples[sampleIndex++ % samples.length];
  reviews.unshift({ id: "sample-" + Date.now() + "-" + sampleIndex, name, rating,
    text, channel: channels[channel], unread: true, date: Date.now(), draft: "", saved: "", demo: true });
  persist();
  $("search").value = "";
  $("statusFilter").value = "";
  $("sourceFilter").value = "";
  render();
  ring();
  notify(t("reviews.sampleAdded") + " · " + channelName(channels[channel]) + " · " + rating + "/5");
});

function filterChanged() {
  if (!getVisible().some(review => review.id === activeId)) activeId = undefined;
  render();
}
$("search").addEventListener("input", filterChanged);
for (const id of ["statusFilter", "sourceFilter"]) $(id).addEventListener("change", filterChanged);
document.addEventListener("review-language-change", () => {
  $("toast").hidden = true;
  updateSoundLabel();
  applyMode();
  refreshTemplateChoices();
  render();
});
function applyMode() {
  $("modeTitle").textContent = t(demoMode ? "mode.demo" : "mode.disconnected");
  $("modeInfo").textContent = t(demoMode ? "mode.demoHint" : "mode.connectHint");
  const url = new URL(location.href);
  if (demoMode) url.searchParams.delete("demo");
  else url.searchParams.set("demo", "1");
  url.hash = "";
  $("modeLink").href = url.href;
  $("modeLink").textContent = t(demoMode ? "mode.closeDemo" : "mode.openDemo");
  for (const id of ["sample", "sound", "soundHint"]) $(id).hidden = !demoMode;
}

function fillTemplates(select, preferred, allowNew = false) {
  const options = templates.map(template => {
    const factory = defaultTemplates.find(item => item.id === template.id && item.name === template.name);
    const name = factory ? t(factory.id === "positive" ? "templates.positive" : "templates.concern") : template.name;
    const option = element("option", name);
    option.value = template.id;
    return option;
  });
  if (allowNew) {
    const option = element("option", t("templates.new"));
    option.value = "";
    options.unshift(option);
  }
  select.replaceChildren(...options);
  if (options.some(option => option.value === preferred)) select.value = preferred;
}

function refreshTemplateChoices(preferred = $("templateChoice").value) {
  fillTemplates($("templateChoice"), preferred, true);
}

function showTemplate() {
  const match = templates.find(template => template.id === $("templateChoice").value);
  $("templateName").value = match?.name ?? "";
  $("templateText").value = match?.text ?? "";
  $("templateRemove").disabled = !match;
}

$("templateChoice").addEventListener("change", showTemplate);
$("templateForm").addEventListener("submit", event => {
  event.preventDefault();
  const name = $("templateName").value.trim();
  const text = $("templateText").value.trim();
  if (!name || !text) return;
  const id = $("templateChoice").value || "template-" + Date.now();
  const index = templates.findIndex(template => template.id === id);
  if (index < 0) templates.push({ id, name, text });
  else templates[index] = { id, name, text };
  persistTemplates(id, "templates.saved");
});

function persistTemplates(id, message) {
  const saved = store(templatesKey, templates);
  refreshTemplateChoices(id);
  showTemplate();
  renderDetail();
  notify(t(saved ? message : "templates.storageUnavailable"));
}

$("templateRemove").addEventListener("click", () => {
  const id = $("templateChoice").value;
  if (!id || !window.confirm(t("templates.confirmRemove"))) return;
  templates = templates.filter(template => template.id !== id);
  persistTemplates("", "templates.removed");
});

$("templateRestore").addEventListener("click", () => {
  const custom = templates.filter(template => !defaultTemplates.some(item => item.id === template.id));
  templates = [...defaultTemplates, ...custom];
  persistTemplates(defaultTemplates[0].id, "templates.restored");
});

const navigation = [...document.querySelectorAll(".sidebar nav a")];
function markSection(hash) {
  for (const link of navigation) {
    if (link.hash === hash) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
for (const link of navigation) link.addEventListener("click", () => markSection(link.hash));
window.addEventListener("hashchange", () => markSection(location.hash || "#reviews"));
window.addEventListener("scroll", () => {
  const sections = navigation.map(link => document.querySelector(link.hash))
    .sort((a, b) => a.offsetTop - b.offsetTop);
  const visible = sections.filter(section => {
    const rect = section.getBoundingClientRect();
    return rect.top < innerHeight * .42 && rect.bottom > 0;
  });
  const anchored = sections.find(section => "#" + section.id === location.hash);
  if (anchored) {
    const rect = anchored.getBoundingClientRect();
    const distanceToEnd = document.documentElement.scrollHeight - innerHeight - scrollY;
    if (Math.abs(rect.top - 18) < 4 || (distanceToEnd < 4 && rect.top < innerHeight - 80 && rect.bottom > 18)) {
      markSection(location.hash);
      return;
    }
  }
  if (visible.length) markSection("#" + visible.at(-1).id);
}, { passive: true });
markSection(location.hash || "#reviews");
applyMode();
refreshTemplateChoices();
showTemplate();
updateSoundLabel();
render();
