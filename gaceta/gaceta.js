'use strict';

const PAISES = [
  ['AR', 'Argentina', 'Buenos Aires'], ['BO', 'Bolivia', 'Sucre'], ['BR', 'Brasil', 'Brasilia'],
  ['CL', 'Chile', 'Santiago'], ['CO', 'Colombia', 'Bogotá'], ['CR', 'Costa Rica', 'San José'],
  ['EC', 'Ecuador', 'Quito'], ['SV', 'El Salvador', 'San Salvador'], ['ES', 'España', 'Madrid'],
  ['GT', 'Guatemala', 'Ciudad de Guatemala'], ['HN', 'Honduras', 'Tegucigalpa'], ['MX', 'México', 'Ciudad de México'],
  ['NI', 'Nicaragua', 'Managua'], ['PA', 'Panamá', 'Ciudad de Panamá'], ['PY', 'Paraguay', 'Asunción'],
  ['PE', 'Perú', 'Lima'], ['PR', 'Puerto Rico', 'San Juan'], ['DO', 'República Dominicana', 'Santo Domingo'],
  ['UY', 'Uruguay', 'Montevideo'], ['VE', 'Venezuela', 'Caracas']
];

const TITULARES = [
  nombre => `¡Paren las prensas! ${nombre} se pone al día con la inteligencia artificial`,
  nombre => `Extra: ${nombre} ya tiene en sus manos las noticias de la inteligencia artificial`,
  nombre => `${nombre} abre el diario y la inteligencia artificial está en la tapa`
];

const VIDRIERA = [
  ['robot', 'El autómata', 'Un robot de grabado, listo para la primera plana.'],
  ['chip', 'El microprocesador', 'La pieza diminuta que mueve las grandes discusiones.'],
  ['mundo', 'El mundo', 'La conversación sobre inteligencia artificial da la vuelta al globo.'],
  ['salud', 'La salud', 'La consulta, ahora también con una máquina de por medio.'],
  ['ley', 'La ley', 'Las reglas se escriben mientras la técnica avanza.']
];

const ACABADOS = {
  sepia: { papel: '#efe6d2', tinta: '#1b1713', suave: '#3d342a', rojo: '#7a1f16' },
  azul: { papel: '#e6e6dc', tinta: '#152a55', suave: '#2c3f66', rojo: '#8a2a1c' },
  noche: { papel: '#181510', tinta: '#f1e8d4', suave: '#cfc3a8', rojo: '#e8806c' }
};

const FUENTES_LIENZO = [
  '900 60px "Playfair Display"', '700 40px "Playfair Display"',
  '600 30px "Source Serif 4"', '400 30px "Source Serif 4"',
  '500 26px "IBM Plex Mono"', '600 26px "IBM Plex Mono"'
];

const SIN_MOVIMIENTO = window.matchMedia('(prefers-reduced-motion: reduce)');

const estado = {
  edicion: null,
  sigla: 'AR',
  pedido: 0,
  historia: [],
  nombre: '',
  formato: 'vertical',
  pieza: 'portada',
  acabado: 'sepia',
  lienzo: null,
  dibujo: 0,
  pausa: 2200
};

const imagenes = new Map();

/* ---------- Utilidades ---------- */

const porId = id => document.getElementById(id);

function crear(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function limpiarNombre(valor) {
  const limpio = String(valor || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  // «naty» sale «Naty»; si ya trae mayúsculas, se respeta como lo escribió
  if (limpio !== limpio.toLocaleLowerCase('es')) return limpio;
  return limpio.replace(/(^|[\s-])(\p{L})/gu, (_, antes, letra) => antes + letra.toLocaleUpperCase('es'));
}

function hashEstable(texto) {
  let hash = 2166136261;
  for (const letra of texto.toLowerCase()) {
    hash = Math.imul(hash ^ letra.codePointAt(0), 16777619) >>> 0;
  }
  return hash;
}

function titularPara(nombre) {
  return TITULARES[hashEstable(nombre) % TITULARES.length](nombre);
}

function sinTildes(texto) {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const rutaImagen = clave => `img/${clave}.webp`;

function marcarSiFalta(imagen) {
  imagen.addEventListener('error', () => imagen.classList.add('falta'));
  imagen.addEventListener('load', () => imagen.classList.remove('falta'));
}

function crearGrabado(clave) {
  const figura = crear('figure', 'grabado');
  const marco = crear('div', 'marco');
  const imagen = crear('img');
  marcarSiFalta(imagen);
  imagen.src = rutaImagen(clave);
  imagen.alt = '';
  marco.append(imagen);
  figura.append(marco);
  return figura;
}

function crearFuente(nota) {
  const parrafo = crear('p', 'fuente', 'Fuente: ');
  const enlace = crear('a', '', nota.medio);
  enlace.href = nota.url;
  enlace.target = '_blank';
  enlace.rel = 'noopener';
  parrafo.append(enlace);
  return parrafo;
}

/* ---------- Datos ---------- */

async function leerJson(ruta) {
  const respuesta = await fetch(ruta, { cache: 'no-cache' });
  if (!respuesta.ok) throw new Error(`No se pudo leer ${ruta}`);
  return respuesta.json();
}

const ediciones = new Map();

/* Lo de cada país se suma a lo común; las cifras propias van primero */
async function cargarEdicion(sigla) {
  if (ediciones.has(sigla)) return ediciones.get(sigla);
  const [comun, propia] = await Promise.all([leerJson('datos/comun.json'), leerJson(`datos/${sigla.toLowerCase()}.json`)]);
  const edicion = { ...comun, ...propia, cifras: [...(propia.cifras || []), ...comun.cifras].slice(0, 4) };
  ediciones.set(sigla, edicion);
  return edicion;
}

async function cargarDatos() {
  const [edicion, historia] = await Promise.all([cargarEdicion(estado.sigla), leerJson('datos/historia.json')]);
  estado.edicion = edicion;
  estado.historia = historia;
}

function mostrarErrorDeCarga() {
  const aviso = porId('aviso-carga');
  aviso.textContent = 'No pudimos cargar la edición. Revisá tu conexión y recargá la página.';
  aviso.hidden = false;
  porId('boton-imprimir').disabled = true;
}

/* ---------- Pantallas ---------- */

function cambiarPantalla(id) {
  estado.pedido += 1;
  for (const pantalla of document.querySelectorAll('.pantalla')) pantalla.hidden = pantalla.id !== id;
  porId('fondo').hidden = id === 'portada';
  window.scrollTo(0, 0);
}

function volverAEntrada() {
  cambiarPantalla('entrada');
  porId('nombre').focus();
}

function pedirPortada(evento) {
  evento.preventDefault();
  if (!estado.edicion) return;
  const nombre = limpiarNombre(porId('nombre').value);
  mostrarErrorNombre(!nombre);
  if (!nombre) return porId('nombre').focus();
  cerrarSelector();
  porId('aviso-carga').hidden = true;
  cambiarPantalla('espera');
  prepararPortada(nombre, estado.pedido);
}

async function prepararPortada(nombre, pedido) {
  try {
    const [edicion] = await Promise.all([
      cargarEdicion(estado.sigla),
      new Promise(seguir => setTimeout(seguir, estado.pausa))
    ]);
    if (pedido !== estado.pedido) return;
    estado.edicion = edicion;
    presentarPortada(nombre);
  } catch (error) {
    console.error(error);
    if (pedido !== estado.pedido) return;
    volverAEntrada();
    const aviso = porId('aviso-carga');
    aviso.textContent = 'No pudimos traer la edición de ese país. Probá de nuevo en un momento.';
    aviso.hidden = false;
  }
}

function mostrarErrorNombre(hayError) {
  porId('nombre-error').hidden = !hayError;
  porId('nombre').setAttribute('aria-invalid', String(hayError));
}

/* ---------- Entrada: prueba, teletipo y vidriera ---------- */

function actualizarPrueba() {
  const nombre = limpiarNombre(porId('nombre').value);
  porId('prueba-titular').textContent = titularPara(nombre || 'Tu nombre');
  if (nombre) mostrarErrorNombre(false);
}

function mostrarHecho(indice) {
  const hecho = estado.historia[indice % estado.historia.length];
  porId('tele-anio').textContent = hecho.a;
  porId('tele-hecho').textContent = hecho.t;
  const barra = porId('tele-barra');
  barra.classList.remove('corriendo');
  void barra.offsetWidth;
  barra.classList.add('corriendo');
}

function iniciarTeletipo() {
  let indice = 0;
  mostrarHecho(indice);
  setInterval(() => {
    if (!SIN_MOVIMIENTO.matches) mostrarHecho(++indice);
  }, 6000);
}

function mostrarGrabado(indice) {
  const [clave, rotulo, epigrafe] = VIDRIERA[indice];
  const dos = numero => String(numero).padStart(2, '0');
  porId('vidriera-img').src = rutaImagen(clave);
  porId('vidriera-img').alt = `Grabado: ${rotulo}`;
  porId('vidriera-rotulo').textContent = rotulo;
  porId('vidriera-contador').textContent = `${dos(indice + 1)} / ${dos(VIDRIERA.length)}`;
  porId('vidriera-epigrafe').textContent = epigrafe;
}

function iniciarVidriera() {
  let indice = 0;
  mostrarGrabado(indice);
  setInterval(() => {
    if (SIN_MOVIMIENTO.matches) return;
    indice = (indice + 1) % VIDRIERA.length;
    mostrarGrabado(indice);
  }, 4500);
}

/* ---------- Selector de país ---------- */

const selector = { activo: 0 };

function crearOpcion([sigla, pais, capital]) {
  const opcion = crear('li');
  opcion.id = `pais-${sigla}`;
  opcion.dataset.sigla = sigla;
  opcion.setAttribute('role', 'option');
  opcion.setAttribute('aria-selected', String(sigla === estado.sigla));
  opcion.append(crear('b', '', sigla), crear('span', '', pais), crear('small', '', capital));
  opcion.addEventListener('click', () => elegirPais(opcion));
  return opcion;
}

const opcionesVisibles = () => [...porId('pais-lista').children].filter(opcion => !opcion.hidden);

function marcarActiva(indice) {
  const visibles = opcionesVisibles();
  for (const opcion of porId('pais-lista').children) opcion.classList.remove('activo');
  porId('pais-buscar').removeAttribute('aria-activedescendant');
  if (!visibles.length) return;
  selector.activo = (indice + visibles.length) % visibles.length;
  const opcion = visibles[selector.activo];
  opcion.classList.add('activo');
  opcion.scrollIntoView({ block: 'nearest' });
  porId('pais-buscar').setAttribute('aria-activedescendant', opcion.id);
}

function filtrarPaises() {
  const buscado = sinTildes(porId('pais-buscar').value.trim());
  PAISES.forEach(([sigla, pais, capital]) => {
    const texto = sinTildes(`${sigla} ${pais} ${capital}`);
    porId(`pais-${sigla}`).hidden = !texto.includes(buscado);
  });
  porId('pais-vacio').hidden = opcionesVisibles().length > 0;
  marcarActiva(0);
}

function abrirSelector() {
  porId('pais-panel').hidden = false;
  porId('pais-boton').setAttribute('aria-expanded', 'true');
  porId('pais-buscar').value = '';
  filtrarPaises();
  porId('pais-buscar').focus();
}

function cerrarSelector() {
  porId('pais-panel').hidden = true;
  porId('pais-boton').setAttribute('aria-expanded', 'false');
}

function elegirPais(opcion) {
  estado.sigla = opcion.dataset.sigla;
  for (const otra of porId('pais-lista').children) otra.setAttribute('aria-selected', String(otra === opcion));
  porId('pais-elegido').textContent = `${estado.sigla} · ${PAISES.find(([sigla]) => sigla === estado.sigla)[1]}`;
  cerrarSelector();
  porId('pais-boton').focus();
}

function teclaEnBuscador(evento) {
  const acciones = {
    ArrowDown: () => marcarActiva(selector.activo + 1),
    ArrowUp: () => marcarActiva(selector.activo - 1),
    Enter: () => {
      const opcion = opcionesVisibles()[selector.activo];
      if (opcion) elegirPais(opcion);
    },
    Escape: () => {
      cerrarSelector();
      porId('pais-boton').focus();
    }
  };
  if (!acciones[evento.key]) return;
  evento.preventDefault();
  acciones[evento.key]();
}

function iniciarSelector() {
  porId('pais-lista').append(...PAISES.map(crearOpcion));
  porId('pais-boton').addEventListener('click', () => (porId('pais-panel').hidden ? abrirSelector() : cerrarSelector()));
  porId('pais-boton').addEventListener('keydown', evento => {
    if (evento.key !== 'ArrowDown' && evento.key !== 'ArrowUp') return;
    evento.preventDefault();
    abrirSelector();
  });
  porId('pais-buscar').addEventListener('input', filtrarPaises);
  porId('pais-buscar').addEventListener('keydown', teclaEnBuscador);
  porId('selector-pais').addEventListener('focusout', evento => {
    if (!porId('selector-pais').contains(evento.relatedTarget)) cerrarSelector();
  });
  // Evita que el buscador pierda el foco al tocar la lista
  porId('pais-lista').addEventListener('mousedown', evento => evento.preventDefault());
}

/* ---------- Fondo de cintas ---------- */

function crearTitularCinta(hecho) {
  const item = crear('span', 'cinta-titular');
  item.append(crear('b', '', hecho.a), crear('span', '', hecho.t));
  return item;
}

function crearTarjetaCinta(hecho) {
  const item = crear('div', 'cinta-tarjeta');
  const imagen = crear('img');
  marcarSiFalta(imagen);
  imagen.src = rutaImagen(hecho.img);
  imagen.alt = '';
  const texto = crear('div');
  texto.append(crear('span', 'rotulo', `ARCHIVO • ${hecho.a}`), crear('span', '', hecho.t));
  item.append(imagen, texto);
  return item;
}

function crearCinta(numero) {
  const cinta = crear('div', numero % 2 ? 'cinta inversa' : 'cinta');
  const pista = crear('div', 'pista');
  const corte = (numero * 3) % estado.historia.length;
  const hechos = [...estado.historia.slice(corte), ...estado.historia.slice(0, corte)];
  const armar = numero % 2 ? crearTarjetaCinta : crearTitularCinta;
  // La pista va duplicada para que el recorrido de -50% no tenga corte
  pista.append(...hechos.map(armar), ...hechos.map(armar));
  pista.style.animationDuration = `${[78, 96, 88, 110, 82, 102][numero]}s`;
  cinta.append(pista);
  return cinta;
}

function seguirMouse(evento) {
  if (SIN_MOVIMIENTO.matches || evento.pointerType !== 'mouse') return;
  const fondo = porId('fondo');
  fondo.style.setProperty('--dx', `${((evento.clientX / window.innerWidth) - .5) * 18}px`);
  fondo.style.setProperty('--dy', `${((evento.clientY / window.innerHeight) - .5) * 18}px`);
}

function iniciarFondo() {
  porId('fondo').append(...[0, 1, 2, 3, 4, 5].map(crearCinta));
  window.addEventListener('pointermove', seguirMouse);
}

/* ---------- Portada ---------- */

function contarNoticias(edicion) {
  return 1 + edicion.nacionales.length + edicion.mundo.length + edicion.modelos.length;
}

function llenarCabecera(nombre) {
  const edicion = estado.edicion;
  porId('portada-edicion').textContent = `EDICIÓN DE ${edicion.pais} • ${edicion.capital}`;
  porId('portada-rango').textContent = edicion.rango;
  porId('portada-fecha').textContent = edicion.fechaTexto;
  porId('portada-nombre').textContent = nombre;
}

function llenarCronica(nombre) {
  const edicion = estado.edicion;
  porId('cronica-titular').textContent = titularPara(nombre);
  porId('cronica-bajada').textContent = `${edicion.rango}, desde ${edicion.pais}.`;
  porId('cronica-uno').textContent =
    `${nombre} recibe desde ${edicion.pais} un ejemplar con ${contarNoticias(edicion)} noticias de inteligencia artificial, ` +
    `cada una con su fuente a la vista. La número uno de la semana: «${edicion.numeroUno.titulo}».`;
  porId('cronica-dos').textContent =
    `Entre las noticias de ${edicion.pais}, esta edición trae: «${edicion.nacionales[0].titulo}». ` +
    `Para leer cada nota completa, ${nombre} solo tiene que tocar la fuente.`;
}

function llenarHerramienta() {
  const herramienta = estado.edicion.herramienta;
  const datos = crear('dl');
  for (const [valor, rotulo] of herramienta.datos) {
    const grupo = crear('div');
    grupo.append(crear('dt', 'rotulo', rotulo), crear('dd', '', valor));
    datos.append(grupo);
  }
  porId('herramienta').replaceChildren(
    crear('p', 'rotulo', 'LA HERRAMIENTA RECOMENDADA'),
    crear('h3', '', herramienta.nombre),
    crear('p', 'bajada', herramienta.bajada),
    crearGrabado(herramienta.img),
    crear('p', '', herramienta.texto),
    datos,
    crear('p', 'rotulo', herramienta.fecha),
    crearFuente(herramienta)
  );
}

function llenarNumeroUno() {
  const nota = estado.edicion.numeroUno;
  const texto = crear('div');
  texto.append(
    crear('p', 'rotulo', `LA NÚMERO UNO DE LA SEMANA • ${nota.fecha}`),
    crear('h2', '', nota.titulo),
    crear('p', '', nota.texto),
    crearFuente(nota)
  );
  porId('numero-uno').replaceChildren(texto, crearGrabado(nota.img));
}

function crearNota(nota) {
  const articulo = crear('article', 'nota');
  articulo.append(
    crear('span', 'rotulo', nota.fecha),
    crear('h3', '', nota.titulo),
    crearGrabado(nota.img),
    crear('p', '', nota.texto),
    crearFuente(nota)
  );
  return articulo;
}

function crearCifra(cifra) {
  const item = crear('li');
  item.append(crear('strong', '', cifra.n), crear('p', '', cifra.t), crearFuente(cifra));
  return item;
}

function llenarSecciones() {
  const edicion = estado.edicion;
  porId('seccion-nacional').textContent = `LA IA EN ${edicion.pais}${edicion.nacionales.some(nota => nota.region) ? ' Y LA REGIÓN' : ''}`;
  for (const clave of ['nacionales', 'mundo', 'modelos']) porId(clave).replaceChildren(...edicion[clave].map(crearNota));
  if (edicion.automatica) porId('nota-pie').textContent = 'Los títulos son los que publicó cada medio; la nota completa está en su enlace.';
  porId('cifras').replaceChildren(...edicion.cifras.map(crearCifra));
}

function animarSalida() {
  const prensa = porId('prensa');
  prensa.classList.remove('imprimiendo');
  void prensa.offsetWidth;
  prensa.classList.add('imprimiendo');
  clearTimeout(animarSalida.fin);
  animarSalida.fin = setTimeout(() => prensa.classList.remove('imprimiendo'), 1500);
}

function presentarPortada(nombre) {
  estado.nombre = nombre;
  llenarCabecera(nombre);
  llenarCronica(nombre);
  llenarHerramienta();
  llenarNumeroUno();
  llenarSecciones();
  cambiarPantalla('portada');
  animarSalida();
  porId('titulo-portada').focus({ preventScroll: true });
}

/* ---------- Imagen para redes ---------- */

function cargarImagen(clave) {
  if (!imagenes.has(clave)) {
    imagenes.set(clave, new Promise(resolver => {
      const imagen = new Image();
      imagen.onload = () => resolver(imagen);
      imagen.onerror = () => {
        imagenes.delete(clave);
        resolver(null);
      };
      imagen.src = rutaImagen(clave);
    }));
  }
  return imagenes.get(clave);
}

async function cargarFuentes() {
  try {
    await Promise.all(FUENTES_LIENZO.map(fuente => document.fonts.load(fuente, 'AÁÑaáñ«»¿¡')));
  } catch (error) {
    console.warn('No se pudieron cargar las letras; se usan las del sistema.', error);
  }
}

const letraTitulo = (peso, tam) => `${peso} ${tam}px "Playfair Display", Georgia, serif`;
const letraTexto = (peso, tam) => `${peso} ${tam}px "Source Serif 4", Georgia, serif`;
const letraMono = (peso, tam) => `${peso} ${tam}px "IBM Plex Mono", Consolas, monospace`;

/* Parte una palabra que sola no entra en el renglón */
function partirPalabra(ctx, palabra, ancho) {
  const trozos = [];
  let trozo = '';
  for (const letra of palabra) {
    if (trozo && ctx.measureText(`${trozo}${letra}-`).width > ancho) {
      trozos.push(`${trozo}-`);
      trozo = '';
    }
    trozo += letra;
  }
  trozos.push(trozo);
  return trozos;
}

function cortarRenglones(ctx, texto, ancho) {
  const renglones = [];
  let renglon = '';
  for (const palabra of texto.split(' ')) {
    const prueba = renglon ? `${renglon} ${palabra}` : palabra;
    if (ctx.measureText(prueba).width <= ancho) {
      renglon = prueba;
      continue;
    }
    if (renglon) renglones.push(renglon);
    const trozos = ctx.measureText(palabra).width > ancho ? partirPalabra(ctx, palabra, ancho) : [palabra];
    renglon = trozos.pop();
    renglones.push(...trozos);
  }
  if (renglon) renglones.push(renglon);
  return renglones;
}

function medirBloque(ctx, texto, fuente, tam, ancho) {
  ctx.font = fuente;
  const renglones = cortarRenglones(ctx, texto, ancho);
  const salto = Math.round(tam * 1.18);
  return { renglones, fuente, salto, alto: renglones.length * salto };
}

function escribirBloque(ctx, bloque, x, y, color) {
  ctx.font = bloque.fuente;
  ctx.fillStyle = color;
  bloque.renglones.forEach((renglon, i) => ctx.fillText(renglon, x, y + i * bloque.salto));
}

function escribirAjustado(ctx, texto, armarLetra, tam, ancho, x, y) {
  let actual = tam;
  ctx.font = armarLetra(actual);
  while (actual > 26 && ctx.measureText(texto).width > ancho) ctx.font = armarLetra(--actual);
  ctx.fillText(texto, x, y);
}

function raya(ctx, y, grosor, color) {
  ctx.fillStyle = color;
  ctx.fillRect(56, y, 968, grosor);
}

function noticiasDeImagen() {
  const edicion = estado.edicion;
  return [
    { rotulo: 'LA NÚMERO UNO', nota: edicion.numeroUno },
    { rotulo: `EN ${edicion.pais.toUpperCase()}`, nota: edicion.nacionales[0] },
    { rotulo: 'EN EL MUNDO', nota: edicion.mundo[0] }
  ].filter(noticia => noticia.nota);
}

function medirCuerpo(ctx, nombre, noticias, escala) {
  const tamTitular = Math.max(36, Math.round(58 * escala));
  const tamNota = Math.max(28, Math.round(36 * escala));
  const titular = medirBloque(ctx, titularDeImagen(nombre), letraTitulo(900, tamTitular), tamTitular, 968);
  const notas = noticias.map(noticia => ({
    rotulo: noticia.rotulo,
    texto: medirBloque(ctx, noticia.nota.titulo, letraTexto(600, tamNota), tamNota, 968)
  }));
  const altoNotas = notas.reduce((suma, nota) => suma + nota.texto.alto + 58, 0);
  return { titular, notas, alto: titular.alto + 20 + altoNotas };
}

/* Achica de a poco; si ni al mínimo entra, saca una noticia entera (la última) */
function acomodarCuerpo(ctx, nombre, espacio, minimoGrabado) {
  const noticias = noticiasDeImagen();
  for (;;) {
    for (let escala = 1; escala >= .6; escala -= .03) {
      const cuerpo = medirCuerpo(ctx, nombre, noticias, escala);
      if (cuerpo.alto + minimoGrabado <= espacio) return cuerpo;
    }
    if (!noticias.length) return medirCuerpo(ctx, nombre, noticias, .6);
    noticias.pop();
  }
}

function pintarCapa(ctx, modo, color) {
  ctx.globalCompositeOperation = modo;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

function teñirGrabado(imagen, acabado) {
  const capa = document.createElement('canvas');
  capa.width = imagen.naturalWidth;
  capa.height = imagen.naturalHeight;
  const ctx = capa.getContext('2d');
  const color = ACABADOS[acabado];
  ctx.drawImage(imagen, 0, 0);
  if (acabado === 'sepia') {
    pintarCapa(ctx, 'multiply', color.papel);
    return capa;
  }
  pintarCapa(ctx, 'saturation', '#808080');
  if (acabado === 'azul') {
    pintarCapa(ctx, 'screen', color.tinta);
    pintarCapa(ctx, 'multiply', color.papel);
  } else {
    // Papel dorado en penumbra: el grabado sigue en positivo
    pintarCapa(ctx, 'multiply', '#c9a463');
  }
  return capa;
}

function dibujarGrabado(ctx, imagen, acabado, y, alto, corte = .5) {
  const color = ACABADOS[acabado];
  if (imagen) {
    const capa = teñirGrabado(imagen, acabado);
    // Recorte tipo "cover" para llenar el recuadro sin deformar
    const escala = Math.max(968 / capa.width, alto / capa.height);
    const ancho = 968 / escala;
    const altoOrigen = alto / escala;
    ctx.drawImage(capa, (capa.width - ancho) / 2, (capa.height - altoOrigen) * corte, ancho, altoOrigen, 56, y, 968, alto);
  }
  ctx.strokeStyle = color.tinta;
  ctx.lineWidth = 2;
  ctx.strokeRect(56, y, 968, alto);
}

function dibujarEncabezado(ctx, color, y) {
  raya(ctx, y, 6, color.tinta);
  raya(ctx, y + 10, 2, color.tinta);
  ctx.fillStyle = color.tinta;
  escribirAjustado(ctx, 'La Gaceta Artificial', tam => letraTitulo(900, tam), 98, 960, 540, y + 27);
  raya(ctx, y + 138, 2, color.tinta);
  ctx.fillStyle = color.suave;
  const franja = `${estado.edicion.fechaTexto} ✦ ${estado.edicion.pais}`.toUpperCase();
  escribirAjustado(ctx, franja, tam => letraMono(500, tam), 27, 968, 540, y + 150);
  raya(ctx, y + 190, 2, color.tinta);
  raya(ctx, y + 196, 6, color.tinta);
  return y + 220;
}

function dibujarNotas(ctx, notas, color, y) {
  for (const nota of notas) {
    raya(ctx, y + 6, 2, color.tinta);
    ctx.font = letraMono(600, 26);
    ctx.fillStyle = color.rojo;
    ctx.fillText(nota.rotulo, 540, y + 18);
    escribirBloque(ctx, nota.texto, 540, y + 52, color.tinta);
    y += nota.texto.alto + 58;
  }
}

function dibujarFirma(ctx, color, y) {
  raya(ctx, y, 6, color.tinta);
  ctx.fillStyle = color.tinta;
  ctx.font = letraTitulo(700, 32);
  ctx.fillText('TuimagenStudios', 540, y + 16);
  ctx.fillStyle = color.rojo;
  ctx.font = letraMono(500, 26);
  ctx.fillText('Hacé la tuya en cofrep.com/gaceta', 540, y + 56);
}

const ALTOS = { post: 1080, vertical: 1350, historia: 1920 };

function prepararLienzo(formato, color) {
  const lienzo = document.createElement('canvas');
  lienzo.width = 1080;
  lienzo.height = ALTOS[formato];
  const ctx = lienzo.getContext('2d');
  ctx.fillStyle = color.papel;
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.strokeStyle = color.tinta;
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, lienzo.width - 48, lienzo.height - 48);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  return lienzo;
}

/* Una imagen por noticia, además de la portada: sirven sueltas o como carrusel */
function piezas() {
  const edicion = estado.edicion;
  const de = (clave, rotulo) => edicion[clave].map((nota, i) => ({ id: `${clave}-${i + 1}`, rotulo: nota.region ? 'EN LA REGIÓN' : rotulo, nota }));
  return [
    { id: 'portada' },
    { id: 'numero-uno', rotulo: 'LA NÚMERO UNO', nota: edicion.numeroUno },
    ...de('nacionales', `EN ${edicion.pais.toUpperCase()}`),
    ...de('mundo', 'EN EL MUNDO'),
    ...de('modelos', 'MODELOS Y AVANCES')
  ];
}

const titularDeImagen = nombre => (nombre ? titularPara(nombre) : `Las noticias de inteligencia artificial de ${estado.edicion.pais}`);

async function dibujarNoticia(pieza, formato, acabado) {
  const { nota, rotulo } = pieza;
  const [grabado] = await Promise.all([cargarImagen(nota.img), cargarFuentes()]);
  const color = ACABADOS[acabado];
  const lienzo = prepararLienzo(formato, color);
  const ctx = lienzo.getContext('2d');
  const historia = formato === 'historia';
  const inicio = dibujarEncabezado(ctx, color, historia ? 220 : 40);
  const firma = (historia ? 1660 : ALTOS[formato] - 36) - 92;
  const fuente = `Fuente: ${nota.medio} · ${nota.fecha}`;
  const minimo = historia ? 420 : 330;
  let titulo, texto, alto;
  for (let escala = 1; escala >= .5; escala -= .04) {
    const tam = Math.round((historia ? 76 : 66) * escala);
    const tamTexto = Math.max(30, Math.round(38 * escala));
    titulo = medirBloque(ctx, nota.titulo, letraTitulo(900, tam), tam, 968);
    texto = medirBloque(ctx, nota.texto || '', letraTexto(400, tamTexto), tamTexto, 940);
    alto = titulo.alto + texto.alto + 146;
    if (alto + minimo <= firma - inicio) break;
  }
  const altoGrabado = Math.max(0, Math.min(historia ? 700 : 600, firma - inicio - alto));
  let y = inicio + Math.max(0, firma - inicio - alto - altoGrabado) / 2;
  ctx.font = letraMono(600, 30);
  ctx.fillStyle = color.rojo;
  ctx.fillText(rotulo, 540, y + 4);
  y += 50;
  escribirBloque(ctx, titulo, 540, y, color.tinta);
  y += titulo.alto + 14;
  if (altoGrabado) dibujarGrabado(ctx, grabado, acabado, y, altoGrabado);
  y += altoGrabado + 20;
  escribirBloque(ctx, texto, 540, y, color.suave);
  ctx.fillStyle = color.rojo;
  escribirAjustado(ctx, fuente, tam => letraMono(500, tam), 28, 968, 540, y + texto.alto + 10);
  dibujarFirma(ctx, color, firma);
  return lienzo;
}

async function dibujarImagen(nombre, formato = estado.formato, acabado = estado.acabado, idPieza = 'portada') {
  await listo;
  if (!ACABADOS[acabado]) acabado = 'sepia';
  const pieza = piezas().find(una => una.id === idPieza);
  if (pieza?.nota) return dibujarNoticia(pieza, formato, acabado);
  const limpio = limpiarNombre(nombre);
  const [grabado] = await Promise.all([cargarImagen('robot'), cargarFuentes()]);
  const color = ACABADOS[acabado] || ACABADOS.sepia;
  const historia = formato === 'historia';
  const lienzo = prepararLienzo(formato, color);
  const ctx = lienzo.getContext('2d');
  // En la historia quedan libres 220px arriba y 260px abajo
  const arriba = historia ? 220 : 40;
  const abajo = historia ? 1660 : ALTOS[formato] - 36;
  const inicio = dibujarEncabezado(ctx, color, arriba);
  const firma = abajo - 92;
  const espacio = firma - inicio - 16;
  const cuerpo = acomodarCuerpo(ctx, limpio, espacio, historia ? 380 : formato === 'vertical' ? 400 : 300);
  const altoGrabado = Math.max(0, Math.min(historia ? 640 : 600, espacio - cuerpo.alto));
  const sobra = Math.max(0, espacio - cuerpo.alto - altoGrabado) / 2;
  let y = inicio + sobra;
  escribirBloque(ctx, cuerpo.titular, 540, y, color.tinta);
  y += cuerpo.titular.alto + 10;
  if (altoGrabado) dibujarGrabado(ctx, grabado, ACABADOS[acabado] ? acabado : 'sepia', y, altoGrabado, .08);
  dibujarNotas(ctx, cuerpo.notas, color, y + altoGrabado + 10);
  dibujarFirma(ctx, color, firma);
  return lienzo;
}

/* ---------- Ventana compartir ---------- */

const avisar = texto => {
  porId('compartir-aviso').textContent = texto;
};

function habilitarImagen(si) {
  porId('boton-compartir-imagen').disabled = !si;
  porId('boton-descargar').disabled = !si;
}

async function actualizarVista() {
  const turno = ++estado.dibujo;
  estado.lienzo = null;
  habilitarImagen(false);
  avisar('');
  const lienzo = await dibujarImagen(estado.nombre, estado.formato, estado.acabado, estado.pieza);
  if (turno !== estado.dibujo) return;
  estado.lienzo = lienzo;
  lienzo.setAttribute('role', 'img');
  lienzo.setAttribute('aria-label', `Vista previa: ${porId('que-imagen').selectedOptions[0].textContent}`);
  porId('vista-previa').replaceChildren(lienzo);
  habilitarImagen(true);
}

function llenarPiezas() {
  porId('que-imagen').replaceChildren(...piezas().map(pieza => {
    const opcion = crear('option', '', pieza.nota ? `${pieza.rotulo}: ${pieza.nota.titulo}` : 'Portada con las noticias principales');
    opcion.value = pieza.id;
    return opcion;
  }));
  estado.pieza = 'portada';
}

/* Imágenes sin armar la portada: no hace falta poner un nombre */
async function abrirImagenes() {
  const boton = porId('boton-imagenes');
  boton.disabled = true;
  porId('aviso-carga').hidden = true;
  try {
    estado.edicion = await cargarEdicion(estado.sigla);
    estado.nombre = limpiarNombre(porId('nombre').value);
    abrirCompartir();
  } catch (error) {
    console.error(error);
    mostrarErrorDeCarga();
  } finally {
    boton.disabled = false;
  }
}

function abrirCompartir() {
  llenarPiezas();
  porId('compartir').showModal();
  actualizarVista();
}

function elegirFormato(boton) {
  estado.formato = boton.dataset.formato;
  for (const pestana of document.querySelectorAll('[role="tab"]')) {
    const elegida = pestana === boton;
    pestana.setAttribute('aria-selected', String(elegida));
    pestana.tabIndex = elegida ? 0 : -1;
  }
  porId('vista-previa').setAttribute('aria-labelledby', boton.id);
  actualizarVista();
}

function teclaEnPestana(evento) {
  if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
  evento.preventDefault();
  const pestanas = [...document.querySelectorAll('[role="tab"]')];
  const paso = evento.key === 'ArrowRight' ? 1 : -1;
  const otra = pestanas[(pestanas.indexOf(evento.currentTarget) + paso + pestanas.length) % pestanas.length];
  otra.focus();
  elegirFormato(otra);
}

const obtenerPng = lienzo => new Promise(resolver => lienzo.toBlob(resolver, 'image/png'));

const NOMBRES_FORMATO = { vertical: 'post-instagram', historia: 'historia-instagram', post: 'cuadrada' };
const nombreArchivo = (pieza = estado.pieza) => `gaceta-${estado.edicion.fecha}-${estado.edicion.codigo.toLowerCase()}-${pieza}-${NOMBRES_FORMATO[estado.formato]}.png`;

function bajarArchivo(archivo) {
  const enlace = crear('a');
  enlace.href = URL.createObjectURL(archivo);
  enlace.download = archivo.name;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 2000);
}

async function crearArchivo() {
  if (!estado.lienzo) return null;
  const png = await obtenerPng(estado.lienzo);
  return png ? new File([png], nombreArchivo(), { type: 'image/png' }) : null;
}

async function descargarImagen() {
  const archivo = await crearArchivo();
  if (!archivo) return avisar('No se pudo generar la imagen.');
  bajarArchivo(archivo);
  avisar('Imagen descargada.');
}

async function descargarTodas() {
  const boton = porId('boton-todas');
  const { formato, acabado, nombre } = estado;
  const todas = piezas();
  boton.disabled = true;
  try {
    for (const [i, pieza] of todas.entries()) {
      if (!porId('compartir').open || formato !== estado.formato) return avisar('Descarga detenida.');
      avisar(`Descargando ${i + 1} de ${todas.length}…`);
      const png = await obtenerPng(await dibujarImagen(nombre, formato, acabado, pieza.id));
      if (!png) return avisar('No se pudo generar una de las imágenes.');
      bajarArchivo(new File([png], nombreArchivo(`${String(i + 1).padStart(2, '0')}-${pieza.id}`), { type: 'image/png' }));
      await new Promise(resolver => setTimeout(resolver, 350)); // el navegador pierde descargas si van pegadas
    }
    avisar(`Listo: ${todas.length} imágenes. Si falta alguna, permití las descargas múltiples en el navegador.`);
  } finally {
    boton.disabled = false;
  }
}

async function compartirImagen() {
  const archivo = await crearArchivo();
  if (!archivo) return avisar('No se pudo generar la imagen.');
  if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo], title: 'La Gaceta Artificial' });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  bajarArchivo(archivo);
  avisar('Este navegador no comparte imágenes: la descargamos para que la subas.');
}

function textoParaCopiar() {
  const elegida = piezas().find(una => una.id === estado.pieza);
  if (elegida?.nota) return `${elegida.nota.titulo}\n\n${elegida.nota.texto}\n\nFuente: ${elegida.nota.medio}\n${elegida.nota.url}\n\nLa Gaceta Artificial · TuimagenStudios\nhttps://tuimagenstudios.com/`;
  const noticias = noticiasDeImagen().map(({ nota }) => `• ${nota.titulo}\n${nota.url}`);
  return [titularDeImagen(estado.nombre), ...noticias, 'La Gaceta Artificial · TuimagenStudios\nhttps://tuimagenstudios.com/'].join('\n\n');
}

function copiarALaAntigua(texto) {
  const area = crear('textarea', 'copia-oculta');
  area.value = texto;
  porId('compartir').append(area);
  area.select();
  const copiado = document.execCommand('copy');
  area.remove();
  return copiado;
}

async function copiarTexto() {
  const texto = textoParaCopiar();
  let copiado = true;
  try {
    await navigator.clipboard.writeText(texto);
  } catch (error) {
    copiado = copiarALaAntigua(texto);
  }
  porId('boton-copiar').focus();
  avisar(copiado ? '¡Texto copiado!' : 'No se pudo copiar el texto.');
}

function iniciarCompartir() {
  for (const boton of document.querySelectorAll('.abrir-compartir')) boton.addEventListener('click', abrirCompartir);
  for (const pestana of document.querySelectorAll('[role="tab"]')) {
    pestana.addEventListener('click', () => elegirFormato(pestana));
    pestana.addEventListener('keydown', teclaEnPestana);
  }
  for (const radio of document.querySelectorAll('input[name="acabado"]')) {
    radio.addEventListener('change', () => {
      estado.acabado = radio.value;
      actualizarVista();
    });
  }
  porId('cerrar-compartir').addEventListener('click', () => porId('compartir').close());
  porId('boton-compartir-imagen').addEventListener('click', compartirImagen);
  porId('boton-descargar').addEventListener('click', descargarImagen);
  porId('boton-todas').addEventListener('click', descargarTodas);
  porId('boton-imagenes').addEventListener('click', abrirImagenes);
  porId('que-imagen').addEventListener('change', evento => {
    estado.pieza = evento.target.value;
    actualizarVista();
  });
  porId('boton-copiar').addEventListener('click', copiarTexto);
}

/* ---------- Arranque ---------- */

function conectarBotones() {
  porId('formulario').addEventListener('submit', pedirPortada);
  porId('nombre').addEventListener('input', actualizarPrueba);
  porId('boton-volver').addEventListener('click', volverAEntrada);
  porId('boton-pdf').addEventListener('click', () => window.print());
}

/* Música de época. Los navegadores no dejan sonar nada hasta que la persona toca la página:
   se intenta al abrir y, si no se puede, arranca con el primer toque o tecla. */
function iniciarMusica() {
  const audio = porId('musica');
  const boton = porId('boton-musica');
  const caja = porId('caja-musica') || boton;
  let quiere = true;
  try { quiere = localStorage.getItem('gaceta-musica') !== 'no'; } catch { /* sin memoria: arranca con música */ }

  /* Volumen de 1 a 10. El iPhone no deja cambiar audio.volume: ahí se baja con Web Audio. */
  const TOPE = 10;
  let nivel = 4;
  try { const n = Number(localStorage.getItem('gaceta-volumen')); if (n >= 1 && n <= TOPE) nivel = Math.round(n); } catch { /* queda el de fábrica */ }
  audio.volume = .5;
  const esIphone = audio.volume !== .5 || /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let contexto = null, ganancia = null;
  const aplicarVolumen = () => {
    const fuerza = (nivel / TOPE) ** 2;
    if (ganancia) ganancia.gain.value = fuerza; else audio.volume = fuerza;
    if (!porId('musica-nivel')) return;
    porId('musica-nivel').textContent = `${nivel}/${TOPE}`;
    porId('musica-bajar').setAttribute('aria-disabled', String(nivel === 1));
    porId('musica-subir').setAttribute('aria-disabled', String(nivel === TOPE));
  };
  const prepararIphone = () => {
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!esIphone || !Contexto) return;
    if (!contexto) {
      contexto = new Contexto();
      ganancia = contexto.createGain();
      contexto.createMediaElementSource(audio).connect(ganancia).connect(contexto.destination);
      audio.volume = 1;
      aplicarVolumen();
    }
    contexto.resume().catch(() => {});
  };
  const mover = paso => {
    nivel = Math.min(TOPE, Math.max(1, nivel + paso));
    aplicarVolumen();
    try { localStorage.setItem('gaceta-volumen', String(nivel)); } catch { /* no se recuerda */ }
  };
  porId('musica-bajar')?.addEventListener('click', () => mover(-1));
  porId('musica-subir')?.addEventListener('click', () => mover(1));
  aplicarVolumen();

  const pintar = () => {
    boton.setAttribute('aria-pressed', String(!audio.paused));
    porId('musica-texto').innerHTML = `${audio.paused ? 'Poner' : 'Quitar'}<span class="musica-palabra"> música</span>`;
    if (porId('musica-volumen')) porId('musica-volumen').hidden = audio.paused;
  };
  const sonar = () => { prepararIphone(); return audio.play().then(soltar).catch(() => {}); };
  const primerToque = evento => { if (!caja.contains(evento.target)) sonar(); };
  function soltar() {
    document.removeEventListener('click', primerToque, true);
    document.removeEventListener('keydown', primerToque, true);
  }

  audio.addEventListener('play', pintar);
  audio.addEventListener('pause', pintar);
  boton.addEventListener('click', () => {
    quiere = audio.paused;
    try { localStorage.setItem('gaceta-musica', quiere ? 'si' : 'no'); } catch { /* no se recuerda */ }
    soltar();
    if (quiere) sonar(); else audio.pause();
  });
  let sonaba = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { sonaba = !audio.paused; audio.pause(); }
    else if (sonaba && quiere) sonar();
  });

  if (!quiere) return;
  document.addEventListener('click', primerToque, true);
  document.addEventListener('keydown', primerToque, true);
  if (!esIphone) sonar(); /* el iPhone exige un toque antes */
}

async function iniciar() {
  document.querySelectorAll('img').forEach(marcarSiFalta);
  conectarBotones();
  iniciarSelector();
  iniciarCompartir();
  iniciarMusica();
  iniciarVidriera();
  actualizarPrueba();
  await cargarDatos();
  porId('entrada-fecha').textContent = estado.edicion.fechaTexto;
  iniciarTeletipo();
  iniciarFondo();
}

const listo = iniciar();
listo.catch(error => {
  console.error(error);
  mostrarErrorDeCarga();
});

window.__gaceta = {
  async mostrarPortada(nombre, sigla = 'AR') {
    await listo;
    estado.sigla = sigla;
    estado.edicion = await cargarEdicion(sigla);
    presentarPortada(limpiarNombre(nombre) || 'Tu nombre');
  },
  dibujarImagen
};
