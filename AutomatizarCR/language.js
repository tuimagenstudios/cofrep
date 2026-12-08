"use strict";

// Keys identify interface copy independently of either language.
const messages = {
  "sound.hintRemote": ["Нажмите, чтобы включить звук новых отзывов, пока приложение открыто. Когда оно закрыто, предупреждения приходят в Telegram.", "Tocá para activar el sonido de reseñas nuevas mientras la app está abierta. Con la app cerrada, los avisos llegan por Telegram."],
  "mode.remote": ["Сервер подключён", "Conectado al servidor"],
  "mode.remoteHint": ["Новые отзывы проверяются каждые 10 минут.", "Las reseñas nuevas se revisan cada 10 minutos."],
  "mode.remoteNoChannels": ["Площадки ещё не подключены.", "Todavía no hay plataformas conectadas."],
  "inbox.empty": ["Пока нет отзывов. Они появятся после подключения площадки.", "Todavía no hay reseñas. Aparecen al conectar una plataforma."],
  "reviews.newArrived": ["Новый отзыв", "Reseña nueva"],
  "review.purged": ["Текст удалён через 30 дней по правилам Google.", "Texto borrado a los 30 días por las reglas de Google."],
  "reply.saveDraft": ["Сохранить черновик", "Guardar borrador"],
  "reply.draftSaved": ["Черновик сохранён.", "Borrador guardado."],
  "reply.publishReady": ["Ответ будет опубликован на площадке от имени заведения.", "La respuesta se publica en la plataforma a nombre del local."],
  "reply.panelOnly": ["У этой площадки нет подключения для публикации. Скопируйте ответ и опубликуйте его в кабинете площадки.", "Esta plataforma no permite publicar desde la app. Copiá la respuesta y publicala en su panel."],
  "reply.openPanel": ["Открыть кабинет площадки", "Abrir el panel de la plataforma"],
  "status.none": ["Без ответа", "Sin respuesta"],
  "status.sending": ["Отправляется…", "Enviando…"],
  "status.published": ["✓ Опубликован", "✓ Publicada"],
  "status.moderation": ["На модерации", "En moderación"],
  "status.failed": ["Ошибка · повторите", "Falló · reintentar"],
  "status.external": ["Ответ уже есть на площадке", "Ya tiene respuesta en la plataforma"],
  "channels.yandexEda": ["Яндекс Еда", "Yandex Eda"],
  "channels.demo": ["Демо", "Demo"],
  "channels.connected": ["Подключено · публикация", "Conectada · publica"],
  "channels.readOnly": ["Подключено · только чтение", "Conectada · solo lectura"],
  "channels.panelOnly": ["Ответ через кабинет площадки", "Se responde desde su panel"],
  "login.title": ["Вход · Coffee Republic", "Entrar · Coffee Republic"],
  "login.email": ["Электронная почта", "Correo electrónico"],
  "login.emailHelp": ["Мы отправим код на этот адрес.", "Te enviamos un código a ese correo."],
  "login.sendCode": ["Получить код", "Recibir código"],
  "login.codeSent": ["Код отправлен на", "Enviamos el código a"],
  "login.code": ["Код из письма", "Código del correo"],
  "login.enter": ["Войти", "Entrar"],
  "login.back": ["Назад", "Atrás"],
  "login.logout": ["Выйти", "Salir"],
  "login.badCode": ["Неверный код. Проверьте письмо.", "Código incorrecto. Revisá el correo."],
  "login.expired": ["Код устарел. Запросите новый.", "El código venció. Pedí uno nuevo."],
  "login.tooMany": ["Слишком много попыток. Запросите новый код.", "Demasiados intentos. Pedí un código nuevo."],
  "login.mailSoon": ["Отправка кодов ещё настраивается.", "El envío de códigos todavía se está configurando."],
  "nav.team": ["Команда", "Equipo"],
  "team.title": ["Команда", "Equipo"],
  "team.help": ["Добавьте человека по рабочему адресу. Он войдёт, получив код на этот адрес.", "Agregá a una persona por su correo. Entra recibiendo un código en ese correo."],
  "team.name": ["Имя", "Nombre"],
  "team.email": ["Электронная почта", "Correo electrónico"],
  "team.role": ["Роль", "Rol"],
  "team.roleOwner": ["Полный доступ", "Acceso total"],
  "team.roleManager": ["Отвечает и публикует", "Responde y publica"],
  "team.roleStaff": ["Только просмотр", "Solo ver"],
  "team.add": ["Добавить", "Agregar"],
  "team.added": ["Готово. Этот человек может войти со своей почты.", "Listo. Esa persona ya puede entrar con su correo."],
  "team.remove": ["Убрать", "Quitar"],
  "team.removed": ["Доступ закрыт.", "Acceso quitado."],
  "team.confirmRemove": ["Закрыть доступ этому человеку?", "¿Quitar el acceso a esta persona?"],
  "team.emailTaken": ["Этот адрес уже добавлен.", "Ese correo ya está agregado."],
  "remote.error": ["Нет связи с сервером. Попробуйте ещё раз.", "No hay conexión con el servidor. Probá de nuevo."],
  "update.available": ["Доступна новая версия", "Hay una versión nueva"],
  "update.apply": ["Обновить", "Actualizar"],
  "app.title": ["Отзывы · Coffee Republic", "Reseñas · Coffee Republic"],
  "app.area": ["Управление репутацией", "Gestión de reputación"],
  "nav.label": ["Разделы", "Secciones"],
  "nav.reviews": ["Отзывы", "Reseñas"],
  "nav.summary": ["Сводка", "Resumen"],
  "nav.channels": ["Каналы", "Canales"],
  "app.team": ["Панель команды", "Panel del equipo"],
  "app.eyebrow": ["ПАНЕЛЬ РЕПУТАЦИИ", "PANEL DE REPUTACIÓN"],
  "reviews.title": ["Отзывы гостей", "Reseñas de clientes"],
  "connection.status": ["Статус подключения", "Estado de conexión"],
  "mode.demo": ["Деморежим", "Modo demostración"],
  "mode.disconnected": ["Режим без подключения", "Modo sin conexión a plataformas"],
  "mode.connectHint": ["Подключите площадку, чтобы получать настоящие отзывы.", "Conectá una plataforma para recibir reseñas reales."],
  "mode.openDemo": ["Открыть деморежим", "Abrir demostración"],
  "mode.closeDemo": ["Выйти из деморежима", "Salir de la demostración"],
  "sound.savedPreference": ["Настройка звука сохранена. После перезагрузки браузер снова требует нажатие.", "La preferencia de sonido quedó guardada. Después de recargar, el navegador pide otro toque para activar el audio."],
  "sound.hint": ["Чтобы браузер разрешил звук, нажмите кнопку. В деморежиме звук работает в открытой вкладке.", "Tocá el botón para que el navegador permita el sonido. En la demostración, el sonido funciona con la pestaña abierta."],
  "mode.demoHint": ["Пример отзывов. Каналы публикации не подключены.", "Reseñas de ejemplo. Los canales de publicación aún no están conectados."],
  "reviews.addSample": ["Добавить тестовый отзыв", "Agregar reseña de prueba"],
  "metrics.title": ["Сводка отзывов", "Resumen de reseñas"],
  "metrics.average": ["Средняя оценка", "Calificación promedio"],
  "reviews.unanswered": ["Без ответа", "Sin respuesta"],
  "reviews.new": ["Новые", "Nuevas"],
  "reviews.drafts": ["Черновики", "Borradores"],
  "inbox.label": ["Входящие отзывы", "Bandeja de reseñas"],
  "inbox.title": ["Входящие", "Bandeja de entrada"],
  "inbox.searchLabel": ["Поиск отзывов", "Buscar reseñas"],
  "inbox.searchPlaceholder": ["Поиск по отзывам", "Buscar en las reseñas"],
  "filters.status": ["Статус", "Estado"],
  "filters.allStatuses": ["Все статусы", "Todos los estados"],
  "filters.localReplies": ["Локальные ответы", "Respuestas locales"],
  "filters.channel": ["Площадка", "Plataforma"],
  "channels.title": ["Площадки", "Plataformas"],
  "filters.allChannels": ["Все площадки", "Todas las plataformas"],
  "channels.yandex": ["Яндекс Карты", "Yandex Maps"],
  "channels.2gis": ["2ГИС", "2GIS"],
  "reply.panel": ["Ответ на отзыв", "Respuesta a la reseña"],
  "channels.disconnected": ["Не подключено", "Sin conexión"],
  "sound.enable": ["♧ Включить звук", "♧ Activar sonido"],
  "sound.enabled": ["♪ Звук включён", "♪ Sonido activado"],
  "review.new": ["Новый", "Nueva"],
  "review.priority": ["Приоритет", "Prioritaria"],
  "reply.local": ["Локальный ответ", "Respuesta local"],
  "inbox.noMatches": ["Отзывы не найдены.", "No se encontraron reseñas."],
  "reply.chooseReview": ["Выберите отзыв, чтобы подготовить ответ.", "Elegí una reseña para preparar una respuesta."],
  "review.demo": ["Пример", "Ejemplo"],
  "reply.label": ["Ответ гостю", "Respuesta al cliente"],
  "reply.placeholder": ["Напишите ответ на отзыв…", "Escribí una respuesta…"],
  "reply.save": ["Сохранить ответ локально", "Guardar respuesta en este dispositivo"],
  "templates.insert": ["Вставить шаблон", "Insertar plantilla"],
  "templates.title": ["Шаблоны", "Plantillas"],
  "templates.choose": ["Выбрать шаблон", "Elegir plantilla"],
  "templates.name": ["Название шаблона", "Nombre de la plantilla"],
  "templates.text": ["Текст шаблона", "Texto de la plantilla"],
  "templates.new": ["Новый шаблон", "Nueva plantilla"],
  "templates.positive": ["Положительный отзыв", "Reseña positiva"],
  "templates.concern": ["Замечание гостя", "Comentario crítico"],
  "templates.save": ["Сохранить шаблон", "Guardar plantilla"],
  "templates.saved": ["Шаблон сохранён на этом устройстве.", "Plantilla guardada en este dispositivo."],
  "templates.storageUnavailable": ["Шаблон останется только в этой вкладке.", "La plantilla quedará únicamente en esta pestaña."],
  "reply.publish": ["Опубликовать на площадке", "Publicar en la plataforma"],
  "reply.publishHint": ["Публикация будет доступна после подключения площадки.", "La publicación estará disponible al conectar la plataforma."],
  "reply.savedBadge": ["✓ Ответ сохранён на этом устройстве", "✓ Respuesta guardada en este dispositivo"],
  "reply.saved": ["Ответ сохранён на этом устройстве.", "Respuesta guardada en este dispositivo."],
  "reply.storageUnavailable": ["Ответ остался в этой вкладке. Хранилище браузера недоступно.", "La respuesta quedó en esta pestaña. El almacenamiento del navegador no está disponible."],
  "sound.unavailable": ["Звук недоступен в этом браузере.", "El sonido no está disponible en este navegador."],
  "reviews.sampleAdded": ["Новый тестовый отзыв", "Nueva reseña de prueba"],
  "templates.remove": ["Удалить шаблон", "Borrar plantilla"],
  "templates.restore": ["Восстановить шаблоны", "Restaurar plantillas"],
  "templates.confirmRemove": ["Удалить выбранный шаблон?", "¿Borrar la plantilla seleccionada?"],
  "templates.removed": ["Шаблон удалён.", "Plantilla borrada."],
  "templates.restored": ["Стандартные шаблоны восстановлены.", "Plantillas de fábrica restauradas."],
  "language.toRussian": ["Переключить на русский", "Cambiar a ruso"],
  "language.toSpanish": ["Переключить на испанский", "Cambiar a español"],
  "inbox.noConnection": ["Отзывов пока нет. Подключите площадку, чтобы получать отзывы.", "Todavía no hay reseñas. Conectá una plataforma para recibirlas."],
  "install.open": ["Установка", "Instalación"],
  "install.title": ["Установить Coffee Republic", "Instalar Coffee Republic"],
  "install.device": ["Устройство", "Dispositivo"],
  "install.now": ["Установить приложение", "Instalar la app"],
  "install.desktop": ["Откройте меню Chrome или Edge и выберите установку этой страницы как приложения. Значок установки также может появиться в адресной строке.", "En Chrome o Edge, abrí el menú y elegí instalar esta página como aplicación. También puede aparecer el icono de instalación en la barra de direcciones."],
  "install.mac": ["В Safari (macOS 14 или новее) выберите «Файл» → «Добавить в Dock». В Chrome используйте значок установки или меню браузера.", "En Safari (macOS 14 o posterior), elegí Archivo → Añadir al Dock. En Chrome, usá el icono de instalación o el menú del navegador."],
  "install.android": ["Откройте страницу в Chrome. В меню ⋮ выберите «Добавить на главный экран» → «Установить».", "Abrí la página en Chrome. En el menú ⋮ elegí Agregar a la pantalla de inicio → Instalar."],
  "install.ios": ["В Safari нажмите «Поделиться» → «На экран Домой». Если есть переключатель «Открывать как веб-приложение», включите его и нажмите «Добавить».", "En Safari, tocá Compartir → Añadir a pantalla de inicio. Si aparece «Abrir como app web», activalo y tocá Añadir."],
  "install.secure": ["Для установки откройте приложение по HTTPS или через localhost на этом компьютере. Из открытого HTML-файла установка недоступна.", "Para instalar, abrí la app por HTTPS o por localhost en esta computadora. La instalación no está disponible desde un archivo HTML abierto directamente."],
  "install.installed": ["Приложение открыто в отдельном окне.", "La app está abierta en su propia ventana."],
  "install.close": ["Закрыть инструкции", "Cerrar instrucciones"],
};

const languageKey = "coffee-republic-review-language";
let reviewLanguage = "ru";
try {
  if (localStorage.getItem(languageKey) === "es") reviewLanguage = "es";
} catch {
  // The selector still works for the open page.
}

function t(key) {
  const entry = messages[key];
  if (!entry) {
    console.error("Missing translation:", key);
    return key;
  }
  return entry[reviewLanguage === "es" ? 1 : 0];
}

function applyLanguage() {
  document.documentElement.lang = reviewLanguage;
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const [attribute, data] of [["aria-label", "label"], ["placeholder", "placeholder"]]) {
    for (const node of document.querySelectorAll("[data-i18n-" + data + "]")) {
      node.setAttribute(attribute, t(node.getAttribute("data-i18n-" + data)));
    }
  }
  const button = document.getElementById("language");
  button.textContent = reviewLanguage === "es" ? "Русский" : "Español";
  button.lang = reviewLanguage === "es" ? "ru" : "es";
  button.setAttribute("aria-label", t(reviewLanguage === "es" ? "language.toRussian" : "language.toSpanish"));
}

document.getElementById("language").addEventListener("click", () => {
  reviewLanguage = reviewLanguage === "es" ? "ru" : "es";
  try { localStorage.setItem(languageKey, reviewLanguage); } catch { /* Session only. */ }
  applyLanguage();
  document.dispatchEvent(new Event("review-language-change"));
});
applyLanguage();
