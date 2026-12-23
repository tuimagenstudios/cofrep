/* Private Coffee Republic client. All business data comes from the protected API. */
(() => {
'use strict';
const URL='https://kqhbfyhixrnfvsvgekme.supabase.co';
const KEY='sb_publishable_L0FuNHn2SiCXNQ2OCENXEw_jFW-pZ4E';
const API=URL+'/functions/v1/coffee-api';
const root=document.querySelector('#app'),dialog=document.querySelector('#detail');
if(!window.supabase){root.textContent='Не удалось загрузить приложение. Проверьте соединение и обновите страницу.';return;}
// ===== Copia de CR/shared/net.js: si se cambia allá, copiar acá =====
// Pedidos a Supabase con límite de espera y dos caminos.
//  - Directo: el normal.
//  - Google: un script puente (integraciones/puente-apps-script.gs) para las redes que cortan a Supabase cerca de los 20 KB.
// Al abrir se manda un pedido de prueba de unos 150 KB: si pasa completo se usa el directo; si no, el puente. Así la app abre sin VPN.
//  - Lecturas: se cortan y se reintentan solas, por el camino que corresponda en ese momento.
//  - Escrituras: se cortan, pero no se repiten acá (podrían haberse guardado).
//  - La respuesta se baja completa dentro del límite: también cubre las que se cortan por la mitad.
const READ_RPC = /\/rpc\/(tg_can_view|tg_guest_get_visit|tg_admin_cleanup_candidates|coffee_leaderboard|coffee_storage_usage)$/;

function createNet(rawFetch, { read = [15000, 25000], write = 45000, storage = 120000, pause = 800, relay = '', target = '', key = '', store = null, probe = 6000, patience = 1500, fresh = 300000, gather = 15 } = {}) {
  let mode = null, probing = null, checked = 0, lot = [];
  const canRelay = !!relay && !!target;

  async function limited(ms, outer, work) {
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    if (outer?.aborted) stop(); else outer?.addEventListener('abort', stop);
    let late = false;
    const timer = ms ? setTimeout(() => { late = true; stop(); }, ms) : 0;
    try { return await work(ctl.signal); } catch (err) {
      if (late) throw new TypeError('Failed to fetch (timeout)');
      throw err;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', stop);
    }
  }

  const make = (body, r) => new Response(body && (body.byteLength || body.length) ? body : null, r);

  const direct = (input, init, ms) => limited(ms, init.signal, async (signal) => {
    const r = await rawFetch(input, ms ? { ...init, signal } : init);
    return make(await r.arrayBuffer(), { status: r.status, statusText: r.statusText, headers: r.headers });
  });

  // ¿Esta red deja pasar algo grande? PostgREST devuelve en el error el nombre que se le mandó: ida 48 KB, vuelta 96 KB. No toca datos.
  // Tiene que ser bastante más que los ~20 KB del corte: con 16 KB a veces pasaba y la app se trababa después.
  function check() {
    if (!canRelay) return Promise.resolve('direct');
    probing ??= limited(probe, null, async (signal) => {
      const r = await rawFetch(`${target}/rest/v1/rpc/tg_net_probe`, { method: 'POST', signal, headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ ['p' + 'x'.repeat(48000)]: 1 }) });
      await r.arrayBuffer();
      return 'direct';
    }).catch(() => 'relay').then((m) => {
      mode = m; probing = null; checked = Date.now();
      try { store?.setItem('net-mode', m); } catch { /* sin almacenamiento: se prueba cada vez */ }
      return m;
    });
    return probing;
  }
  // Camino para un pedido. Se arranca con lo último que funcionó y se comprueba de fondo; la red puede cambiar (VPN, wifi).
  async function choose(isRead, isFile) {
    if (!canRelay) return 'direct';
    if (!mode) { try { const m = store?.getItem('net-mode'); if (m === 'direct' || m === 'relay') mode = m; } catch { /* se prueba igual */ } }
    const age = Date.now() - checked;
    if (age > fresh || (isFile && !isRead && age > 60000)) check();
    if (mode === 'relay') return mode;
    // Lo que guarda datos no se puede repetir: espera a saber si la red sirve.
    if (!isRead) return probing ?? mode;
    if (mode) return mode;
    // Primera vez: si la prueba no contestó enseguida, leer por Google es más lento pero seguro.
    return Promise.race([probing, new Promise((ok) => setTimeout(() => ok('relay'), patience))]);
  }
  // Una lectura directa se abandona apenas se sabe que esta red corta.
  function directRead(input, init, ms) {
    if (!probing) return direct(input, init, ms);
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    init.signal?.addEventListener('abort', stop);
    const moved = probing.then((m) => (m === 'relay' ? (stop(), viaRelay(input, init, ms)) : new Promise(() => {})));
    const straight = direct(input, { ...init, signal: ctl.signal }, ms);
    return Promise.race([moved, straight.catch((err) => { if (ctl.signal.aborted && !init.signal?.aborted) return moved; throw err; })]);
  }

  async function pack(input, init) {
    const q = new Request(input, init);
    const u = new window.URL(q.url);
    const h = {};
    q.headers.forEach((v, k) => { h[k] = v; });
    let m = q.method;
    if (m === 'HEAD') { m = 'GET'; h.range = '0-0'; } // Apps Script no tiene HEAD: se pide una sola fila
    const out = { m, p: u.pathname + u.search, h };
    if (m !== 'GET') {
      const bytes = new Uint8Array(await q.arrayBuffer());
      if (bytes.length) {
        if (/json|text|urlencoded/.test(h['content-type'] || '')) out.b = new TextDecoder().decode(bytes);
        else { out.x = 1; out.b = toB64(bytes); }
      }
    }
    return out;
  }

  // Los pedidos que salen juntos viajan en un solo envío: cada ida y vuelta por Google tarda más de un segundo.
  function send(q) {
    return new Promise((ok, no) => {
      lot.push({ q, ok, no });
      if (lot.length === 1) setTimeout(flush, gather);
    });
  }
  async function flush() {
    const all = lot; lot = [];
    for (let i = 0; i < all.length; i += 12) {
      const part = all.slice(i, i + 12);
      (async () => {
        try {
          // text/plain a propósito: así el navegador no pregunta antes (Apps Script no contesta OPTIONS).
          const r = await rawFetch(relay, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ r: part.map((x) => x.q) }), credentials: 'omit' });
          const d = await r.json().catch(() => ({}));
          if (!Array.isArray(d.r) || d.r.length !== part.length) throw new TypeError(`Failed to fetch (relay ${d.error || r.status})`);
          part.forEach((x, n) => x.ok(d.r[n]));
        } catch (err) { part.forEach((x) => x.no(err)); }
      })();
    }
  }
  const aborted = (signal) => new Promise((_, no) => {
    const stop = () => no(new DOMException('aborted', 'AbortError'));
    if (signal.aborted) stop(); else signal.addEventListener('abort', stop);
  });
  const viaRelay = (input, init, ms) => limited(ms, init.signal, async (signal) => {
    const q = await pack(input, init);
    const a = await Promise.race([send(q), aborted(signal)]);
    return make(a.x ? fromB64(a.b) : a.b, { status: a.s, headers: a.h });
  });

  async function net(input, init = {}) {
    const url = String(input?.url ?? input);
    const method = (init.method || input?.method || 'GET').toUpperCase();
    const isFile = url.includes('/storage/v1/');
    const isRead = method === 'GET' || method === 'HEAD' || READ_RPC.test(url.split('?')[0]);
    const go = async (ms) => {
      const way = await choose(isRead, isFile);
      return way === 'relay' ? viaRelay(input, init, ms) : isRead ? directRead(input, init, ms) : direct(input, init, ms);
    };
    if (!isRead) {
      try { return await go(isFile ? storage : write); } catch (err) { checked = 0; throw err; } // que el próximo pedido vuelva a probar la red
    }
    const waits = isFile ? [storage] : read;
    for (let i = 0; ; i++) {
      try { return await go(waits[i]); } catch (err) {
        if (init.signal?.aborted || i === waits.length - 1) throw err;
        await Promise.all([new Promise((r) => setTimeout(r, pause)), check()]); // la red pudo cambiar (VPN, wifi)
      }
    }
  }
  globalThis.addEventListener?.('online', () => { checked = 0; });
  net.isRelay = () => mode === 'relay';
  net.check = check;
  return net;
}

function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
function fromB64(b) {
  const s = atob(b || ''), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
let store=null;try{store=window.localStorage;}catch{}
const net=createNet((...a)=>window.fetch(...a),{storage:0,store,target:URL,key:KEY,relay:'https://script.google.com/macros/s/AKfycbygnTsV8C8B_3WJaL6d0_Se2vRb3WpqRCU3oO_8IcHiC0UwOo0QxuiOMX-mANohnZ3-Ag/exec'}); // archivos de hasta 20 MB: sin límite de espera
const sb=window.supabase.createClient(URL,KEY,{global:{fetch:net},auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'coffee-private-session-v1'}});
const words={
 ru:{home:'Главная',people:'Команда',materials:'Материалы',gallery:'Галерея',courses:'Обучение',recipes:'Рецепты',tasks:'Задачи',messages:'Сообщения',reports:'Результаты',profile:'Мой профиль',settings:'Настройки',back:'Назад',start:'На главную',logout:'Выйти',light:'Светлая тема',dark:'Тёмная тема',team:'ПРОСТРАНСТВО КОМАНДЫ',add:'Добавить',save:'Сохранить',cancel:'Отмена',name:'Имя и фамилия',email:'Электронная почта',area:'Отдел',permissions:'Разрешения',active:'Доступ включён',inactive:'Доступ выключен',pending:'Ожидает первого входа',photo:'Фото профиля',upload:'Загрузить материал',title:'Название',body:'Описание / содержание',file:'Файл',publish:'Опубликовать для команды',open:'Открыть',download:'Скачать',trash:'В корзину',restore:'Восстановить',empty:'Пока здесь ничего нет.',done:'Прочитано',markRead:'Отметить прочитанным',newPerson:'Создать профиль',all:'Вся кофейня',bar:'Бар',kitchen:'Кухня',own:'Только своё пространство',owner:'Владелец',director:'Директор',administrator:'Администратор',head:'Руководитель отдела',employee:'Сотрудник',role:'Профиль доступа',privateAccess:'ЛИЧНЫЙ ДОСТУП',loginTitle:'Команда начинается здесь.',loginText:'Введите свою почту и нажмите «Получить код». Код придёт на почту — введите его один раз, и приложение запомнит вас на этом устройстве.',enter:'Получить код',code:'Код из письма',verify:'Войти',codeSent:'Если для этой почты открыт доступ, код отправлен. Проверьте входящие и спам.',setup:'Настраиваем отправку кодов. Доступ пока не готов — попробуйте позже.',requestOnly:'Письмо отправляется только по вашему запросу. Повторный вход не нужен, пока сеанс действителен.',loading:'Загружаем ваше пространство…',error:'Не удалось выполнить действие. Проверьте подключение и права доступа.',saved:'Сохранено.',selectPerson:'Выберите сотрудника',message:'Сообщение',send:'Отправить',ack:'Подтвердить получение',ackDone:'Получение подтверждено',askAck:'Запросить подтверждение',newTask:'Добавить задачу',taskTitle:'Задача',access:'Доступ',connected:'Данные синхронизированы',nothingPending:'Новых назначений пока нет. Материалы команды доступны в разделах.',whatsapp:'WhatsApp директора',contact:'Связаться с директором',roleSaved:'Права сохранены.',accountCreated:'Профиль подготовлен. Новый сотрудник входит по общему адресу приложения. Письмо-приглашение не отправлено.',uploadHelp:'Word, PDF, текст, изображения или видео · до 20 МБ. Оригинал сохраняется; содержание можно описать ниже.',draft:'Не опубликовано',changeAccess:'Настроить доступ',full:'Полный доступ',ackNote:'Подтверждение означает получение сообщения.',photoHelp:'JPG, PNG или WebP · до 5 МБ.',noCourse:'Курсов пока нет. Руководство добавит материалы для обучения.',accountName:'Ваше пространство',password:'Пароль',signIn:'Войти',passwordText:'Войдите с почтой и паролем, которые дало руководство. Вход нужен один раз на каждом устройстве.',forgot:'Забыли пароль? Попросите руководство назначить новый.',useCode:'Войти по коду из письма',usePassword:'У меня есть пароль',wrongPassword:'Неверная почта или пароль.',setPassword:'Назначить пароль',newPassword:'Новый пароль (минимум 8 символов)',myPassword:'Мой пароль',passwordSaved:'Пароль сохранён.',messageKinds:['Общее сообщение','Указание','Поздравление','Обратная связь','Важное уведомление','Официальное сообщение','Оценка'],permissionNames:['Обучение','Рецепты и инструкции','Галерея','Собственные задачи и сообщения','Управление материалами','Задачи команды','Оценка навыков','Результаты команды','Личная переписка','Управление доступом','Настройки']},
 es:{home:'Inicio',people:'Equipo',materials:'Contenidos',gallery:'Galería',courses:'Formación',recipes:'Recetas',tasks:'Tareas',messages:'Mensajes',reports:'Resultados',profile:'Mi ficha',settings:'Configuración',back:'Atrás',start:'Inicio',logout:'Cerrar sesión',light:'Tema claro',dark:'Tema oscuro',team:'ESPACIO DEL EQUIPO',add:'Agregar',save:'Guardar',cancel:'Cancelar',name:'Nombre y apellido',email:'Correo electrónico',area:'Área',permissions:'Permisos',active:'Acceso activo',inactive:'Acceso desactivado',pending:'Pendiente del primer acceso',photo:'Foto de perfil',upload:'Subir material',title:'Título',body:'Descripción / contenido',file:'Archivo',publish:'Publicar para el equipo',open:'Abrir',download:'Descargar',trash:'Mover a papelera',restore:'Restaurar',empty:'Todavía no hay contenido.',done:'Leído',markRead:'Marcar como leído',newPerson:'Crear ficha',all:'Toda la cafetería',bar:'Bar',kitchen:'Cocina',own:'Solo su espacio',owner:'Propietario',director:'Directora',administrator:'Administrador',head:'Jefe de área',employee:'Empleado',role:'Perfil de acceso',privateAccess:'ACCESO PERSONAL',loginTitle:'El equipo empieza aquí.',loginText:'Escribí tu correo y tocá «Recibir código». Te llega por mail: lo ponés una sola vez y la app te recuerda en este dispositivo.',enter:'Recibir código',code:'Código del correo',verify:'Entrar',codeSent:'Si ese correo tiene acceso, se envió el código. Revisá también el correo no deseado.',setup:'Estamos configurando el envío de códigos. El acceso todavía no está listo.',requestOnly:'Solo se envía un correo cuando lo solicitás. No tenés que entrar de nuevo mientras la sesión siga vigente.',loading:'Cargando tu espacio…',error:'No pudimos completar la acción. Revisá la conexión y tus permisos.',saved:'Guardado.',selectPerson:'Elegí un empleado',message:'Mensaje',send:'Enviar',ack:'Confirmar recepción',ackDone:'Recepción confirmada',askAck:'Solicitar confirmación',newTask:'Agregar tarea',taskTitle:'Tarea',access:'Acceso',connected:'Datos sincronizados',nothingPending:'Todavía no hay asignaciones. Podés consultar los materiales del equipo.',whatsapp:'WhatsApp de la directora',contact:'Contactar a la directora',roleSaved:'Permisos guardados.',accountCreated:'Ficha preparada. La persona puede entrar desde el enlace de la app. No se envió una invitación.',uploadHelp:'Word, PDF, texto, imágenes o video · hasta 20 MB. Se conserva el original; podés describirlo debajo.',draft:'Sin publicar',changeAccess:'Configurar acceso',full:'Acceso completo',ackNote:'La confirmación registra la recepción del mensaje.',photoHelp:'JPG, PNG o WebP · hasta 5 MB.',noCourse:'Todavía no hay cursos. Dirección agregará los materiales.',accountName:'Tu espacio',password:'Contraseña',signIn:'Entrar',passwordText:'Entrá con el correo y la contraseña que te dio Dirección. Se pide una sola vez en cada dispositivo.',forgot:'¿Olvidaste la contraseña? Pedile a Dirección que te ponga una nueva.',useCode:'Entrar con código por correo',usePassword:'Tengo contraseña',wrongPassword:'Correo o contraseña incorrectos.',setPassword:'Poner contraseña',newPassword:'Contraseña nueva (mínimo 8 caracteres)',myPassword:'Mi contraseña',passwordSaved:'Contraseña guardada.',messageKinds:['Mensaje general','Indicación','Felicitación','Devolución','Aviso importante','Comunicación formal','Evaluación'],permissionNames:['Formación','Recetas y manuales','Galería','Tareas y mensajes propios','Gestionar contenido','Tareas del equipo','Evaluaciones','Resultados del equipo','Conversaciones privadas','Administrar accesos','Configuración']}
};
words.ru.news='Новости';words.es.news='Novedades';
const caps=['learn','recipes','gallery','ownWork','content','teamTasks','reviews','reports','privateThreads','accounts','settings'];
const defaults={employee:{area:'own',permissions:caps.slice(0,4)},head:{area:'bar',permissions:caps.slice(0,8)},administrator:{area:'all',permissions:caps.slice(0,8)},director:{area:'all',permissions:caps}};
const materialNames={ru:{rules:'Правила',courses:'Обучение',recipes:'Рецепты',procedures:'Инструкции',gallery:'Галерея',videos:'Видео'},es:{rules:'Reglas',courses:'Cursos',recipes:'Recetas',procedures:'Procedimientos',gallery:'Galería',videos:'Videos'}};
let session=null,data=null,lang='ru',theme=localStorage.getItem('coffee-theme-2')||'light',email='',codeRequested=false,loginReady=false,useCode=true,notice='',loading=false,thread='',trail=['home'];
// Íconos propios en SVG (trazo dorado, centrados): uno distinto por sección.
const ICON_PATHS={
 home:'<path d="M4 11 12 4l8 7"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>',
 courses:'<path d="M3 9l9-4 9 4-9 4z"/><path d="M7 11v4c0 1.5 2.5 3 5 3s5-1.5 5-3v-4"/><path d="M21 9v5"/>',
 recipes:'<path d="M5 9h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c-.8 1 .8 1.8 0 3M11 3.5c-.8 1 .8 1.8 0 3"/><path d="M4 21h14"/>',
 gallery:'<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 4"/>',
 tasks:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/>',
 messages:'<path d="M4 6h16v11H9l-5 3.5z"/><path d="M8 10h8M8 13.5h5"/>',
 people:'<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.5-3.2 2.8-5 5.5-5s5 1.8 5.5 5"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M15.5 14.2c2.6-.3 4.6 1.2 5 4.3"/>',
 materials:'<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
 news:'<path d="M5 5h11v14H6a1 1 0 0 1-1-1z"/><path d="M16 9h3v9a1 1 0 0 1-2 0V9"/><path d="M8 9h5M8 12h5M8 15h3"/>',
 reports:'<path d="M4 20h16"/><rect x="6" y="11" width="3" height="7" rx="1"/><rect x="11" y="7" width="3" height="11" rx="1"/><rect x="16" y="13" width="3" height="5" rx="1"/>'
};
const icon=k=>`<svg class="lv-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[k]||ICON_PATHS.materials}</svg>`;
let booting=true,loginOffline=false,loginSeen=false;
const media=new Map();let lastSignature='';
const t=k=>words[lang][k]||k;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lead=()=>['owner','director'].includes(data?.me.role);
const can=key=>lead()||data?.me.permissions.includes(key);
const page=()=>location.hash.slice(1)||'home';
const person=id=>data?.people.find(p=>p.user_id===id);
const label=id=>person(id)?.display_name||(lang==='ru'?'Руководство':'Dirección');
const field=(name,label,type='text',value='')=>`<label class="field">${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" required></label>`;
const select=(name,values,value)=>`<select name="${name}">${values.map(([key,label])=>`<option value="${key}" ${key===value?'selected':''}>${esc(label)}</option>`).join('')}</select>`;
function show(html){dialog.innerHTML=`<button class="close" aria-label="${t('cancel')}">×</button>${html}`;dialog.querySelector('.close').onclick=()=>dialog.close();if(!dialog.open)dialog.showModal();}
function feedback(message){notice=message;const target=document.querySelector('#private-status');if(target)target.textContent=message;}
async function api(path,body,retried){
 // Siempre pedir la sesión vigente: getSession renueva el permiso si venció mientras la app estaba en segundo plano.
 if(session){const fresh=(await sb.auth.getSession()).data.session;if(fresh)session=fresh;}
 const headers={'apikey':KEY};if(session?.access_token)headers.Authorization='Bearer '+session.access_token;
 if(body)headers['Content-Type']='application/json';
 let response;
 try{response=await net(API+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});}
 catch{throw new Error(t('error'));} // sin conexión: no cerrar la sesión
 const value=await response.json().catch(()=>({}));
 if(response.status===401&&session&&!retried){const renewed=await sb.auth.refreshSession();if(renewed.data?.session){session=renewed.data.session;return api(path,body,true);}if(!renewed.error?.status)throw new Error(t('error'));}
 // Solo se cierra la sesión si el servidor confirma la baja de la cuenta o el permiso no se pudo renovar.
 if(session&&(response.status===403||response.status===401)){await sb.auth.signOut({scope:'local'});clear();throw new Error(t('error'));}
 if(!response.ok)throw new Error(value.error||t('error'));return value;
}
function clear(){data=null;session=null;lang='ru';for(const url of media.values())window.URL.revokeObjectURL(url);media.clear();if(dialog.open)dialog.close();render();}
let loadFailed=false,lastLoad=0;
async function load(silent=false){
 if(!session||loading)return;loading=true;lastLoad=Date.now();
 if(!data&&loadFailed){loadFailed=false;notice='';render();}
 try{const result=await api('/bootstrap');
  // Lecciones y avance se leen directo de la base (las reglas de acceso las aplica Supabase). Todo a la vez: menos espera.
  const manager=['owner','director'].includes(result.me.role);
  const [lessons,lessonProgress,paths,board,news,seen,onbSteps,onbDone,storage]=await Promise.all([
   sb.from('coffee_lessons').select('*').order('position'),sb.from('coffee_lesson_progress').select('*'),sb.from('coffee_paths').select('*').order('created_at'),
   sb.rpc('coffee_leaderboard'),sb.from('coffee_news').select('*').order('created_at',{ascending:false}).limit(100),sb.from('coffee_news_seen').select('*'),
   sb.from('coffee_onboarding_steps').select('*').order('day').order('position'),sb.from('coffee_onboarding_done').select('*'),
   manager?sb.rpc('coffee_storage_usage'):null]);
  // Si una parte no llegó, se conserva lo que ya estaba en pantalla en vez de mostrarlo vacío.
  const keep=(r,key)=>r.error?data?.[key]||[]:r.data;
  result.lessons=keep(lessons,'lessons');result.lessonProgress=keep(lessonProgress,'lessonProgress');result.paths=keep(paths,'paths');result.board=keep(board,'board');
  result.news=keep(news,'news');result.newsSeen=keep(seen,'newsSeen');result.onbSteps=keep(onbSteps,'onbSteps');result.onbDone=keep(onbDone,'onbDone');
  if(manager)result.storage=storage.error?null:storage.data;
  // Si nada cambió desde la última carga, no redibujar (evita parpadeos y animaciones repetidas).
  const signature=JSON.stringify(result);if(silent&&signature===lastSignature){return;}lastSignature=signature;
  data=result;lang='ru';if(!silent||!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))render();}
 catch(error){loadFailed=!data;feedback(error.message);if(!data)render();}finally{loading=false;}
}
function heading(title,sub=''){return `<div class="intro"><p class="eyebrow">КОФЕ РЕПАБЛИК</p><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>`;}
function avatar(member,large=false){return `<span class="avatar ${large?'large':''}" ${member.photo_path?`data-avatar="${esc(member.photo_path)}"`:''}>${esc(member.display_name[0])}</span>`;}
function peopleCards(){return data.people.map(p=>`<article class="card person-card">${avatar(p)}<h3>${esc(p.display_name)}</h3><p>${t(p.role)} · ${t(p.area)}</p><span class="access-badge ${p.active?'enabled':''}">${t(p.active?'active':'inactive')}</span>${onbBadge(p)}${lead()?`<button class="access-toggle ${p.active?'enabled':''}" role="switch" aria-checked="${p.active}" data-active="${p.user_id}"><span class="switch-track"><span></span></span>${t(p.active?'active':'inactive')}</button><div class="person-actions"><button data-permissions="${p.user_id}">${t('changeAccess')}</button><button class="textbutton" data-thread="${p.user_id}">${t('messages')}</button></div>`:''}</article>`).join('');}
function materialsView(kind){
 const manage=can('content');const rows=data.materials.filter(m=>!m.trashed&&(!kind||m.kind===kind));
 return heading(kind?materialNames[lang][kind]:t('materials'))+(manage?`<button class="primary" id="upload">+ ${t('upload')}</button>`:'')+`<div class="gallery-grid">${rows.map(m=>`<article class="gallery-card">${m.object_path&&/\.(png|jpe?g|webp)$/i.test(m.filename||'')?`<button class="gallery-cover" data-open="${m.id}"><img class="material-thumbnail" data-image="${esc(m.object_path)}" alt="${esc(m.title)}"></button>`:m.kind==='gallery'?`<button class="gallery-cover video-cover" data-open="${m.id}"><span>▷</span><small>${esc(m.filename||'')}</small></button>`:''}<div class="gallery-card-body"><span class="tag">${materialNames[lang][m.kind]}${!m.published?' · '+t('draft'):''}</span><h2>${esc(m.title)}</h2><div class="gallery-card-actions"><button data-open="${m.id}">${t('open')}</button>${m.object_path?`<button class="textbutton" data-download="${m.id}">${t('download')}</button>`:''}${manage?`<button class="textbutton" data-material-trash="${m.id}">${t('trash')}</button>`:''}</div></div></article>`).join('')||`<div class="notice"><p>${t('empty')}</p></div>`}</div>`;
}
function tasksView(){return heading(t('tasks'))+(can('teamTasks')?`<button class="primary" id="new-task">+ ${t('newTask')}</button>`:'')+`<div class="list" style="margin-top:24px">${data.tasks.map(task=>`<label class="task ${task.done?'done':''}"><input type="checkbox" data-task="${task.id}" ${task.done?'checked':''}><span>${esc(task.title)}${can('teamTasks')?`<small> · ${esc(label(task.user_id))}</small>`:''}</span>${can('teamTasks')?`<button class="textbutton del-x" data-task-del="${task.id}" aria-label="${MW.delTask}" title="${MW.delTask}">✕</button>`:''}</label>`).join('')||`<p class="empty">${t('empty')}</p>`}</div>`;}
function messagesView(){
 const full=can('privateThreads');if(!full)thread=data.me.user_id;if(!thread)thread=data.people[0]?.user_id||data.me.user_id;
 const rows=data.messages.filter(m=>m.employee_id===thread);
 return heading(t('messages'))+`<div class="conversation-layout ${full?'':'employee-conversation'}">${full?`<aside class="thread-list">${data.people.map(p=>`<button class="thread-choice ${thread===p.user_id?'selected':''}" data-thread="${p.user_id}">${avatar(p)}<strong>${esc(p.display_name)}</strong></button>`).join('')}</aside>`:''}<section class="conversation"><header class="conversation-header"><h2>${esc(label(thread))}</h2></header><div class="message-log">${rows.map(m=>`<article class="message"><span class="message-label">${t('messageKinds')[m.kind]}</span>${m.author_id===data.me.user_id||can('privateThreads')?`<button class="textbutton del-x msg-del" data-msg-del="${m.id}" aria-label="${MW.delMsg}" title="${MW.delMsg}">🗑</button>`:''}<p class="message-body">${esc(m.body)}</p><div class="message-meta"><strong>${esc(label(m.author_id))}</strong><small>${new Date(m.created_at).toLocaleString(lang==='ru'?'ru-RU':'es-AR')}</small></div>${m.need_ack?data.receipts.some(r=>r.message_id===m.id)?`<p class="receipt confirmed">${t('ackDone')}</p>`:thread===data.me.user_id?`<button data-ack="${m.id}">${t('ack')}</button><small>${t('ackNote')}</small>`:`<p class="receipt">${t('askAck')}</p>`:''}</article>`).join('')||`<p class="empty">${t('empty')}</p>`}</div><form id="message-form" class="message-form">${full?`<label class="field">${t('message')}${select('kind',t('messageKinds').map((x,i)=>[String(i),x]),'0')}</label><label class="ack-option"><input type="checkbox" name="need_ack">${t('askAck')}</label>`:''}<label class="field">${t('message')}<textarea name="body" rows="4" maxlength="4000" required></textarea></label><button class="primary">${t('send')}</button></form></section></div>`;
}
function profileView(){return heading(data.me.display_name,t('accountName'))+`<section class="photo-section"><h2>${t('photo')}</h2><div class="photo-controls">${avatar(data.me,true)}<label class="action-link photo-picker">${t('upload')}<input type="file" id="photo" accept="image/png,image/jpeg,image/webp"></label></div><p class="muted">${t('photoHelp')}</p><p>${esc(data.me.email)} · ${t(data.me.role)}</p></section>`+(lead()?'':certificatesSection());}
/* ===== Granos de café, medallas y ranking ===== */
const GW={ru:{grains:'Мои зёрна',grainsHint:'10 зёрен за урок, +5 за тест без ошибок, +50 за пройденный курс',medals:'Медали',ranking:'Рейтинг недели',rankingAll:'За всё время',week:'неделя',total:'всего',you:'вы',noRank:'Рейтинг появится, когда команда начнёт проходить уроки.',plus:'зёрен',
 m:{first:['Первая чашка','Пройти первый курс'],perfect:['Отличник','3 теста без ошибок'],fast:['Быстрый старт','3 урока за один день'],path:['Маршрут пройден','Пройти маршрут целиком'],five:['Марафонец','Пройти 5 курсов']}},
 es:{grains:'Mis granos',grainsHint:'10 granos por lección, +5 por test perfecto, +50 por curso terminado',medals:'Medallas',ranking:'Ranking de la semana',rankingAll:'Total',week:'semana',total:'total',you:'vos',noRank:'El ranking aparece cuando el equipo empiece las lecciones.',plus:'granos',
 m:{first:['Primera taza','Terminar el primer curso'],perfect:['Excelencia','3 tests sin errores'],fast:['Arranque rápido','3 lecciones en un día'],path:['Ruta completa','Terminar una ruta entera'],five:['Maratonista','Terminar 5 cursos']}}};
const gt=k=>GW[lang][k]||k;
let rankMode='week';
function myMedals(){
 const mine=(data.lessonProgress||[]).filter(p=>p.user_id===data.me.user_id&&p.passed);
 const courses=data.materials.filter(m=>m.kind==='courses'&&!m.trashed);const finished=courses.filter(c=>coursePct(c.id)>=100).length;
 const perfect=mine.filter(p=>p.total>0&&p.score===p.total).length;
 const byDay={};mine.forEach(p=>{const k=String(p.completed_at).slice(0,10);byDay[k]=(byDay[k]||0)+1;});
 const fast=Object.values(byDay).some(v=>v>=3);const path=(data.paths||[]).some(p=>pathCourses(p).length&&pathPct(p)>=100);
 return [['first','☕',finished>=1],['perfect','★',perfect>=3],['fast','⚡',fast],['path','🏁',path],['five','🏆',finished>=5]];
}
function grainsSection(){
 const board=(data.board||[]).slice();const mine=board.find(b=>b.user_id===data.me.user_id);
 const key=rankMode==='week'?'week':'total';board.sort((a,b)=>b[key]-a[key]);const top=board.filter(b=>b[key]>0).slice(0,5);
 const showMine=!lead();const medals=myMedals();
 return `<section class="gr-section">${showMine?`<div class="gr-mine"><div class="gr-bean" aria-hidden="true"><svg viewBox="0 0 40 52"><ellipse cx="20" cy="26" rx="17" ry="23"/><path d="M20 5c-7 9 7 17 0 42"/></svg></div><div><small>${gt('grains')}</small><strong class="gr-count" data-count="${mine?.total||0}">${mine?.total||0}</strong><span class="gr-hint">${gt('grainsHint')}</span></div></div>
 <div class="gr-medals"><h3>${gt('medals')}</h3><div class="gr-medal-row">${medals.map(([k,ic,ok],i)=>`<div class="gr-medal ${ok?'won':''}" style="--i:${i}" title="${esc(gt('m')[k][1])}"><span>${ic}</span><small>${esc(gt('m')[k][0])}</small></div>`).join('')}</div></div>`:''}
 <div class="gr-rank"><div class="gr-rank-head"><h3>${rankMode==='week'?gt('ranking'):gt('rankingAll')}</h3><div class="gr-switch"><button data-rank="week" class="${rankMode==='week'?'on':''}">${gt('week')}</button><button data-rank="total" class="${rankMode==='total'?'on':''}">${gt('total')}</button></div></div>
 ${top.length?`<ol class="gr-list">${top.map((b,i)=>`<li class="${b.user_id===data.me.user_id?'me':''}" style="--i:${i}"><span class="gr-pos">${['🥇','🥈','🥉'][i]||i+1}</span><span class="gr-name">${esc(b.display_name)}${b.user_id===data.me.user_id?` <em>(${gt('you')})</em>`:''}</span><b>${b[key]}</b></li>`).join('')}</ol>`:`<p class="empty">${gt('noRank')}</p>`}</div></section>`;
}
function grainToast(points){
 const el=document.createElement('div');el.className='gr-toast';el.innerHTML=`<span>+${points}</span> ${gt('plus')}`;document.body.append(el);setTimeout(()=>el.remove(),2200);
}
function countUp(){document.querySelectorAll('.gr-count').forEach(el=>{const end=Number(el.dataset.count)||0;if(!end||matchMedia('(prefers-reduced-motion:reduce)').matches)return;const t0=performance.now();const step=t=>{const k=Math.min(1,(t-t0)/900);el.textContent=Math.round(end*(1-Math.pow(1-k,3)));if(k<1)requestAnimationFrame(step);};requestAnimationFrame(step);});}
/* ===== Muro de novedades con «visto» ===== */
const NW={ru:{title:'Новости',latest:'Новости команды',all:'Все новости',add:'Опубликовать новость',edit:'Изменить',newsTitle:'Заголовок',pin:'Закрепить сверху',seen:'Прочитал',seenDone:'Прочитано',seenBy:'Прочитали',of:'из',unread:'новое',empty:'Пока новостей нет.',remove:'Удалить',sure:'Удалить эту новость?',who:'Кто прочитал',pending:'Ещё не прочитали',pinned:'Закреплено'},
 es:{title:'Novedades',latest:'Novedades del equipo',all:'Ver todas',add:'Publicar novedad',edit:'Editar',newsTitle:'Título',pin:'Fijar arriba',seen:'Lo vi',seenDone:'Visto',seenBy:'Lo vieron',of:'de',unread:'nuevo',empty:'Todavía no hay novedades.',remove:'Eliminar',sure:'¿Eliminar esta novedad?',who:'Quién la vio',pending:'Todavía no la vieron',pinned:'Fijada'}};
const nt=k=>NW[lang][k]||k;
const newsSorted=()=>(data.news||[]).slice().sort((a,b)=>(b.pinned-a.pinned)||new Date(b.created_at)-new Date(a.created_at));
const seenByMe=id=>(data.newsSeen||[]).some(s=>s.news_id===id&&s.user_id===data.me.user_id);
const audience=n=>data.people.filter(p=>p.active&&p.user_id!==n.author_id&&(n.area==='all'||p.area===n.area||p.area==='all'));
const fmtDate=d=>new Date(d).toLocaleDateString(lang==='ru'?'ru-RU':'es-AR',{day:'numeric',month:'short'});
function newsCard(n,i,full){
 const mine=seenByMe(n.id),manage=can('content');const aud=audience(n),seenIds=new Set((data.newsSeen||[]).filter(s=>s.news_id===n.id).map(s=>s.user_id));const seenCount=aud.filter(p=>seenIds.has(p.user_id)).length;
 return `<article class="nw-card ${n.pinned?'pinned':''} ${!mine&&!manage?'unread':''}" style="--i:${i}"><header><span class="tag">${n.pinned?'📌 '+nt('pinned')+' · ':''}${fmtDate(n.created_at)}${n.area!=='all'?' · '+t(n.area):''}</span>${!mine&&!manage?`<span class="nw-dot">${nt('unread')}</span>`:''}</header><h3>${esc(n.title)}</h3>${n.body?`<p class="${full?'':'nw-clamp'}">${esc(n.body)}</p>`:''}
 <footer>${manage?`<button class="textbutton" data-news-who="${n.id}">${nt('seenBy')} ${seenCount} ${nt('of')} ${aud.length}</button><button class="textbutton" data-news-edit="${n.id}">${nt('edit')}</button>`:mine?`<span class="nw-ok">✓ ${nt('seenDone')}</span>`:`<button class="primary nw-seen" data-news-seen="${n.id}">✓ ${nt('seen')}</button>`}</footer></article>`;
}
function newsStrip(){
 const list=newsSorted().slice(0,3);if(!list.length&&!can('content'))return '';
 const unread=newsSorted().filter(n=>!seenByMe(n.id)).length;
 return `<section class="nw-strip"><div class="pt-head"><h2>${nt('latest')}${unread&&!can('content')?` <span class="nw-count">${unread}</span>`:''}</h2><a class="action-link" href="#news">${nt('all')} →</a></div>${list.length?`<div class="nw-grid">${list.map((n,i)=>newsCard(n,i,false)).join('')}</div>`:`<p class="empty">${nt('empty')}</p>`}</section>`;
}
function newsView(){
 return heading(nt('title'))+(can('content')?`<button class="primary" id="add-news">+ ${nt('add')}</button>`:'')+`<div class="nw-list">${newsSorted().map((n,i)=>newsCard(n,i,true)).join('')||`<div class="notice"><p>${nt('empty')}</p></div>`}</div>`;
}
function newsEditor(id){
 const n=id?(data.news||[]).find(x=>x.id===id):null;
 show(`<h2>${n?nt('edit'):nt('add')}</h2><form class="access-form">${field('title',nt('newsTitle'),'text',n?.title||'')}<label class="field">${t('body')}<textarea name="body" rows="6" maxlength="5000">${esc(n?.body||'')}</textarea></label>
 <label class="field">${t('area')}${select('area',(lead()||data.me.area==='all'?['all','bar','kitchen']:[data.me.area]).map(k=>[k,t(k)]),n?.area||(lead()?'all':data.me.area))}</label>
 <label class="permission-option"><input type="checkbox" name="pinned" ${n?.pinned?'checked':''}>${nt('pin')}</label><p role="status"></p><button class="primary">${t('save')}</button>${n?` <button type="button" class="textbutton" id="del-news">${nt('remove')}</button>`:''}</form>`);
 const form=dialog.querySelector('form');
 form.querySelector('#del-news')?.addEventListener('click',async()=>{if(!confirm(nt('sure')))return;const r=await sb.rpc('coffee_delete_news',{news_id:n.id});if(r.error){form.querySelector('[role=status]').textContent=t('error');return;}dialog.close();await load(true);});
 form.onsubmit=async e=>{e.preventDefault();const r=await sb.rpc('coffee_save_news',{news_id:n?.id||null,news_title:form.elements.title.value,news_body:form.elements.body.value,news_area:form.elements.area.value,news_pinned:form.elements.pinned.checked});if(r.error){form.querySelector('[role=status]').textContent=t('error');return;}dialog.close();await load(true);};
}
function newsWho(id){
 const n=(data.news||[]).find(x=>x.id===id);if(!n)return;const seen=new Map((data.newsSeen||[]).filter(s=>s.news_id===id).map(s=>[s.user_id,s.seen_at]));const aud=audience(n);
 const yes=aud.filter(p=>seen.has(p.user_id)),no=aud.filter(p=>!seen.has(p.user_id));
 show(`<h2>${esc(n.title)}</h2><h3>✓ ${nt('who')} (${yes.length})</h3><ul class="nw-who">${yes.map(p=>`<li>${avatar(p)}<span>${esc(p.display_name)}</span><small>${fmtDate(seen.get(p.user_id))}</small></li>`).join('')||'<li class="empty">—</li>'}</ul><h3>${nt('pending')} (${no.length})</h3><ul class="nw-who pending">${no.map(p=>`<li>${avatar(p)}<span>${esc(p.display_name)}</span></li>`).join('')||'<li class="empty">—</li>'}</ul>`);
}
async function markSeen(id,btn){
 btn.disabled=true;const r=await sb.from('coffee_news_seen').insert({news_id:id,user_id:data.me.user_id});
 if(r.error&&r.error.code!=='23505'){btn.disabled=false;feedback(t('error'));return;}
 const card=btn.closest('.nw-card');card?.classList.add('just-seen');setTimeout(()=>load(true),500);
}
/* ===== Certificado al terminar una ruta (se dibuja en el navegador y se descarga como imagen) ===== */
const CC={ru:{cert:'Сертификат',get:'Получить сертификат',mine:'Мои сертификаты',none:'Пройдите маршрут целиком — здесь появится ваш сертификат.',download:'Скачать',heading:'СЕРТИФИКАТ',confirms:'подтверждает, что',passed:'успешно прошёл(а) маршрут обучения',courses:'Курсов',date:'Дата',team:'КОФЕ РЕПАБЛИК · Команда',sign:'Руководство'},
 es:{cert:'Certificado',get:'Obtener certificado',mine:'Mis certificados',none:'Terminá una ruta completa y acá aparece tu certificado.',download:'Descargar',heading:'СЕРТИФИКАТ',confirms:'подтверждает, что',passed:'успешно прошёл(а) маршрут обучения',courses:'Курсов',date:'Дата',team:'КОФЕ РЕПАБЛИК · Команда',sign:'Руководство'}};
const ccT=k=>CC[lang][k]||k;
// El certificado se escribe siempre en ruso: es el documento oficial del equipo.
const certText=()=>({...CC.ru,stamp:true,...(data?.settings?.certificate||{})});
function pathDoneDate(p){
 const ids=new Set(pathCourses(p).flatMap(m=>(data.lessons||[]).filter(l=>l.course_id===m.id).map(l=>l.id)));
 const t=(data.lessonProgress||[]).filter(x=>x.user_id===data.me.user_id&&ids.has(x.lesson_id)).map(x=>new Date(x.completed_at).getTime()).filter(Number.isFinite);
 return new Date(t.length?Math.max(...t):Date.now());
}
async function drawCertificate(p,preview){
 const CR=certText(),who=preview?.name||data.me.display_name,pathTitle=preview?.path||p.title;
 const W=2000,H=1414,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
 const bg=g.createLinearGradient(0,0,W,H);bg.addColorStop(0,'#fffaf2');bg.addColorStop(1,'#e1f1ec');g.fillStyle=bg;g.fillRect(0,0,W,H);
 // marco doble turquesa (colores de CR)
 g.strokeStyle='#4e928f';g.lineWidth=14;g.strokeRect(60,60,W-120,H-120);g.lineWidth=3;g.strokeRect(96,96,W-192,H-192);
 // esquinas
 g.fillStyle='#4e928f';for(const [x,y] of [[96,96],[W-96,96],[96,H-96],[W-96,H-96]]){g.beginPath();g.arc(x,y,16,0,7);g.fill();}
 const center=(txt,y,font,color)=>{g.font=font;g.fillStyle=color;g.textAlign='center';g.fillText(txt,W/2,y);};
 // Logo oficial de la cafetería (elefante con taza y nombre), sin el vaso.
 const logo=new Image();logo.src='./assets/logo-turquesa.svg';await new Promise(r=>{logo.onload=r;logo.onerror=r;});
 if(logo.naturalWidth){const lw=600,lh=lw*50/158;g.save();g.shadowColor='#123e3c33';g.shadowBlur=6;g.shadowOffsetY=3;g.drawImage(logo,W/2-lw/2,150,lw,lh);g.restore();}
 center(CR.heading,480,'700 112px Georgia, serif','#123e3c');
 g.strokeStyle='#4e928f';g.lineWidth=3;g.beginPath();g.moveTo(W/2-260,515);g.lineTo(W/2+260,515);g.stroke();
 center(CR.confirms,600,'italic 40px Georgia, serif','#4a6b69');
 center(who,720,'700 96px Georgia, serif','#123e3c');
 g.beginPath();g.moveTo(W/2-420,750);g.lineTo(W/2+420,750);g.strokeStyle='#a9c7c4';g.lineWidth=2;g.stroke();
 center(CR.passed,830,'40px Georgia, serif','#4a6b69');
 center('«'+pathTitle+'»',925,'700 62px Georgia, serif','#25605c');
 const n=preview?3:pathCourses(p).length,date=(preview?new Date():pathDoneDate(p)).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
 center(`${CR.courses}: ${n} · ${CR.date}: ${date}`,1010,'34px Georgia, serif','#4a6b69');
 // sello
 if(CR.stamp!==false){const sx=W-360,sy=H-330;g.save();g.translate(sx,sy);g.rotate(-.18);g.strokeStyle='#4e928f';g.lineWidth=6;g.beginPath();g.arc(0,0,120,0,7);g.fillStyle='#f9d8b1';g.fill();g.stroke();g.lineWidth=2;g.beginPath();g.arc(0,0,100,0,7);g.stroke();
 g.font='64px Georgia';g.fillStyle='#4e928f';g.textAlign='center';g.textBaseline='middle';g.fillText('★',0,4);g.textBaseline='alphabetic';g.restore();}
 // firma
 g.strokeStyle='#25605c';g.lineWidth=2;g.beginPath();g.moveTo(260,H-240);g.lineTo(700,H-240);g.stroke();
 g.font='30px Georgia, serif';g.fillStyle='#4a6b69';g.textAlign='center';g.fillText(CR.signLabel||CR.sign,480,H-196);
 if(CR.signName){g.font='italic 40px Georgia, serif';g.fillStyle='#123e3c';g.fillText(CR.signName,480,H-256);}
 if(CR.extra)center(CR.extra,1075,'italic 30px Georgia, serif','#4a6b69');
 return c;
}
async function showCertificate(id){
 const p=(data.paths||[]).find(x=>x.id===id);if(!p||pathPct(p)<100)return;
 show(`<h2>${ccT('cert')}</h2><div class="cc-preview"><div class="cc-loading"></div></div><button class="primary" id="cc-download">⬇ ${ccT('download')}</button>`);
 const canvas=await drawCertificate(p);const url=canvas.toDataURL('image/png');
 const box=dialog.querySelector('.cc-preview');if(!box)return;box.innerHTML=`<img src="${url}" alt="${esc(ccT('cert'))}">`;
 dialog.querySelector('#cc-download').onclick=()=>{const a=document.createElement('a');a.href=url;a.download=`sertifikat-${(p.title||'').replace(/[^\p{L}\p{N}]+/gu,'-')}.png`;a.click();};
 celebrate(box);
}
function certificatesSection(){
 const done=(data.paths||[]).filter(p=>pathCourses(p).length&&pathPct(p)>=100);
 return `<section class="photo-section cc-section"><h2>🏅 ${ccT('mine')}</h2>${done.length?`<div class="cc-list">${done.map((p,i)=>`<button class="cc-item" data-cert="${p.id}" style="--i:${i}"><span class="cc-ribbon">🏅</span><span><strong>${esc(p.title)}</strong><small>${pathDoneDate(p).toLocaleDateString(lang==='ru'?'ru-RU':'es-AR')}</small></span><b>${ccT('download')} →</b></button>`).join('')}</div>`:`<p class="muted">${ccT('none')}</p>`}</section>`;
}

function certEditorHtml(){
 const c=certText();
 const f=(k,label)=>`<label class="field">${label}<input name="${k}" maxlength="160" value="${esc(c[k]||'')}"></label>`;
 return `<section class="notice ce-section"><h2>🏅 ${CC.ru.cert}</h2><p class="muted">${lang==='ru'?'Тексты сертификата. Имя сотрудника, маршрут и дата подставляются сами.':'Textos del certificado. El nombre, la ruta y la fecha se completan solos.'}</p>
 <div class="ce-grid"><form id="cert-form" class="access-form">${f('heading',lang==='ru'?'Заголовок':'Título')}${f('confirms',lang==='ru'?'Строка над именем':'Texto arriba del nombre')}${f('passed',lang==='ru'?'Строка над маршрутом':'Texto arriba de la ruta')}${f('extra',lang==='ru'?'Дополнительная строка (необязательно)':'Línea extra (opcional)')}${f('signName',lang==='ru'?'Кто подписывает (имя)':'Quién firma (nombre)')}${f('signLabel',lang==='ru'?'Подпись под линией':'Texto bajo la firma')}
 <label class="permission-option"><input type="checkbox" name="stamp" ${c.stamp!==false?'checked':''}>${lang==='ru'?'Печать со звездой':'Sello con estrella'}</label><p role="status"></p><button class="primary">${t('save')}</button> <button type="button" class="textbutton" id="cert-reset">${lang==='ru'?'Вернуть тексты по умолчанию':'Volver a los textos originales'}</button></form>
 <div class="ce-preview"><img id="cert-preview" alt=""></div></div></section>`;
}
function readCertForm(form){const o={};['heading','confirms','passed','extra','signName','signLabel'].forEach(k=>{const v=form.elements[k].value.trim();if(v)o[k]=v;});o.stamp=form.elements.stamp.checked;return o;}
let certTimer;
async function refreshCertPreview(form){
 const img=document.querySelector('#cert-preview');if(!img)return;
 const saved=data.settings.certificate;data.settings.certificate=readCertForm(form);
 try{const c=await drawCertificate({title:''},{name:lang==='ru'?'Иван Петров':'Iván Petrov',path:lang==='ru'?'Путь бариста':'Ruta del barista'});img.src=c.toDataURL('image/jpeg',.85);}finally{data.settings.certificate=saved;}
}
function bindCertEditor(){
 const form=document.querySelector('#cert-form');if(!form)return;
 refreshCertPreview(form);
 form.addEventListener('input',()=>{clearTimeout(certTimer);certTimer=setTimeout(()=>refreshCertPreview(form),250);});
 form.querySelector('#cert-reset').onclick=()=>{['heading','confirms','passed','extra','signName','signLabel'].forEach(k=>form.elements[k].value=CC.ru[k]||'');form.elements.signLabel.value=CC.ru.sign;form.elements.stamp.checked=true;refreshCertPreview(form);};
 form.onsubmit=async e=>{e.preventDefault();const st=form.querySelector('[role=status]');const r=await sb.rpc('coffee_save_certificate',{cert:readCertForm(form)});if(r.error){st.textContent=t('error');return;}data.settings.certificate=readCertForm(form);st.textContent=t('saved');};
}
/* ===== Plan de ingreso (adaptación) para empleados nuevos ===== */
const OW={title:'Мой план адаптации',day:'День',today:'сегодня',ahead:'впереди',plan:'План адаптации',editPlan:'План адаптации',addStep:'Добавить шаг',stepTitle:'Что сделать',kind:'Тип шага',kCheck:'Отметить галочкой',kCourse:'Пройти курс',kPath:'Пройти маршрут',which:'Какой',daySel:'День',empty:'План пока пустой. Добавьте первый шаг.',remove:'Удалить',sure:'Удалить этот шаг?',finished:'План адаптации пройден! Добро пожаловать в команду.',open:'Открыть',progress:'Адаптация',hint:'Новый сотрудник видит план на главной, пока не выполнит все шаги. Курсы и маршруты отмечаются сами.'};
const coursePctFor=(uid,id)=>{const ls=(data.lessons||[]).filter(l=>l.course_id===id);if(!ls.length)return 0;const ok=new Set((data.lessonProgress||[]).filter(x=>x.user_id===uid&&x.passed).map(x=>x.lesson_id));return Math.round(ls.filter(l=>ok.has(l.id)).length*100/ls.length);};
const pathDoneFor=(uid,pid)=>{const p=(data.paths||[]).find(x=>x.id===pid);if(!p)return false;const cs=pathCourses(p);return cs.length>0&&cs.every(c=>coursePctFor(uid,c.id)>=100);};
function onbStepsFor(member){return (data.onbSteps||[]).filter(s=>s.area==='all'||member.area==='all'||member.area===s.area).sort((a,b)=>a.day-b.day||a.position-b.position);}
function onbStepDone(uid,s){if(s.kind==='course')return coursePctFor(uid,s.ref)>=100;if(s.kind==='path')return pathDoneFor(uid,s.ref);return (data.onbDone||[]).some(d=>d.user_id===uid&&d.step_id===s.id);}
function onbStatus(member){const steps=onbStepsFor(member);const done=steps.filter(s=>onbStepDone(member.user_id,s)).length;return {steps,done,total:steps.length,pct:steps.length?Math.round(done*100/steps.length):0};}
function onbDay(member){const start=new Date(member.created_at||Date.now()).getTime();return Math.max(1,Math.floor((Date.now()-start)/864e5)+1);}
function onboardingSection(){
 if(lead())return '';const st=onbStatus(data.me);if(!st.total)return '';
 const key='coffee-onb-done-'+data.me.user_id;
 if(st.done===st.total){if(localStorage.getItem(key))return '';return `<section class="ob-section ob-finished">${cupSvg(100,true)}<div><h2>${OW.finished}</h2><button class="primary" id="ob-close">OK</button></div></section>`;}
 const today=onbDay(data.me);const days=[...new Set(st.steps.map(s=>s.day))];
 return `<section class="ob-section"><div class="ob-head"><div><p class="eyebrow">${OW.day} ${today}</p><h2>${OW.title}</h2></div><div class="pt-ring" style="--p:${st.pct}"><span>${st.done}/${st.total}</span></div></div>
 ${days.map(d=>`<div class="ob-day ${d<today?'past':d===today?'now':'ahead'}"><h3>${OW.day} ${d}${d===today?` · <em>${OW.today}</em>`:d>today?` · <em>${OW.ahead}</em>`:''}</h3><ul>${st.steps.filter(s=>s.day===d).map((s,i)=>{const ok=onbStepDone(data.me.user_id,s);const label=esc(s.title);
  return `<li class="${ok?'ok':''}" style="--i:${i}">${s.kind==='check'?`<label class="ob-check"><input type="checkbox" data-onb="${s.id}" ${ok?'checked':''}><span>${label}</span></label>`:`<button class="ob-link" ${s.kind==='course'?`data-course="${s.ref}"`:`data-path="${s.ref}"`}><span class="ob-tick">${ok?'✓':s.kind==='course'?'☕':'🏁'}</span><span>${label}</span><b>${OW.open} →</b></button>`}${s.body?`<small>${esc(s.body)}</small>`:''}</li>`;}).join('')}</ul></div>`).join('')}</section>`;
}
async function toggleOnb(input){
 input.disabled=true;const id=input.dataset.onb;
 const r=input.checked?await sb.from('coffee_onboarding_done').insert({user_id:data.me.user_id,step_id:id}):await sb.from('coffee_onboarding_done').delete().eq('user_id',data.me.user_id).eq('step_id',id);
 if(r.error&&r.error.code!=='23505'){input.checked=!input.checked;input.disabled=false;feedback(t('error'));return;}
 await load(true);const st=onbStatus(data.me);if(st.total&&st.done===st.total)setTimeout(()=>celebrate(document.querySelector('.ob-finished')||document),200);
}
function onbEditor(){
 const steps=(data.onbSteps||[]).slice().sort((a,b)=>a.day-b.day||a.position-b.position);
 const name=s=>s.kind==='course'?(data.materials.find(m=>m.id===s.ref)?.title||'—'):s.kind==='path'?((data.paths||[]).find(p=>p.id===s.ref)?.title||'—'):'';
 show(`<h2>${OW.plan}</h2><p class="muted">${OW.hint}</p><ol class="ob-edit-list">${steps.map(s=>`<li><span class="ob-daytag">${OW.day} ${s.day}</span><span class="ob-edit-text"><strong>${esc(s.title)}</strong><small>${s.kind==='check'?OW.kCheck:s.kind==='course'?OW.kCourse+': '+esc(name(s)):OW.kPath+': '+esc(name(s))}${s.area!=='all'?' · '+t(s.area):''}</small></span><button class="textbutton" data-onb-edit="${s.id}" aria-label="Изменить">✎</button></li>`).join('')||`<li class="empty">${OW.empty}</li>`}</ol><button class="primary" id="onb-add">+ ${OW.addStep}</button>`);
 dialog.querySelector('#onb-add').onclick=()=>onbStepForm();
 dialog.querySelectorAll('[data-onb-edit]').forEach(b=>b.onclick=()=>onbStepForm(b.dataset.onbEdit));
}
function onbStepForm(id){
 const s=id?(data.onbSteps||[]).find(x=>x.id===id):null;const courses=data.materials.filter(m=>m.kind==='courses'&&!m.trashed),paths=data.paths||[];
 show(`<h2>${OW.addStep}</h2><form class="access-form"><label class="field">${OW.daySel}<input name="day" type="number" min="1" max="60" value="${s?.day||1}" required></label>${field('title',OW.stepTitle,'text',s?.title||'')}
 <label class="field">${t('body')}<textarea name="body" rows="2" maxlength="2000">${esc(s?.body||'')}</textarea></label>
 <label class="field">${OW.kind}${select('kind',[['check',OW.kCheck],['course',OW.kCourse],['path',OW.kPath]],s?.kind||'check')}</label>
 <label class="field ob-ref" data-for="course">${OW.which}${select('course',courses.map(c=>[c.id,c.title]),s?.kind==='course'?s.ref:'')}</label>
 <label class="field ob-ref" data-for="path">${OW.which}${select('path',paths.map(p=>[p.id,p.title]),s?.kind==='path'?s.ref:'')}</label>
 <label class="field">${t('area')}${select('area',(lead()||data.me.area==='all'?['all','bar','kitchen']:[data.me.area]).map(k=>[k,t(k)]),s?.area||'all')}</label>
 <p role="status"></p><button class="primary">${t('save')}</button>${s?` <button type="button" class="textbutton" id="onb-del">${OW.remove}</button>`:''} <button type="button" class="textbutton" id="onb-back">← ${t('back')}</button></form>`);
 const form=dialog.querySelector('form');const sync=()=>form.querySelectorAll('.ob-ref').forEach(l=>l.hidden=l.dataset.for!==form.elements.kind.value);sync();form.elements.kind.onchange=sync;
 form.querySelector('#onb-back').onclick=()=>onbEditor();
 form.querySelector('#onb-del')?.addEventListener('click',async()=>{if(!confirm(OW.sure))return;const r=await sb.rpc('coffee_delete_onboarding_step',{step_id:s.id});if(r.error){form.querySelector('[role=status]').textContent=t('error');return;}await load(true);onbEditor();});
 form.onsubmit=async e=>{e.preventDefault();const k=form.elements.kind.value;const ref=k==='course'?form.elements.course.value:k==='path'?form.elements.path.value:null;
  if(k!=='check'&&!ref){form.querySelector('[role=status]').textContent=OW.which+'?';return;}
  const day=Number(form.elements.day.value)||1;const pos=(data.onbSteps||[]).filter(x=>x.day===day&&x.id!==s?.id).length+1;
  const r=await sb.rpc('coffee_save_onboarding_step',{step_id:s?.id||null,step_day:day,step_position:s?.position||pos,step_title:form.elements.title.value,step_body:form.elements.body.value,step_area:form.elements.area.value,step_kind:k,step_ref:ref||null});
  if(r.error){form.querySelector('[role=status]').textContent=t('error');return;}await load(true);onbEditor();};
}
function onbBadge(p){if(['owner','director'].includes(p.role))return '';const st=onbStatus(p);if(!st.total||st.done===st.total)return '';return `<div class="ob-badge"><span>${OW.progress} ${st.done}/${st.total}</span><div class="rp-bar"><span style="--w:${st.pct}%"></span></div></div>`;}


/* ===== Copia de seguridad (Dirección): baja todos los datos en un archivo JSON ===== */
const BK={title:'Резервная копия',text:'Скачивает все данные приложения в один файл: команда, курсы, уроки, прогресс, маршруты, новости, сообщения, задачи и настройки. Фото и видео остаются в облаке. Храните файл в надёжном месте.',btn:'Скачать резервную копию',last:'Последняя копия',never:'ещё не скачивали',remind:'Прошло больше месяца с последней копии. Скачайте новую.',done:'Копия скачана.'};
const BK_TABLES=['coffee_members','coffee_materials','coffee_lessons','coffee_lesson_progress','coffee_paths','coffee_news','coffee_news_seen','coffee_messages','coffee_receipts','coffee_tasks','coffee_progress','coffee_onboarding_steps','coffee_onboarding_done','coffee_settings'];
function backupHtml(){
 const last=Number(localStorage.getItem('coffee-backup-at'))||0,days=last?Math.floor((Date.now()-last)/864e5):null;
 return `<section class="notice bk-section"><h2>💾 ${BK.title}</h2><p class="muted">${BK.text}</p>${days===null||days>30?`<p class="bk-warn">⚠ ${BK.remind}</p>`:''}<p>${BK.last}: <b>${last?new Date(last).toLocaleDateString('ru-RU'):BK.never}</b></p><p role="status" id="bk-status"></p><button class="primary" id="bk-download">⬇ ${BK.btn}</button></section>`;
}
async function downloadBackup(btn){
 btn.disabled=true;const st=document.querySelector('#bk-status');const out={app:'КОФЕ РЕПАБЛИК · Команда',exported_at:new Date().toISOString(),by:data.me.display_name,tables:{}};
 try{
  for(const name of BK_TABLES){st.textContent=name+'…';const rows=[];for(let from=0;;from+=1000){const r=await sb.from(name).select('*').range(from,from+999);if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<1000)break;}out.tables[name]=rows;}
  const blob=new Blob([JSON.stringify(out,null,1)],{type:'application/json'});const a=document.createElement('a');a.href=window.URL.createObjectURL(blob);a.download=`kofe-republic-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>window.URL.revokeObjectURL(a.href),4000);
  localStorage.setItem('coffee-backup-at',String(Date.now()));st.textContent=BK.done;
 }catch(e){st.textContent=t('error');}finally{btn.disabled=false;}
}
/* ===== 02/12: candado en cursos sueltos, borrar tareas y mensajes, espacio y papelera ===== */
const MW={locked:'Откроется после предыдущего курса маршрута',lockedShort:'Закрыто',delTask:'Удалить задачу',delTaskSure:'Удалить эту задачу?',delMsg:'Удалить сообщение',delMsgSure:'Удалить это сообщение? Его не увидит никто.',storage:'Место для файлов',used:'Использовано',of:'из',files:'файлов',trash:'В корзине',purge:'Очистить корзину',purgeSure:'Удалить навсегда все материалы из корзины вместе с файлами? Отменить будет нельзя.',purged:'Корзина очищена.',full:'Место для файлов почти закончилось',fullText:'Когда место закончится, новые фото, видео и файлы не загрузятся. Очистите корзину в «Настройках» или удалите ненужные материалы.',storageHelp:'Бесплатный тариф даёт 1 ГБ. Если место закончится, уже загруженное продолжит работать, но новые файлы не загрузятся.'};
const LIMIT=1024*1024*1024;
const mb=b=>Math.round(b/1048576);
// Un curso suelto queda cerrado si pertenece a una ruta publicada y ahí todavía no le toca.
function courseLocked(id){
 if(lead()||can('content'))return false;
 return (data.paths||[]).some(p=>p.published&&pathState(p).some(s=>s.m.id===id&&s.state==='locked'));
}
function storageHtml(){
 const u=data.storage;if(!u)return '';const pct=Math.min(100,Math.round(u.bytes*100/LIMIT));
 return `<section class="notice st-section"><h2>💽 ${MW.storage}</h2><p class="muted">${MW.storageHelp}</p>
 <div class="st-bar ${pct>=80?'warn':''}"><span style="--w:${pct}%"></span></div>
 <p>${MW.used}: <b>${mb(u.bytes)} МБ</b> ${MW.of} 1024 МБ (${pct}%) · ${u.files} ${MW.files}</p>
 <p>${MW.trash}: <b>${mb(u.trash_bytes)} МБ</b></p><p role="status" id="st-status"></p>
 <button id="st-purge" ${data.materials.some(m=>m.trashed)?'':'disabled'}>🗑 ${MW.purge}</button></section>`;
}
function storageWarning(){
 const u=data.storage;if(!u||!lead())return '';const pct=Math.round(u.bytes*100/LIMIT);if(pct<80)return '';
 return `<section class="notice st-alert"><h2>⚠ ${MW.full} (${pct}%)</h2><p>${MW.fullText}</p><a class="action-link" href="#settings">${t('settings')} →</a></section>`;
}
async function purgeTrash(btn){
 if(!confirm(MW.purgeSure))return;btn.disabled=true;const st=document.querySelector('#st-status');
 try{
  for(const m of data.materials.filter(x=>x.trashed)){
   st.textContent=m.title+'…';
   if(m.object_path){const r=await sb.storage.from('coffee-private').remove([m.object_path]);if(r.error)throw r.error;}
   const r2=await sb.rpc('coffee_purge_material',{material_id:m.id});if(r2.error)throw r2.error;
  }
  await load(true);feedback(MW.purged);
 }catch{st.textContent=t('error');btn.disabled=false;}
}
async function deleteTask(id){if(!confirm(MW.delTaskSure))return;const r=await sb.rpc('coffee_delete_task',{task_id:id});if(r.error){feedback(t('error'));return;}await load(true);}
async function deleteMessage(id){if(!confirm(MW.delMsgSure))return;const r=await sb.rpc('coffee_delete_message',{message_id:id});if(r.error){feedback(t('error'));return;}await load(true);}

function homeView(){return heading(lead()?t('home'):data.me.display_name,t('connected'))+clienteJump()+storageWarning()+onboardingSection()+newsStrip()+`<section class="company-banner"><div><p class="eyebrow">${esc(data.me.display_name)}</p><h2>${t(data.me.role)}</h2><p>${t('nothingPending')}</p></div><img src="./assets/vaso.webp" alt="КОФЕ РЕПАБЛИК"></section><div class="stats"><div class="stat"><strong>${data.materials.filter(m=>m.published&&!m.trashed).length}</strong><small>${t('materials')}</small></div><div class="stat"><strong>${data.tasks.filter(task=>!task.done).length}</strong><small>${t('tasks')}</small></div><div class="stat"><strong>${data.progress.filter(p=>p.user_id===data.me.user_id).length}</strong><small>${t('done')}</small></div></div>${grainsSection()}<div class="module-grid">${['courses','recipes','gallery','tasks','messages',...(lead()?['people','materials']:[])].map(k=>`<a class="module-link" href="#${k}"><span class="module-icon">${icon(k)}</span><h3>${t(k)}</h3></a>`).join('')}</div>${clienteLink()+resenasLink()}`;}
// OPINIÓN DEL CLIENTE / МНЕНИЕ ГОСТЯ (cofrep.com/CR): solo Dirección ve el acceso al análisis de clientes misteriosos.
function clienteLink(){
 if(!lead())return '';
 const w=lang==='es'?{e:'Cliente misterioso',h:'Opinión del cliente',p:'Nota general en % (sobre 100), % de cada una de las 31 preguntas y qué mejorar en cada cafetería.'}:{e:'Тайный гость',h:'Мнение гостя',p:'Общая оценка в % (из 100), % по каждому из 31 вопроса и что улучшить на каждой точке.'};
 return `<a class="company-banner tg-card" id="tg-card" href="/CR/#panel" style="display:flex;text-decoration:none;color:inherit;margin-top:16px"><div><p class="eyebrow">${w.e} 🕵️</p><h2>${w.h}</h2><p>${w.p}</p></div><img src="./assets/vaso.webp" alt=""></a>`;
}
// ОТЗЫВЫ ГОСТЕЙ (cofrep.com/AutomatizarCR): reseñas de 2GIS, Google y Yandex. Solo Dirección ve la tarjeta; la página comprueba la misma lista que CR.
function resenasLink(){
 if(!lead())return '';
 const w=lang==='es'?{e:'Reseñas',h:'Reseñas de clientes',p:'2GIS, Google Maps, Yandex Maps y Yandex Eda: ver y responder reseñas, con aviso cuando llega una nueva.'}:{e:'Площадки',h:'Отзывы гостей',p:'2ГИС, Google Maps, Яндекс Карты и Яндекс Еда: читать отзывы и отвечать на них. Уведомление о новых отзывах.'};
 return `<a class="company-banner tg-card" id="reviews-card" href="/AutomatizarCR/" style="display:flex;text-decoration:none;color:inherit;margin-top:16px"><div><p class="eyebrow">${w.e} ⭐</p><h2>${w.h}</h2><p>${w.p}</p></div><img src="./assets/vaso.webp" alt=""></a>`;
}
// Botones arriba del inicio que bajan directo a las tarjetas de «Тайный гость» y «Отзывы гостей» (solo Dirección).
function clienteJump(){
 if(!lead())return '';
 const jump=(id,icono,txt)=>`<button type="button" class="tg-jump" onclick="document.getElementById('${id}')?.scrollIntoView({behavior:'smooth',block:'center'})"><span aria-hidden="true">${icono}</span>${txt}<span class="tg-jump-arrow" aria-hidden="true">↓</span></button>`;
 return `<div class="tg-jumps">${jump('tg-card','🕵️',lang==='es'?'Cliente misterioso':'Тайный гость')}${jump('reviews-card','⭐',lang==='es'?'Reseñas de clientes':'Отзывы гостей')}</div>`;
}
/* ===== Cursos con lecciones, tests y tacita ===== */
const CW={
 ru:{lessons:'Уроки',lesson:'Урок',noLessons:'В этом курсе пока нет уроков.',addLesson:'Добавить урок',editLesson:'Изменить урок',question:'Вопрос',option:'Вариант ответа',correct:'Верный',addQuestion:'+ Вопрос',finish:'Завершить урок',check:'Проверить ответы',passed:'Урок пройден',failed:'Нужно 70 % верных ответов. Попробуйте ещё раз.',score:'Верно',of:'из',cupDone:'Курс пройден! Отличная работа.',progress:'Прогресс',position:'Порядок',remove:'Удалить',newCourse:'Создать курс',courseTitle:'Название курса',startCourse:'Открыть курс',next:'Следующий урок',quizHelp:'Отметьте верный вариант. Без вопросов урок засчитывается при прочтении. При изменении отметьте верные ответы заново.',deleteSure:'Удалить этот урок?'},
 es:{lessons:'Lecciones',lesson:'Lección',noLessons:'Este curso todavía no tiene lecciones.',addLesson:'Agregar lección',editLesson:'Editar lección',question:'Pregunta',option:'Opción de respuesta',correct:'Correcta',addQuestion:'+ Pregunta',finish:'Terminar lección',check:'Corregir respuestas',passed:'Lección aprobada',failed:'Hace falta 70 % de respuestas correctas. Probá de nuevo.',score:'Correctas',of:'de',cupDone:'¡Curso completo! Excelente trabajo.',progress:'Avance',position:'Orden',remove:'Eliminar',newCourse:'Crear curso',courseTitle:'Nombre del curso',startCourse:'Abrir curso',next:'Siguiente lección',quizHelp:'Marcá la opción correcta. Sin preguntas, la lección se aprueba al leerla. Al editar, volvé a marcar las correctas.',deleteSure:'¿Eliminar esta lección?'}
};
const ct=k=>CW[lang][k]||k;
const courseLessons=id=>(data.lessons||[]).filter(l=>l.course_id===id).sort((a,b)=>a.position-b.position);
const lessonDone=id=>(data.lessonProgress||[]).some(p=>p.lesson_id===id&&p.user_id===data.me.user_id&&p.passed);
function coursePct(id){const all=courseLessons(id);if(!all.length)return 0;return Math.round(all.filter(l=>lessonDone(l.id)).length*100/all.length);}
// Tacita en SVG: el café sube según el avance; al 100 % festeja.
function cupSvg(pct,big=false){
 const level=78-Math.round(pct*0.5); // y del café: 78 vacío → 28 lleno
 return `<div class="cr-cup ${pct>=100?'is-full':''} ${big?'is-big':''}" style="--fill:${pct}" role="img" aria-label="${ct('progress')} ${pct}%">
 <svg viewBox="0 0 120 110" aria-hidden="true"><defs><clipPath id="cupclip"><path d="M22 26h66l-7 54a10 10 0 0 1-10 9H39a10 10 0 0 1-10-9z"/></clipPath><linearGradient id="coffee" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c48a4a"/><stop offset="1" stop-color="#5a3018"/></linearGradient></defs>
 <g class="cr-steam"><path d="M44 18c-4-5 4-8 0-14"/><path d="M56 18c-4-5 4-8 0-14"/><path d="M68 18c-4-5 4-8 0-14"/></g>
 <g class="cr-mug"><path class="cr-handle" d="M88 38h6a12 12 0 0 1 0 24h-9"/><path class="cr-body" d="M22 26h66l-7 54a10 10 0 0 1-10 9H39a10 10 0 0 1-10-9z"/>
 <g clip-path="url(#cupclip)"><g class="cr-liquid"><rect class="cr-coffee" x="10" y="${level}" width="100" height="80" fill="url(#coffee)"/><path class="cr-wave" d="M0 ${level} q15 -5 30 0 t30 0 t30 0 t30 0 t30 0 v6 h-150z" fill="#d9a465"/></g></g>
 <ellipse class="cr-saucer" cx="55" cy="96" rx="44" ry="7"/></g>
 <g class="cr-beans"><ellipse cx="20" cy="60" rx="5" ry="3.5"/><ellipse cx="100" cy="52" rx="5" ry="3.5"/><ellipse cx="30" cy="20" rx="4" ry="3"/><ellipse cx="92" cy="16" rx="4" ry="3"/></g></svg>
 <span class="cr-cup-pct">${pct}%</span></div>`;
}
/* ===== Rutas de formación: cursos en orden, el siguiente se abre al terminar el anterior ===== */
const PW={ru:{paths:'Маршруты обучения',path:'Маршрут',newPath:'Создать маршрут',editPath:'Изменить',pathTitle:'Название маршрута',locked:'Откроется после предыдущего курса',done:'Пройден',current:'Сейчас',courses:'Курсы по порядку',chooseCourses:'Отметьте курсы и задайте порядок (1, 2, 3…)',publishPath:'Опубликовать для команды',removePath:'Удалить маршрут',removeSure:'Удалить этот маршрут? Курсы останутся.',steps:'шагов',completeAll:'Маршрут пройден! Поздравляем.',noPaths:'Маршрутов пока нет.'},
 es:{paths:'Rutas de formación',path:'Ruta',newPath:'Crear ruta',editPath:'Editar',pathTitle:'Nombre de la ruta',locked:'Se abre al terminar el curso anterior',done:'Terminado',current:'Ahora',courses:'Cursos en orden',chooseCourses:'Tildá los cursos y poné el orden (1, 2, 3…)',publishPath:'Publicar para el equipo',removePath:'Eliminar ruta',removeSure:'¿Eliminar esta ruta? Los cursos quedan.',steps:'pasos',completeAll:'¡Ruta completa! Felicitaciones.',noPaths:'Todavía no hay rutas.'}};
const pt=k=>PW[lang][k]||k;
const pathCourses=p=>(p.courses||[]).map(id=>data.materials.find(m=>m.id===id&&!m.trashed)).filter(Boolean);
function pathState(p){const list=pathCourses(p);let open=true;return list.map(m=>{const pct=coursePct(m.id),done=pct>=100,state=done?'done':open?'current':'locked';if(!done)open=false;return {m,pct,state};});}
function pathPct(p){const st=pathState(p);if(!st.length)return 0;return Math.round(st.reduce((a,s)=>a+s.pct,0)/st.length);}
function pathsSection(){
 const manage=can('content');const list=(data.paths||[]).filter(p=>p.published||manage);
 if(!list.length&&!manage)return '';
 return `<section class="pt-section"><div class="pt-head"><h2>${pt('paths')}</h2>${manage?`<button id="new-path">+ ${pt('newPath')}</button>`:''}</div><div class="pt-grid">${list.map((p,i)=>{const st=pathState(p),pct=pathPct(p);return `<button class="pt-card" data-path="${p.id}" style="--i:${i}"><div class="pt-ring" style="--p:${pct}"><span>${pct}%</span></div><div class="pt-body"><span class="tag">${t(p.area)} · ${st.length} ${pt('steps')}${!p.published?' · '+t('draft'):''}</span><h3>${esc(p.title)}</h3><div class="pt-chain">${st.map(s=>`<i class="pt-dot ${s.state}" title="${esc(s.m.title)}"></i>`).join('<b></b>')}</div></div></button>`;}).join('')||`<p class="empty">${pt('noPaths')}</p>`}</div></section>`;
}
function openPath(id){
 const p=(data.paths||[]).find(x=>x.id===id);if(!p)return;const st=pathState(p),pct=pathPct(p),manage=can('content');
 show(`<div class="cr-course-head"><div class="pt-ring big" style="--p:${pct}"><span>${pct}%</span></div><div><p class="eyebrow">${pt('path')}</p><h2>${esc(p.title)}</h2><p class="muted">${pct>=100?pt('completeAll'):esc(p.body||'')}</p></div></div>
 <ol class="pt-steps">${st.map((s,i)=>`<li class="${s.state}" style="--i:${i}"><button ${s.state==='locked'?'disabled':''} data-step="${s.m.id}"><span class="pt-num">${s.state==='done'?'✓':s.state==='locked'?'🔒':i+1}</span><span class="pt-step-text"><strong>${esc(s.m.title)}</strong><small>${s.state==='done'?pt('done'):s.state==='locked'?pt('locked'):pt('current')+' · '+s.pct+'%'}</small></span></button></li>`).join('')}</ol>
 ${pct>=100&&!lead()?`<button class="primary cc-get" data-cert="${p.id}">🏅 ${ccT('get')}</button> `:''}${manage?`<button id="edit-path">${pt('editPath')}</button>`:''}`);
 dialog.querySelector('.cc-get')?.addEventListener('click',e=>showCertificate(e.currentTarget.dataset.cert));
 dialog.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>openCourse(b.dataset.step));
 dialog.querySelector('#edit-path')?.addEventListener('click',()=>pathEditor(p.id));
}
function pathEditor(id){
 const p=id?(data.paths||[]).find(x=>x.id===id):null;const order=new Map((p?.courses||[]).map((c,i)=>[c,i+1]));
 const courses=data.materials.filter(m=>m.kind==='courses'&&!m.trashed);
 show(`<h2>${p?pt('editPath'):pt('newPath')}</h2><form class="access-form">${field('title',pt('pathTitle'),'text',p?.title||'')}
 <label class="field">${t('area')}${select('area',(lead()||data.me.area==='all'?['all','bar','kitchen']:[data.me.area]).map(k=>[k,t(k)]),p?.area||(lead()?'all':data.me.area))}</label>
 <label class="field">${t('body')}<textarea name="body" rows="2" maxlength="2000">${esc(p?.body||'')}</textarea></label>
 <p class="composer-note">${pt('chooseCourses')}</p><div class="pt-pick">${courses.map(m=>`<label class="pt-pick-row"><input type="checkbox" name="c" value="${m.id}" ${order.has(m.id)?'checked':''}><span>${esc(m.title)}</span><input type="number" min="1" max="30" name="o_${m.id}" value="${order.get(m.id)||''}" placeholder="#"></label>`).join('')||`<p class="empty">${t('noCourse')}</p>`}</div>
 <label class="permission-option"><input type="checkbox" name="published" ${p?.published?'checked':''}>${pt('publishPath')}</label>
 <p role="status"></p><button class="primary">${t('save')}</button>${p?` <button type="button" class="textbutton" id="del-path">${pt('removePath')}</button>`:''}</form>`);
 const form=dialog.querySelector('form');
 form.querySelectorAll('[name=c]').forEach(cb=>cb.onchange=()=>{const o=form.elements['o_'+cb.value];if(cb.checked&&!o.value)o.value=form.querySelectorAll('[name=c]:checked').length;if(!cb.checked)o.value='';});
 form.querySelector('#del-path')?.addEventListener('click',async()=>{if(!confirm(pt('removeSure')))return;const r=await sb.rpc('coffee_delete_path',{path_id:p.id});if(r.error){form.querySelector('[role=status]').textContent=t('error');return;}dialog.close();await load(true);});
 form.onsubmit=async e=>{e.preventDefault();const status=form.querySelector('[role=status]');
  const chosen=[...form.querySelectorAll('[name=c]:checked')].map(cb=>({id:cb.value,o:Number(form.elements['o_'+cb.value].value)||99})).sort((a,b)=>a.o-b.o).map(x=>x.id);
  const r=await sb.rpc('coffee_save_path',{path_id:p?.id||null,path_title:form.elements.title.value,path_body:form.elements.body.value,path_area:form.elements.area.value,path_published:form.elements.published.checked,path_courses:chosen});
  if(r.error){status.textContent=t('error');return;}await load(true);openPath(r.data);};
}
function coursesView(){
 const manage=can('content');const rows=data.materials.filter(m=>m.kind==='courses'&&!m.trashed&&(m.published||manage));
 return heading(t('courses'))+pathsSection()+(manage?`<button class="primary" id="new-course">+ ${ct('newCourse')}</button>`:'')+
 `<div class="cr-course-grid">${rows.map((m,i)=>{const pct=coursePct(m.id),n=courseLessons(m.id).length;const lk=courseLocked(m.id);return `<article class="cr-course ${lk?'locked':''}" style="--i:${i}"><button class="cr-course-open" ${lk?`disabled title="${MW.locked}"`:`data-course="${m.id}"`}>${lk?`<span class="cr-lock">🔒 ${MW.lockedShort}</span>`:''}${cupSvg(pct)}<div class="cr-course-text"><span class="tag">${n} ${ct('lessons').toLowerCase()}${!m.published?' · '+t('draft'):''}</span><h2>${esc(m.title)}</h2><div class="cr-bar"><span style="width:${pct}%"></span></div></div></button></article>`;}).join('')||`<div class="notice"><p>${t('noCourse')}</p></div>`}</div>`;
}
function celebrate(target){
 const cup=target.querySelector('.cr-cup');if(!cup)return;cup.classList.remove('cheer');void cup.offsetWidth;cup.classList.add('cheer');
 try{navigator.vibrate?.([30,40,60]);}catch{}
}
function openCourse(id,justFinished){
 const m=data.materials.find(x=>x.id===id);if(!m)return;if(courseLocked(id)){feedback(MW.locked);return;}const list=courseLessons(id),pct=coursePct(id),manage=can('content');
 show(`<div class="cr-course-head">${cupSvg(pct,true)}<div><p class="eyebrow">${t('courses')}</p><h2>${esc(m.title)}</h2><p class="muted">${pct>=100?ct('cupDone'):ct('progress')+' · '+pct+'%'}</p></div></div>
 ${m.body?`<p class="material-document">${esc(m.body)}</p>`:''}
 <ol class="cr-lessons">${list.map((l,i)=>`<li class="${lessonDone(l.id)?'done':''}" style="--i:${i}"><button data-lesson="${l.id}"><span class="cr-num">${lessonDone(l.id)?'✓':i+1}</span><span>${esc(l.title)}</span></button>${manage?`<button class="textbutton" data-edit-lesson="${l.id}">${ct('editLesson')}</button>`:''}</li>`).join('')||`<li class="empty">${ct('noLessons')}</li>`}</ol>
 ${manage?`<button class="primary" id="add-lesson">+ ${ct('addLesson')}</button>${!m.published?` <button id="publish-course">${t('publish')}</button>`:''}`:''}<p role="status"></p>`);
 dialog.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>openLesson(b.dataset.lesson));
 dialog.querySelectorAll('[data-edit-lesson]').forEach(b=>b.onclick=()=>lessonEditor(id,b.dataset.editLesson));
 dialog.querySelector('#add-lesson')?.addEventListener('click',()=>lessonEditor(id));
 dialog.querySelector('#publish-course')?.addEventListener('click',async()=>{await action('/materials/update',{id,published:true}).catch(()=>{});openCourse(id);});
 if(justFinished&&pct>=100)setTimeout(()=>celebrate(dialog),250);
}
async function openLesson(id){
 const l=(data.lessons||[]).find(x=>x.id===id);if(!l)return;const qs=Array.isArray(l.questions)?l.questions:[];
 show(`<p class="eyebrow">${ct('lesson')} ${l.position}</p><h2>${esc(l.title)}</h2><div id="material-media"></div><div class="material-document cr-lesson-body">${esc(l.body)}</div>
 <form id="quiz" class="cr-quiz">${qs.map((q,i)=>`<fieldset style="--i:${i}"><legend>${i+1}. ${esc(q.q)}</legend>${(q.options||[]).map((o,j)=>`<label class="cr-option"><input type="radio" name="q${i}" value="${j}" required><span>${esc(o)}</span></label>`).join('')}</fieldset>`).join('')}
 <p role="status"></p><button class="primary">${qs.length?ct('check'):ct('finish')}</button></form>`);
 if(l.object_path)try{const url=await blobFor(l.object_path);const holder=dialog.querySelector('#material-media');if(holder){if(/\.(mp4|webm|mov)$/i.test(l.object_path)){const v=document.createElement('video');v.src=url;v.controls=true;v.playsInline=true;v.className='material-video-preview';holder.append(v);}else{const img=document.createElement('img');img.src=url;img.alt=l.title;img.className='material-image-preview';holder.append(img);}}}catch{}
 const form=dialog.querySelector('#quiz');
 form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;
  const given=qs.map((_,i)=>Number(form.elements['q'+i]?.value??-1));
  const before=coursePct(l.course_id);
  const result=await sb.rpc('coffee_complete_lesson',{lesson_id:l.id,given});
  if(result.error){form.querySelector('[role=status]').textContent=t('error');button.disabled=false;return;}
  const r=result.data;const status=form.querySelector('[role=status]');
  status.textContent=(r.total?`${ct('score')}: ${r.score} ${ct('of')} ${r.total}. `:'')+(r.passed?ct('passed'):ct('failed'));
  status.className=r.passed?'cr-ok':'cr-bad';
  if(r.passed&&!lessonDone(l.id))grainToast(10+(r.total>0&&r.score===r.total?5:0));
  if(!r.passed){button.disabled=false;form.classList.remove('shake');void form.offsetWidth;form.classList.add('shake');return;}
  await load(true);const after=coursePct(l.course_id);
  setTimeout(()=>openCourse(l.course_id,before<100&&after>=100),700);
 };
}
function lessonEditor(courseId,lessonId){
 const l=lessonId?(data.lessons||[]).find(x=>x.id===lessonId):null;const count=courseLessons(courseId).length;
 const qRow=(q={q:'',options:['','','']},i)=>`<fieldset class="cr-q-edit"><legend>${ct('question')} ${i+1}</legend><input name="qq" value="${esc(q.q)}" placeholder="${ct('question')}" maxlength="300">${[0,1,2,3].map(j=>`<label class="cr-opt-edit"><input type="radio" name="ok${i}" value="${j}" ${j===0?'checked':''}><input name="o${i}" value="${esc((q.options||[])[j]||'')}" placeholder="${ct('option')} ${j+1}" maxlength="200"></label>`).join('')}</fieldset>`;
 const qs=l&&Array.isArray(l.questions)?l.questions:[];
 show(`<h2>${l?ct('editLesson'):ct('addLesson')}</h2><form class="access-form" id="lesson-form">${field('title',t('title'),'text',l?.title||'')}
 <label class="field">${ct('position')}<input name="position" type="number" min="1" value="${l?.position||count+1}" required></label>
 <label class="field">${t('body')}<textarea name="body" rows="6" maxlength="50000">${esc(l?.body||'')}</textarea></label>
 <label class="field">${t('file')}<input type="file" name="file" accept=".png,.jpg,.jpeg,.webp,.mp4,.webm,.mov"></label>
 <p class="composer-note">${ct('quizHelp')}</p><div id="q-list">${qs.map(qRow).join('')}</div><button type="button" id="add-q">${ct('addQuestion')}</button>
 <p role="status"></p><button class="primary">${t('save')}</button>${l?` <button type="button" class="textbutton" id="del-lesson">${ct('remove')}</button>`:''}</form>`);
 const form=dialog.querySelector('form'),list=form.querySelector('#q-list');
 form.querySelector('#add-q').onclick=()=>{const n=list.querySelectorAll('fieldset').length;if(n>=20)return;list.insertAdjacentHTML('beforeend',qRow(undefined,n));};
 form.querySelector('#del-lesson')?.addEventListener('click',async()=>{if(!confirm(ct('deleteSure')))return;const r=await sb.rpc('coffee_delete_lesson',{lesson_id:l.id});if(r.error){form.querySelector('[role=status]').textContent=t('error');return;}await load(true);openCourse(courseId);});
 form.onsubmit=async e=>{e.preventDefault();const status=form.querySelector('[role=status]'),button=form.querySelector('.primary');button.disabled=true;
  try{
   const questions=[],answers=[];
   list.querySelectorAll('fieldset').forEach((fs,i)=>{const q=fs.querySelector('[name=qq]').value.trim();const opts=[...fs.querySelectorAll(`[name=o${i}]`)].map(x=>x.value.trim());const okIndex=Number(fs.querySelector(`[name=ok${i}]:checked`)?.value||0);
    if(!q)return;const kept=[];let newOk=0;opts.forEach((o,j)=>{if(o){if(j===okIndex)newOk=kept.length;kept.push(o);}});if(kept.length<2)throw new Error(ct('option')+' ×2');questions.push({q,options:kept});answers.push(newOk);});
   let path=null;const file=form.elements.file.files[0];
   if(file){if(file.size>20*1024*1024)throw new Error('20 MB');path='lessons/'+courseId+'/'+crypto.randomUUID()+'.'+file.name.split('.').pop().toLowerCase();const up=await sb.storage.from('coffee-private').upload(path,file);if(up.error)throw up.error;}
   const r=await sb.rpc('coffee_save_lesson',{lesson_id:l?.id||null,course:courseId,lesson_position:Number(form.elements.position.value)||1,lesson_title:form.elements.title.value,lesson_body:form.elements.body.value,lesson_file:path,lesson_questions:questions,lesson_answers:answers});
   if(r.error)throw r.error;await load(true);openCourse(courseId);
  }catch(error){status.textContent=error.message||t('error');button.disabled=false;}
 };
}
function newCourse(){
 show(`<h2>${ct('newCourse')}</h2><form class="access-form">${field('title',ct('courseTitle'))}<label class="field">${t('area')}${select('area',(lead()||data.me.area==='all'?['all','bar','kitchen']:[data.me.area]).map(k=>[k,t(k)]),lead()?'all':data.me.area)}</label><label class="field">${t('body')}<textarea name="body" rows="3" maxlength="2000"></textarea></label><p role="status"></p><button class="primary">${t('save')}</button></form>`);
 const form=dialog.querySelector('form');form.onsubmit=async e=>{e.preventDefault();try{const m=await api('/materials',{title:form.elements.title.value,kind:'courses',area:form.elements.area.value,body:form.elements.body.value});await load(true);openCourse(m.id);}catch(error){form.querySelector('[role=status]').textContent=error.message;}};
}
/* ===== Menú hamburguesa: todas las secciones a las que la persona tiene acceso ===== */
function drawerItems(){
 const all=['home','news','courses','recipes','gallery','tasks','messages'];
 if(lead())all.push('people','materials','reports','settings');else{if(can('content'))all.push('materials');if(can('reports'))all.push('reports');}
 all.push('profile');return all;
}
function drawerHtml(){
 const extra={settings:'<path d="M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',profile:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>'};
 const ic=k=>extra[k]?`<svg class="lv-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${extra[k]}</svg>`:icon(k);
 return `<div class="lv-drawer-backdrop" id="drawer-backdrop" hidden></div><aside class="lv-drawer" id="drawer" aria-hidden="true"><div class="lv-drawer-head"><div><img class="lv-drawer-logo" src="./assets/logo-oro.svg" alt="КОФЕ РЕПАБЛИК"><small>${esc(data.me.display_name)}</small></div><button class="lv-drawer-close" id="drawer-close" aria-label="${t('cancel')}">×</button></div><div class="lv-drawer-nav" role="navigation">${drawerItems().map((k,i)=>`<a href="#${k}" style="--i:${i}" ${page()===k?'class="active" aria-current="page"':''}><span class="lv-drawer-ic">${ic(k)}</span>${t(k)}</a>`).join('')}</div><button class="lv-drawer-out" id="drawer-logout">${t('logout')}</button></aside>`;
}
function bindDrawer(){
 const drawer=document.querySelector('#drawer'),back=document.querySelector('#drawer-backdrop'),btn=document.querySelector('#burger');if(!drawer||!btn)return;
 const set=open=>{document.body.classList.toggle('lv-drawer-open',open);drawer.setAttribute('aria-hidden',String(!open));btn.setAttribute('aria-expanded',String(open));back.hidden=!open;if(open)drawer.querySelector('a.active,a')?.focus({preventScroll:true});};
 btn.onclick=()=>set(!document.body.classList.contains('lv-drawer-open'));
 back.onclick=()=>set(false);document.querySelector('#drawer-close').onclick=()=>set(false);
 drawer.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>set(false)));
 document.querySelector('#drawer-logout').onclick=async()=>{set(false);await sb.auth.signOut({scope:'local'});clear();};
 document.onkeydown=e=>{if(e.key==='Escape'&&document.body.classList.contains('lv-drawer-open'))set(false);};
 document.body.classList.remove('lv-drawer-open');
}
/* ===== Tablero de resultados para Dirección ===== */
const RW={ru:{kTeam:'В команде',kCourses:'Курсов пройдено',kScore:'Средний балл тестов',kTasks:'Задач в работе',people:'Сотрудники',course:'Курсы',progress:'Прогресс',score:'Тесты',last:'Активность',tasks:'Задачи',late:'Отстаёт',ok:'В норме',star:'Лидер',never:'ещё не начинал',days:'дн. назад',today:'сегодня',all:'Все отделы',finished:'прошли',of:'из',empty:'Пока нет данных: появятся, когда команда начнёт проходить курсы.',sort:'Сортировать'},
 es:{kTeam:'En el equipo',kCourses:'Cursos terminados',kScore:'Nota promedio de tests',kTasks:'Tareas pendientes',people:'Empleados',course:'Cursos',progress:'Avance',score:'Tests',last:'Actividad',tasks:'Tareas',late:'Atrasado',ok:'Al día',star:'Destacado',never:'todavía no empezó',days:'días',today:'hoy',all:'Todas las áreas',finished:'terminaron',of:'de',empty:'Todavía no hay datos: aparecen cuando el equipo empiece los cursos.',sort:'Ordenar'}};
const rt=k=>RW[lang][k]||k;
let reportArea='all',reportSort='progress';
function personStats(p){
 const courses=data.materials.filter(m=>m.kind==='courses'&&m.published&&!m.trashed);
 const mine=(data.lessonProgress||[]).filter(x=>x.user_id===p.user_id);
 const lessonsOf=id=>(data.lessons||[]).filter(l=>l.course_id===id);
 const passedIds=new Set(mine.filter(x=>x.passed).map(x=>x.lesson_id));
 const finished=courses.filter(c=>{const ls=lessonsOf(c.id);return ls.length&&ls.every(l=>passedIds.has(l.id));}).length;
 const totalLessons=courses.reduce((a,c)=>a+lessonsOf(c.id).length,0);
 const pct=totalLessons?Math.round(passedIds.size*100/totalLessons):0;
 const graded=mine.filter(x=>x.total>0),score=graded.length?Math.round(graded.reduce((a,x)=>a+x.score/x.total,0)*100/graded.length):null;
 const times=mine.map(x=>new Date(x.completed_at).getTime()).filter(Boolean);const last=times.length?Math.max(...times):null;
 const tasks=data.tasks.filter(x=>x.user_id===p.user_id),open=tasks.filter(x=>!x.done).length;
 const idle=last===null?Infinity:(Date.now()-last)/864e5;
 const status=(totalLessons&&pct<100&&idle>7)||open>3?'late':pct>=80&&(score??100)>=85?'star':'ok';
 return {finished,courses:courses.length,pct,score,last,idle,tasks:tasks.length,open,status};
}
function reportsView(){
 const people=data.people.filter(p=>p.active&&p.user_id!==data.me.user_id&&(reportArea==='all'||p.area===reportArea||p.area==='all'));
 const rows=people.map(p=>({p,s:personStats(p)}));
 const sorters={progress:(a,b)=>b.s.pct-a.s.pct,score:(a,b)=>(b.s.score??-1)-(a.s.score??-1),late:(a,b)=>(a.s.status==='late'?0:1)-(b.s.status==='late'?0:1)||b.s.idle-a.s.idle,name:(a,b)=>a.p.display_name.localeCompare(b.p.display_name)};
 rows.sort(sorters[reportSort]||sorters.progress);
 const scored=rows.filter(r=>r.s.score!==null),avg=scored.length?Math.round(scored.reduce((a,r)=>a+r.s.score,0)/scored.length):null;
 const kpis=[[rt('kTeam'),rows.length],[rt('kCourses'),rows.reduce((a,r)=>a+r.s.finished,0)],[rt('kScore'),avg===null?'—':avg+'%'],[rt('kTasks'),rows.reduce((a,r)=>a+r.s.open,0)]];
 const lastTxt=s=>s.last===null?rt('never'):s.idle<1?rt('today'):Math.floor(s.idle)+' '+rt('days');
 const courses=data.materials.filter(m=>m.kind==='courses'&&m.published&&!m.trashed);
 const courseRows=courses.map(c=>{const ls=(data.lessons||[]).filter(l=>l.course_id===c.id);const done=rows.filter(r=>ls.length&&ls.every(l=>(data.lessonProgress||[]).some(x=>x.user_id===r.p.user_id&&x.lesson_id===l.id&&x.passed))).length;return {c,done,pct:rows.length?Math.round(done*100/rows.length):0};});
 return heading(t('reports'))+`<div class="rp-filters">${select('rp-area',[['all',rt('all')],['bar',t('bar')],['kitchen',t('kitchen')]],reportArea)}<label class="rp-sort">${rt('sort')} ${select('rp-sort',[['progress',rt('progress')],['score',rt('score')],['late',rt('late')],['name',t('name')]],reportSort)}</label></div>
 <div class="rp-kpis">${kpis.map(([k,v],i)=>`<div class="rp-kpi" style="--i:${i}"><strong>${v}</strong><small>${k}</small></div>`).join('')}</div>
 <h2 class="rp-title">${rt('people')}</h2>${rows.length?`<div class="rp-people">${rows.map((r,i)=>`<article class="rp-person ${r.s.status}" style="--i:${i}">${avatar(r.p)}<div class="rp-main"><div class="rp-name"><strong>${esc(r.p.display_name)}</strong><span class="rp-badge ${r.s.status}">${rt(r.s.status)}</span></div><div class="rp-bar"><span style="--w:${r.s.pct}%"></span></div><div class="rp-meta"><span>${rt('progress')} <b>${r.s.pct}%</b></span><span>${rt('course')} <b>${r.s.finished}/${r.s.courses}</b></span><span>${rt('score')} <b>${r.s.score===null?'—':r.s.score+'%'}</b></span><span>${rt('tasks')} <b>${r.s.tasks-r.s.open}/${r.s.tasks}</b></span><span>${rt('last')} <b>${lastTxt(r.s)}</b></span></div></div></article>`).join('')}</div>`:`<div class="notice"><p>${rt('empty')}</p></div>`}
 ${courseRows.length?`<h2 class="rp-title">${rt('course')}</h2><div class="rp-courses">${courseRows.map((x,i)=>`<div class="rp-course" style="--i:${i}"><span>${esc(x.c.title)}</span><div class="rp-bar"><span style="--w:${x.pct}%"></span></div><b>${x.done} ${rt('of')} ${rows.length}</b></div>`).join('')}</div>`:''}`;
}
function view(){
 switch(page()){
 case 'home':return homeView();case 'profile':return profileView();case 'gallery':return materialsView('gallery');case 'courses':return coursesView();case 'recipes':return materialsView('recipes');case 'materials':return can('content')?materialsView():homeView();
 case 'people':return lead()?heading(t('people'))+`<button id="new-person" class="primary">+ ${t('newPerson')}</button> <button id="onb-plan">🧭 ${OW.editPlan}</button><div class="grid" style="margin-top:24px">${peopleCards()}</div><div class="sectionhead"><h2>${t('pending')}</h2></div><div class="list">${data.pending.map(p=>`<div class="task"><span><strong>${esc(p.display_name)}</strong><br><small>${esc(p.email)} · ${t(p.role)}</small></span></div>`).join('')||`<p class="empty">${t('empty')}</p>`}</div>`:homeView();
 case 'news':return newsView();case 'tasks':return tasksView();case 'messages':return messagesView();
 case 'reports':return can('reports')?reportsView():homeView();
 case 'settings':return lead()?heading(t('settings'))+`<form id="settings-form" class="notice">${field('whatsapp',t('whatsapp'),'tel',data.settings.whatsapp).replace(' required','')}<button class="primary">${t('save')}</button></form>`+storageHtml()+certEditorHtml()+backupHtml():homeView();default:return homeView();
 }
}
function render(){
 document.documentElement.lang=lang;document.documentElement.dataset.theme=theme;document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='light'?'#fffaf2':'#17110e');
 // Al abrir la app se muestra el vaso hasta saber si hay sesión guardada; nunca el formulario de entrada de golpe.
 if(booting){root.innerHTML=`<section class="private-login lv-splash"><img src="./assets/vaso.webp" alt="КОФЕ РЕПАБЛИК"><p>КОФЕ РЕПАБЛИК</p></section>`;return;}
 if(!session){renderLogin();return;}
 if(!data){root.innerHTML=`<section class="private-login"><img src="./assets/vaso.webp" alt="КОФЕ РЕПАБЛИК"><p>${loadFailed?'':t('loading')}</p><p id="private-status" role="status">${esc(notice)}</p>${loadFailed?`<button id="load-retry" class="primary">${lang==='ru'?'Повторить':'Reintentar'}</button>`:''}</section>`;root.querySelector('#load-retry')?.addEventListener('click',()=>load());return;}
 const menu=lead()?['home','news','people','courses','messages','reports']:['home','news','courses','tasks','messages'];
 root.innerHTML=`<div class="shell"><aside class="sidebar"><a href="#home" class="brand lv-brand"><img src="./assets/logo-oro.svg" alt="КОФЕ РЕПАБЛИК"><small>${t('team')}</small></a><nav>${menu.map(k=>`<a href="#${k}" ${page()===k?'class="active" aria-current="page"':''}><span class="navicon">${icon(k)}</span>${t(k)}</a>`).join('')}</nav><div class="sidefoot"><strong>COFFEE REPUBLIC</strong><br>${esc(data.me.display_name)}<br>${t(data.me.role)}</div></aside><main class="main"><header class="topbar"><button id="burger" class="lv-burger" aria-label="Меню" aria-expanded="false" aria-controls="drawer"><span></span><span></span><span></span></button><span class="muted">КОФЕ РЕПАБЛИК / ${t(page())}</span><a href="#home" class="mobilebrand lv-brand-m"><img src="./assets/logo-oro.svg" alt="КОФЕ РЕПАБЛИК"></a><div class="tools"><button id="theme">${t(theme==='dark'?'light':'dark')}</button><a class="action-link" href="#profile">${esc(data.me.display_name)}</a><button id="logout">${t('logout')}</button></div></header><div class="page-navigation"><div><button id="page-back">← ${t('back')}</button><a class="nav-home" href="#home">⌂ ${t('start')}</a><a class="nav-home" href="#gallery">▧ ${t('gallery')}</a></div>${lead()?`<a class="nav-home" href="#settings">${t('settings')}</a>`:''}</div><p id="private-status" class="access-status" role="status">${esc(notice)}</p>${view()}${data.settings.whatsapp?`<section class="notice contact-card"><a class="action-link" href="https://wa.me/${data.settings.whatsapp.replace(/\D/g,'')}" target="_blank" rel="noopener">${t('contact')}</a></section>`:''}</main></div>`;
 root.insertAdjacentHTML('beforeend',drawerHtml());bind();bindDrawer();hydrate();
}
function renderLogin(){
 root.innerHTML=`<main class="private-login"><section class="private-login-brand"><img src="./assets/vaso.webp" alt="КОФЕ РЕПАБЛИК"><p class="eyebrow">КОФЕ РЕПАБЛИК</p><h1>${t('loginTitle')}</h1><p>${t('loginText')}</p></section><section class="private-login-card"><p class="eyebrow">${t('privateAccess')}</p><form id="login-form">${field('email',t('email'),'email',email)}${codeRequested?field('code',t('code'),'text'):''}<p id="private-status" role="status">${esc(notice||loginStatus())}</p><button class="primary" ${!loginReady?'disabled':''}>${t(codeRequested?'verify':'enter')}</button></form><p class="composer-note">${t('requestOnly')}</p></section></main>`;
 root.querySelector('#login-form').onsubmit=async e=>{e.preventDefault();const form=e.target;email=form.elements.email.value.trim().toLowerCase();const button=form.querySelector('button');button.disabled=true;try{if(!codeRequested){await api('/auth/request',{email});codeRequested=true;notice=t('codeSent');renderLogin();}else{const result=await api('/auth/verify',{email,token:form.elements.code.value.trim()});const authenticated=await sb.auth.setSession(result.session);if(authenticated.error)throw authenticated.error;session=authenticated.data.session;notice='';render();await load();}}catch(error){feedback(error.message);button.disabled=false;}};
}
// La entrada depende de esta consulta: si no llega, se avisa y se insiste (antes el botón quedaba apagado sin explicación).
async function checkLogin(){
 for(;!loginReady;await new Promise(r=>setTimeout(r,5000))){
  try{loginReady=(await api('/auth/status')).ready;loginOffline=false;if(!loginReady){loginSeen=true;}}catch{loginOffline=true;}
  if(session)continue;
  const button=root.querySelector('#login-form .primary');if(!button)continue;
  if(loginReady)button.disabled=false;
  if(!notice)root.querySelector('#private-status').textContent=loginStatus();
  if(loginSeen&&!loginReady)return;
 }
}
const loginStatus=()=>loginReady?'':loginOffline?(lang==='ru'?'Нет связи с сервером. Пробуем снова…':'Sin conexión con el servidor. Reintentando…'):loginSeen?t('setup'):(lang==='ru'?'Подключаемся…':'Conectando…');
async function action(path,body){try{await api(path,body);if(dialog.open)dialog.close();notice=t('saved');await load();}catch(error){const target=dialog.open?dialog.querySelector('[role=status]'):null;if(target)target.textContent=error.message;else feedback(error.message);throw error;}}
async function blobFor(path){if(media.has(path))return media.get(path);const result=await sb.storage.from('coffee-private').download(path);if(result.error)throw result.error;const url=window.URL.createObjectURL(result.data);media.set(path,url);return url;}
async function hydrate(){for(const img of document.querySelectorAll('[data-image]'))try{img.src=await blobFor(img.dataset.image);}catch{img.alt=t('error');}for(const holder of document.querySelectorAll('[data-avatar]'))try{const img=document.createElement('img');img.src=await blobFor(holder.dataset.avatar);img.alt=t('photo');img.className='employee-photo';holder.replaceChildren(img);}catch{}}
async function download(id){const item=data.materials.find(m=>m.id===id);if(!item?.object_path)return;try{const link=document.createElement('a');link.href=await blobFor(item.object_path);link.download=item.filename||item.title;link.click();}catch{feedback(t('error'));}}
async function openMaterial(id){
 const m=data.materials.find(m=>m.id===id);if(!m)return;
 show(`<p class="eyebrow">${materialNames[lang][m.kind]}</p><h2>${esc(m.title)}</h2><div id="material-media"></div><p class="material-document">${esc(m.body)}</p><p role="status"></p>${m.object_path?`<button id="download-current">${t('download')}</button>`:''}${m.published?`<button id="read-current" class="primary">${t(data.progress.some(p=>p.user_id===data.me.user_id&&p.material_id===m.id)?'done':'markRead')}</button>`:can('content')?`<button id="publish-current" class="primary">${t('publish')}</button>`:''}`);
 dialog.querySelector('#download-current')?.addEventListener('click',()=>download(id));dialog.querySelector('#read-current')?.addEventListener('click',()=>action('/progress',{id}));dialog.querySelector('#publish-current')?.addEventListener('click',()=>action('/materials/update',{id,published:true}));
 if(m.object_path)try{const url=await blobFor(m.object_path);const holder=dialog.querySelector('#material-media');if(!holder)return;if(/\.(png|jpe?g|webp)$/i.test(m.filename||'')){const img=document.createElement('img');img.src=url;img.alt=m.title;img.className='material-image-preview';holder.append(img);}else if(/\.(mp4|webm|mov)$/i.test(m.filename||'')){const video=document.createElement('video');video.src=url;video.controls=true;video.playsInline=true;video.className='material-video-preview';holder.append(video);dialog.addEventListener('close',()=>video.pause(),{once:true});}}catch{dialog.querySelector('[role=status]').textContent=t('error');}
}
function accessFields(record){return `<label class="field">${t('role')}${select('role',['employee','head','administrator',...(record.user_id?['director']:[])].map(k=>[k,k==='director'?t('full'):t(k)]),record.role)}</label><label class="field">${t('area')}${select('area',['own','bar','kitchen','all'].map(k=>[k,t(k)]),record.area)}</label><details class="permission-details"><summary>${t('permissions')}</summary>${caps.map((key,i)=>`<label class="permission-option"><input name="permission" type="checkbox" value="${key}" ${(record.permissions||[]).includes(key)?'checked':''}>${t('permissionNames')[i]}</label>`).join('')}</details>`;}
function bindAccess(form){const adjust=()=>{const area=form.elements.area.value;form.querySelectorAll('[name=permission]').forEach(input=>{input.disabled=area!=='all'&&['privateThreads','accounts','settings'].includes(input.value);if(input.disabled)input.checked=false;});};form.elements.role.onchange=()=>{const preset=defaults[form.elements.role.value];form.elements.area.value=preset.area;form.querySelectorAll('[name=permission]').forEach(input=>input.checked=preset.permissions.includes(input.value));adjust();};form.elements.area.onchange=adjust;adjust();}
function readAccess(form){return {role:form.elements.role.value,area:form.elements.area.value,permissions:[...form.querySelectorAll('[name=permission]:checked')].map(i=>i.value)};}
function editAccess(id){const member=person(id);show(`<h2>${t('access')} · ${esc(member.display_name)}</h2><form id="permissions-form" class="access-form">${accessFields(member)}<p role="status"></p><button class="primary">${t('save')}</button></form>`);const form=dialog.querySelector('form');bindAccess(form);form.onsubmit=e=>{e.preventDefault();action('/accounts/access',{user_id:id,...readAccess(form)}).catch(()=>{});};}
function createPerson(){show(`<h2>${t('newPerson')}</h2><form id="person-form" class="access-form">${field('display_name',t('name'))}${field('email',t('email'),'email')}${accessFields({role:'employee',...defaults.employee})}<p role="status"></p><button class="primary">${t('save')}</button></form>`);const form=dialog.querySelector('form');bindAccess(form);form.onsubmit=async e=>{e.preventDefault();try{await action('/accounts',{display_name:form.elements.display_name.value,email:form.elements.email.value,...readAccess(form)});feedback(t('accountCreated'));}catch{}};}
function uploadDialog(){show(`<h2>${t('upload')}</h2><form id="upload-form" class="access-form"><label class="field">${t('materials')}${select('kind',Object.entries(materialNames[lang]),['gallery','courses','recipes'].includes(page())?page():'rules')}</label>${field('title',t('title'))}<label class="field">${t('area')}${select('area',(lead()||data.me.area==='all'?['all','bar','kitchen']:[data.me.area]).map(k=>[k,t(k)]),lead()?'all':data.me.area)}</label><label class="field">${t('file')}<input type="file" name="file" accept=".docx,.doc,.pdf,.txt,.md,.png,.jpg,.jpeg,.webp,.mp4,.webm,.mov"></label><p class="composer-note">${t('uploadHelp')}</p><label class="field">${t('body')}<textarea name="body" rows="5" maxlength="200000"></textarea></label><label class="permission-option"><input type="checkbox" name="published" checked>${t('publish')}</label><p role="status"></p><button class="primary">${t('save')}</button></form>`);const form=dialog.querySelector('form');form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;try{const file=form.elements.file.files[0];if(file&&file.size>20*1024*1024)throw new Error('Максимум 20 МБ.');const body=form.elements.body.value||(file&&/\.(txt|md)$/i.test(file.name)?await file.text():'');const material=await api('/materials',{title:form.elements.title.value,kind:form.elements.kind.value,area:form.elements.area.value,body,filename:file?.name});if(file){const result=await sb.storage.from('coffee-private').upload(material.object_path,file,{contentType:file.type||(/\.docx$/i.test(file.name)?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'text/plain')});if(result.error)throw result.error;}await action('/materials/update',{id:material.id,published:form.elements.published.checked});}catch(error){form.querySelector('[role=status]').textContent=error.message;button.disabled=false;}};}
function createTask(){show(`<h2>${t('newTask')}</h2><form class="access-form">${field('title',t('taskTitle'))}<label class="field">${t('selectPerson')}${select('user_id',data.people.filter(p=>p.active).map(p=>[p.user_id,p.display_name]),'')}</label><p role="status"></p><button class="primary">${t('save')}</button></form>`);const form=dialog.querySelector('form');form.onsubmit=e=>{e.preventDefault();action('/tasks',{title:form.elements.title.value,user_id:form.elements.user_id.value}).catch(()=>{});};}
function bind(){
 document.querySelector('#theme').onclick=()=>{theme=theme==='dark'?'light':'dark';localStorage.setItem('coffee-theme-2',theme);render();};
 document.querySelector('#language')?.addEventListener('click',()=>{if(!data.me.spanish_enabled)return;lang=lang==='ru'?'es':'ru';localStorage.setItem('coffee-language',lang);render();});
 document.querySelector('#logout').onclick=async()=>{await sb.auth.signOut({scope:'local'});clear();};
 document.querySelector('#page-back').onclick=()=>{if(trail.length>1){trail.pop();location.hash=trail.pop()||'home';}else location.hash='home';};
 document.querySelector('#new-person')?.addEventListener('click',createPerson);document.querySelector('#upload')?.addEventListener('click',uploadDialog);document.querySelector('#new-task')?.addEventListener('click',createTask);
 document.querySelector('#new-course')?.addEventListener('click',newCourse);
 bindCertEditor();
 document.querySelectorAll('[data-task-del]').forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();deleteTask(b.dataset.taskDel);});
 document.querySelectorAll('[data-msg-del]').forEach(b=>b.onclick=()=>deleteMessage(b.dataset.msgDel));
 document.querySelector('#st-purge')?.addEventListener('click',e=>purgeTrash(e.currentTarget));
 document.querySelector('#bk-download')?.addEventListener('click',e=>downloadBackup(e.currentTarget));
 document.querySelector('#onb-plan')?.addEventListener('click',onbEditor);
 document.querySelectorAll('[data-onb]').forEach(i=>i.onchange=()=>toggleOnb(i));
 document.querySelector('#ob-close')?.addEventListener('click',()=>{localStorage.setItem('coffee-onb-done-'+data.me.user_id,'1');render();});
 document.querySelectorAll('.cc-item[data-cert]').forEach(b=>b.onclick=()=>showCertificate(b.dataset.cert));
 document.querySelector('#add-news')?.addEventListener('click',()=>newsEditor());
 document.querySelectorAll('[data-news-edit]').forEach(b=>b.onclick=()=>newsEditor(b.dataset.newsEdit));
 document.querySelectorAll('[data-news-who]').forEach(b=>b.onclick=()=>newsWho(b.dataset.newsWho));
 document.querySelectorAll('[data-news-seen]').forEach(b=>b.onclick=()=>markSeen(b.dataset.newsSeen,b));
 document.querySelectorAll('[data-rank]').forEach(b=>b.onclick=()=>{rankMode=b.dataset.rank;render();});
 countUp();
 document.querySelector('[name=rp-area]')?.addEventListener('change',e=>{reportArea=e.target.value;render();});
 document.querySelector('[name=rp-sort]')?.addEventListener('change',e=>{reportSort=e.target.value;render();});
 document.querySelector('#new-path')?.addEventListener('click',()=>pathEditor());
 document.querySelectorAll('[data-path]').forEach(b=>b.onclick=()=>openPath(b.dataset.path));
 document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>openCourse(b.dataset.course));
 document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openMaterial(b.dataset.open));document.querySelectorAll('[data-download]').forEach(b=>b.onclick=()=>download(b.dataset.download));
 document.querySelectorAll('[data-material-trash]').forEach(b=>b.onclick=()=>action('/materials/update',{id:b.dataset.materialTrash,trashed:true}).catch(()=>{}));
 document.querySelectorAll('[data-permissions]').forEach(b=>b.onclick=()=>editAccess(b.dataset.permissions));
 document.querySelectorAll('[data-active]').forEach(b=>b.onclick=()=>{const member=person(b.dataset.active);show(`<h2>${esc(member.display_name)}</h2><p>${t(member.active?'inactive':'active')}?</p><p role="status"></p><button id="confirm-active" class="primary">${t('save')}</button>`);dialog.querySelector('#confirm-active').onclick=()=>action('/accounts/active',{user_id:member.user_id,active:!member.active}).catch(()=>{});});
 document.querySelectorAll('[data-thread]').forEach(b=>b.onclick=()=>{thread=b.dataset.thread;if(page()==='messages')render();else location.hash='messages';});
 const passwordDialog=target=>{show(`<h2>${t('setPassword')}</h2><form class="access-form"><label class="field">${t('newPassword')}<input name="password" type="text" minlength="8" maxlength="72" autocomplete="off" required></label><p role="status"></p><button class="primary">${t('save')}</button></form>`);const form=dialog.querySelector('form');form.onsubmit=e=>{e.preventDefault();action('/accounts/password',{...target,password:form.elements.password.value}).then(()=>feedback(t('passwordSaved'))).catch(()=>{});};};
 document.querySelectorAll('[data-set-password]').forEach(b=>b.onclick=()=>passwordDialog({user_id:b.dataset.setPassword}));
 document.querySelectorAll('[data-set-password-email]').forEach(b=>b.onclick=()=>passwordDialog({email:b.dataset.setPasswordEmail}));
 document.querySelector('#my-password')?.addEventListener('submit',async e=>{e.preventDefault();const result=await sb.auth.updateUser({password:e.target.elements.password.value});if(result.error)feedback(t('error'));else{e.target.reset();feedback(t('passwordSaved'));}});
 document.querySelectorAll('[data-ack]').forEach(b=>b.onclick=()=>action('/messages/ack',{id:b.dataset.ack}).catch(()=>{}));
 document.querySelectorAll('[data-task]').forEach(input=>input.onchange=()=>action('/tasks/complete',{id:input.dataset.task,done:input.checked}).catch(()=>{}));
 document.querySelector('#message-form')?.addEventListener('submit',e=>{e.preventDefault();const form=e.target;action('/messages',{employee_id:thread,kind:Number(form.elements.kind?.value)||0,body:form.elements.body.value,need_ack:!!form.elements.need_ack?.checked}).catch(()=>{});});
 document.querySelector('#settings-form')?.addEventListener('submit',e=>{e.preventDefault();action('/settings',{whatsapp:e.target.elements.whatsapp.value}).catch(()=>{});});
 document.querySelector('#photo')?.addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw new Error(t('photoHelp'));const image=await createImageBitmap(file);image.close();const path='avatars/'+data.me.user_id+'/'+crypto.randomUUID()+'.'+({ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[file.type];const result=await sb.storage.from('coffee-private').upload(path,file);if(result.error)throw result.error;await action('/photo',{path});}catch(error){feedback(error.message);}});
}
window.addEventListener('hashchange',()=>{if(dialog.open)dialog.close();trail.push(page());if(trail.length>40)trail.shift();notice='';render();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session&&(!net.isRelay()||Date.now()-lastLoad>60000))load(true);});
sb.auth.onAuthStateChange((_event,current)=>{session=current;if(!current)clear();else setTimeout(()=>load(true),0);});
// Por Google hay un tope diario de pedidos: ahí se actualiza cada 10 minutos en vez de cada 2.
setInterval(()=>{if(session&&!document.hidden&&Date.now()-lastLoad>(net.isRelay()?590000:110000))load(true);},120000);
// Franja «Установить» (instalador compartido con CR y reseñas).
import('/CR/shared/install.js?v=1').then(m=>m.mountInstallBar({key:'team',name:'Кофе Репаблик · Команда',icon:'./assets/app-icon-contorno-192.png',link:location.pathname,before:root})).catch(()=>{});
(async()=>{render();try{const current=await sb.auth.getSession();session=current.data.session;booting=false;if(session){render();await load();}else{render();}checkLogin();}catch{booting=false;notice=t('error');render();}})();
// Tarjetas vivas: inclinación 3D con el mouse y onda al tocar (sin librerías).
(()=>{
 const sel='.module-link,.card,.gallery-card,.stat,.cr-course-open';
 const still=matchMedia('(prefers-reduced-motion:reduce)');
 let active=null;
 document.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||still.matches)return;
  const card=e.target.closest?.(sel);
  if(active&&active!==card){active.classList.remove('lv-tilt');active.style.removeProperty('--rx');active.style.removeProperty('--ry');active=null;}
  if(!card)return;active=card;card.classList.add('lv-tilt');
  const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  card.style.setProperty('--ry',((x-.5)*10).toFixed(2)+'deg');card.style.setProperty('--rx',((.5-y)*8).toFixed(2)+'deg');
  card.style.setProperty('--mx',(x*100).toFixed(1)+'%');card.style.setProperty('--my',(y*100).toFixed(1)+'%');
 },{passive:true});
 document.addEventListener('pointerdown',e=>{
  const card=e.target.closest?.(sel);if(!card||still.matches)return;
  const r=card.getBoundingClientRect(),dot=document.createElement('span');dot.className='lv-ripple';
  dot.style.left=(e.clientX-r.left)+'px';dot.style.top=(e.clientY-r.top)+'px';card.append(dot);setTimeout(()=>dot.remove(),650);
  if(e.pointerType!=='mouse'){card.classList.add('lv-touch');setTimeout(()=>card.classList.remove('lv-touch'),900);}
 },{passive:true});
})();
})();