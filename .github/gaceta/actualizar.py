"""Renueva La Gaceta Artificial con GDELT y canales RSS públicos (gratis, sin claves).
Uso: python actualizar.py CARPETA_DE_DATOS ARCHIVO.json [--paises AR,CL]
ARCHIVO.json guarda los títulos de IA de los últimos días, para bajar en cada corrida solo lo nuevo.
Usa el título publicado por cada medio, con su nombre y enlace; no redacta ni inventa.
Si un país falla, conserva su última edición. Si falla lo principal, no cambia nada.
GDELT permite cualquier uso si se lo cita con enlace: el crédito de la página no se quita."""
import argparse, concurrent.futures, datetime as dt, gzip, html, json, os, pathlib, re, sys, time, unicodedata
import urllib.error, urllib.parse, urllib.request
import email.utils, xml.etree.ElementTree as ET

ARG = dt.timezone(dt.timedelta(hours=-3))
MESES = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split()
DIAS = 'Lunes Martes Miércoles Jueves Viernes Sábado Domingo'.split()

# sigla: (país, capital, búsqueda, palabras que muestran que la noticia es de ahí, dominio)
PAISES = {
 'AR': ('Argentina', 'Buenos Aires', 'Argentina OR argentino OR argentina', r'argentin|buenos aires|bonaerense|conicet|milei\b', '.ar'),
 'BO': ('Bolivia', 'Sucre', 'Bolivia OR boliviano OR boliviana', r'bolivia|santa cruz de la sierra|cochabamba', '.bo'),
 'BR': ('Brasil', 'Brasilia', 'Brasil OR brasileño OR brasileña', r'brasil|lula\b|s[aã]o paulo|r[ií]o de janeiro', '.br'),
 'CL': ('Chile', 'Santiago', 'Chile OR chileno OR chilena', r'chile|valpara[ií]so|biob[ií]o|antofagasta', '.cl'),
 'CO': ('Colombia', 'Bogotá', 'Colombia OR colombiano OR colombiana', r'colombia|bogot[aá]|medell[ií]n|barranquilla|mintic', '.co'),
 'CR': ('Costa Rica', 'San José', '"Costa Rica" OR costarricense', r'costa rica|costarricense|\bccss\b|\bmicitt\b|\bucr\b', '.cr'),
 'EC': ('Ecuador', 'Quito', 'Ecuador OR ecuatoriano OR ecuatoriana', r'ecuador|ecuatorian|quito\b|guayaquil', '.ec'),
 'SV': ('El Salvador', 'San Salvador', '"El Salvador" OR salvadoreño', r'(?-i:El Salvador)|salvadore[nñ]|bukele', '.sv'),
 'ES': ('España', 'Madrid', 'España OR español OR española', r'espa[nñ]a\b|(?<!en )espa[nñ]ol|madrid|catalu[nñ]a|andaluc[ií]a|galicia', '.es'),
 'GT': ('Guatemala', 'Ciudad de Guatemala', 'Guatemala OR guatemalteco OR guatemalteca', r'guatemal', '.gt'),
 'HN': ('Honduras', 'Tegucigalpa', 'Honduras OR hondureño OR hondureña', r'hondur|tegucigalpa|san pedro sula', '.hn'),
 'MX': ('México', 'Ciudad de México', 'México OR mexicano OR mexicana', r'(?<!nuevo )m[eé]xic|cdmx|sheinbaum|jalisco|nuevo le[oó]n|\bunam\b', '.mx'),
 'NI': ('Nicaragua', 'Managua', 'Nicaragua OR nicaragüense', r'nicarag|managua', '.ni'),
 'PA': ('Panamá', 'Ciudad de Panamá', 'Panamá OR panameño OR panameña', r'panam[aá]\b|paname[nñ]', '.pa'),
 'PY': ('Paraguay', 'Asunción', 'Paraguay OR paraguayo OR paraguaya', r'paragua|asunci[oó]n|\bmitic\b', '.py'),
 'PE': ('Perú', 'Lima', 'Perú OR peruano OR peruana', r'\bper[uú]\b|peruan|\blima\b|indecopi', '.pe'),
 'PR': ('Puerto Rico', 'San Juan', '"Puerto Rico" OR puertorriqueño OR boricua', r'puerto rico|puertorrique|boricua|\bupr\b', '.pr'),
 'DO': ('República Dominicana', 'Santo Domingo', '"República Dominicana" OR dominicano OR dominicana', r'dominican|santo domingo|\brd\b|\bindotel\b', '.do'),
 'UY': ('Uruguay', 'Montevideo', 'Uruguay OR uruguayo OR uruguaya', r'urugua|montevideo|udelar', '.uy'),
 'VE': ('Venezuela', 'Caracas', 'Venezuela OR venezolano OR venezolana', r'venezuel|venezolan|caracas', '.ve'),
}
REGION_PALABRAS = r'am[eé]rica latina|latinoam[eé]rica|latinoamerican|iberoam[eé]rica|\bbid\b|\bcepal\b|centroam[eé]rica'
MUNDO = re.compile(r'\b(?:openai|anthropic|google|meta\b|microsoft|nvidia|apple|europa|europe|uni[oó]n europea|china|estados unidos|ee\.? ?uu|\bonu\b|unesco|trump|jap[oó]n|corea|india\b|reino unido|mundial|global)', re.I)
ES_IA = re.compile(r'inteligencia artificial|\b(?:IA|AI|LLMs?|Grok|Qwen|GPT-?\d\w*|Copilot|DeepMind|Mistral AI)\b|chatbot|ChatGPT|OpenAI|Anthropic|Claude|Gemini|DeepSeek|deepfake|robot|aprendizaje autom[aá]tico|redes? neuronales?|modelo[s]? de lenguaje|visi[oó]n artificial', re.I)
ES_MODELO = re.compile(r'\b(?:GPT-?\s?\d|(?:ChatGPT|Claude|Gemini|DeepSeek|Mistral|Llama|Qwen|Grok|Copilot|Muse|Veo \d|Sora|Midjourney|Codex|modelos? de (?:IA|lenguaje|inteligencia artificial))\b)', re.I)
ES_LANZAMIENTO = re.compile(r'\b(lanza|lanz[oó]|presenta|present[oó]|estrena|libera|llega|nuevo modelo|nueva versi[oó]n|ya est[aá] disponible|despliega|incorpora|a[nñ]ade|se actualiza|nueva funci[oó]n|ahora puede)\b', re.I)
AVANCE = re.compile(r'\b(?:descubren?|desarrollan?|logran?|detectan?|diagnostican?|demuestran?|crean?|avance|supera|mejora|permite|consigue|aprende|reduce|diseñan?|identifica|automatiza|nueva herramienta|ya puede|por primera vez)\b', re.I)
MUNDO_IA = re.compile(r'\b(?:investigadores|cient[ií]ficos|rob[oó]tica|robots?|laboratorio|estudio|DeepMind|ChatGPT|Claude|Gemini|DeepSeek|Grok|Qwen)\b', re.I)
# Chismes, apuestas, publicidad, opinión, sucesos delicados y notas que no son noticia
NO_VA = re.compile(r'hor[oó]scopo|farándula|farandula|novia|exnovi|hot\b|desnud|sexual|porno|pack\b|zodiac|loter[ií]a|quiniela|apuesta|casino|pron[oó]stico|'
                   r'black friday|oferta|descuento|patrocinad|publirreportaje|opini[oó]n|editorial|columna|carta (al|del) |podcast|en vivo|minuto a minuto|'
                   r'acciones? (de|para) comprar|invertir en|precio de la acci[oó]n|bitcoin|cripto|suicid|asesin|violaci[oó]n|abus|menor(es)? |pedofil|'
                   r'prompts?\b|trucos?|c[oó]mo (hacer|crear|usar)|los \d+ mejores|qu[eé] es |seg[uú]n la IA|seg[uú]n la inteligencia artificial|la IA (predice|revela|imagina|elige|respondi[oó])|'
                   r'as[ií] (se ver[ií]a|ser[ií]a)|ChatGPT (dice|predice|revela|respondi[oó])|partido|goles?\b|mundial 20|fichaje|gu[ií]a de|curso|diplomado|maestr[ií]a|webinar|'
                   r'meme|viral|linkbuilding|smartphone|tel[eé]fonos? con|serie [A-Z]\d|\bnosotros\b|nuestr[oa]|\bme \b|ESBUEN|country manager|ag[eé]ntica|or[aá]culo|'
                   r'femicid|homicid|matar|mat[oó]\b|crimen|^video|^entrevista|\||¡|\(\d+ de \d+\)|navidad|navide|le[oó]n xiv|\bpapa\b|le preguntamos|pregunt[aeéó]\w* a (la|una) |superclásico|serie a\b', re.I)
MEDIOS_NO = re.compile(r'facebook|instagram|youtube|tiktok|reddit|linkedin|x\.com|pr newswire|business wire|globenewswire|msn\b|softonic|infobae trends|wikipedia|'
                       r'marketscreener|tradingview|investing\.com|vietnam|\bVOV\b|telesur|\bRT en|sputnik|xinhua|prensa latina|MEXC|bitget|binance|kucoin', re.I)
TEMAS = [ # tema que se muestra, grabado, palabras
 ('leyes y justicia', 'ley', r'\bley(es)?\b|regul|senado|diputad|congreso|norma|juez|justicia|tribunal|judicial|decreto|constituci|legisl|demanda'),
 ('salud', 'salud', r'salud|m[eé]dic|hospital|pacient|c[aá]ncer|diagn[oó]st|enfermedad|cl[ií]nic|farmac'),
 ('educación', 'escuela', r'educa|escuel|universi|estudiant|docent|alumn|aula|profesor|capacita|formaci[oó]n|colegio'),
 ('imágenes y noticias falsas', 'lupa', r'deepfake|fals[oa]|desinform|bulo|fake|verific|manipulad|clonan|\bvoz\b'),
 ('seguridad', 'escudo', r'ciber|segurid|ataque|fraude|estafa|hacker|polic|delito|defensa|militar'),
 ('chips y centros de datos', 'chip', r'chip|centro de datos|centros de datos|data center|nvidia|servidor|semicond|supercomput|energ'),
 ('robots', 'robot', r'robot|humanoid|dron|aut[oó]nom'),
 ('trabajo y empresas', 'maquina', r'empresa|empleo|trabaj|laboral|pyme|econom|productiv|industri|banc|financ|inversi|negocio|startup|merca|pib'),
 ('celulares y aplicaciones', 'telefono', r'whatsapp|celular|tel[eé]fono|aplicaci|\bapp\b|asistente|chatbot|iphone|android'),
 ('investigación', 'ojo', r'investig|cient[ií]f|ciencia|estudio|informe|encuesta|descubr'),
 ('el mundo', 'mundo', r'china|estados unidos|ee\. ?uu|europa|\bonu\b|unesco|internacional|global|acuerdo|cumbre'),
]
GRABADO_LIBRE = ['globo', 'mundo', 'robot', 'chip', 'ojo', 'lupa']

def plano(t): return ''.join(c for c in unicodedata.normalize('NFD', t.lower()) if unicodedata.category(c) != 'Mn')

VACIAS = set('inteligencia artificial para como sobre desde entre hasta esta este estos estas tras segun contra donde cuando pero mas las los del una uno con por que sus ante'.split())
def claves(t): return {p[:6] for p in re.findall(r'[a-z0-9]{4,}', plano(t)) if p not in VACIAS}
PAIS_CLAVES = set()
def parecidas(a, b, estricto=False):
    a, b = claves(a), claves(b)
    if estricto and len((a & b) - PAIS_CLAVES) >= 3: return True
    return bool(a and b) and len(a & b) / min(len(a), len(b)) >= .5

PAIS_CLAVES.update(*(claves(v[0] + ' ' + v[2].replace('OR', '')) for v in PAISES.values()))

def fecha_es(d): return f'{d.day} de {MESES[d.month - 1]}'

BASE = 'https://storage.googleapis.com/data.gdeltproject.org/gdeltv3/gal/'
UTC = dt.timezone.utc

def bajar(momento):
    """Un archivo de GDELT. Devuelve None si a ese minuto no le tocaba archivo."""
    for intento in range(3):
        try:
            with urllib.request.urlopen(f'{BASE}{momento:%Y%m%d%H%M}00.gal.json.gz', timeout=40) as r: crudo = gzip.decompress(r.read())
            break
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
        except (OSError, EOFError): pass
        time.sleep(2 * intento + 1)
    else: raise RuntimeError(f'no se pudo bajar {momento:%d/%m %H:%M}')
    notas = []
    for renglon in crudo.splitlines():
        if b'"es"' not in renglon: continue
        try: n = json.loads(renglon)
        except ValueError: continue
        titulo = re.sub(r'\s+', ' ', html.unescape(n.get('title') or '')).strip()
        if n.get('lang') != 'es' or not ES_IA.search(titulo) or not str(n.get('url', '')).startswith('https://'): continue
        medio = nombre_medio(n.get('outletName') or '', n.get('domain') or '')
        notas.append(dict(titulo=limpiar_titulo(titulo, medio, n.get('outletName') or '', n['domain']), medio=medio, sitio=n['domain'], url=n['url'], cuando=n['date']))
    return notas

def nombre_medio(nombre, dominio):
    corto = re.split(r'\s+[-|–—•:]\s+|\s*\|\s*', re.sub(r'^(https?://)?(www\.)?', '', html.unescape(nombre)).rstrip('/').strip())[0].strip()
    return corto if 2 <= len(corto) <= 34 else dominio

def limpiar_titulo(t, medio, nombre, dominio):
    """Quita el nombre del medio pegado al final del título."""
    raiz = plano(dominio.split('.')[0]).replace('-', '')
    for _ in range(3):
        m = re.match(r'(.{20,}?)\s+[-|–—•»:]\s+([^|–—•»]{2,70})$', t)
        if not m: break
        cola = plano(m[2]).replace(' ', '')
        if cola in plano(nombre).replace(' ', '') or plano(medio).replace(' ', '') in cola or raiz in cola or cola in raiz or ('|' in t[len(m[1]):] and len(m[2]) < 35): t = m[1].strip()
        else: break
    return t.rstrip('. ') if not t.endswith('...') else t

RSS = {
    "Xataka": "https://www.xataka.com/tag/inteligencia-artificial/rss2.xml",
    "Hipertextual": "https://hipertextual.com/feed",
    "WWWhat's new": "https://wwwhatsnew.com/feed/",
    "Genbeta": "https://www.genbeta.com/index.xml",
    "Computer Hoy": "https://computerhoy.20minutos.es/rss/",
    "WIRED": "https://es.wired.com/feed/rss",
    "MuyComputer": "https://www.muycomputer.com/feed/",
    "Infobae": "https://www.infobae.com/arc/outboundfeeds/rss/category/tecno/",
    "MIT Technology Review en español": "https://www.technologyreview.es/feed/",
    "OpenAI": "https://openai.com/es-ES/news/rss.xml",
    "Google Latinoamérica": "https://blog.google/intl/es-419/rss/",
    "La Nación": "https://www.lanacion.com.ar/arc/outboundfeeds/rss/category/tecnologia/",
    "El País": "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/tecnologia/portada",
    "Xataka México": "https://www.xataka.com.mx/index.xml",
    "FayerWayer": "https://www.fayerwayer.com/arc/outboundfeeds/rss/",
    "ENTER.CO": "https://www.enter.co/feed/",
    "El Tiempo": "https://www.eltiempo.com/rss/tecnosfera.xml",
    "Clarín": "https://www.clarin.com/rss/tecnologia/",
}

def leer_rss(medio, canal, ahora):
    pedido = urllib.request.Request(canal, headers={'User-Agent': 'LaGacetaArtificial/1.0 (+https://cofrep.com/gaceta/)'})
    with urllib.request.urlopen(pedido, timeout=10) as respuesta:
        xml = respuesta.read(4_000_001)
    if len(xml) > 4_000_000 or b'<!DOCTYPE' in xml.upper():
        raise ValueError('XML no admitido')
    dominio = urllib.parse.urlsplit(canal).hostname.removeprefix('www.')
    if medio == 'El País': dominio = 'elpais.com'
    notas = []
    for item in ET.fromstring(xml).findall('.//item')[:150]:
        titulo = ' '.join(html.unescape(item.findtext('title') or '').split())
        if not ES_IA.search(titulo): continue
        url = (item.findtext('link') or '').strip()
        fecha = (item.findtext('pubDate') or '').strip()
        try:
            enlace = urllib.parse.urlsplit(url)
            host = enlace.hostname or ''
            if enlace.scheme != 'https' or not (host == dominio or host.endswith('.' + dominio)): continue
            cuando = dt.datetime.fromisoformat(fecha) if fecha[:4].isdigit() else email.utils.parsedate_to_datetime(fecha)
            if not cuando.tzinfo or not ahora - dt.timedelta(days=14) < cuando <= ahora: continue
        except (ValueError, TypeError, OverflowError):
            continue
        notas.append(dict(titulo=limpiar_titulo(titulo, medio, medio, dominio), medio=medio,
                          sitio=dominio, url=url, cuando=cuando.astimezone(UTC).isoformat()))
    return notas

def canales(ahora):
    notas = []
    with concurrent.futures.ThreadPoolExecutor(6) as grupo:
        tareas = {grupo.submit(leer_rss, m, url, ahora): m for m, url in RSS.items()}
        for tarea, medio in tareas.items():
            try: notas.extend(tarea.result())
            except Exception as e: print(f'RSS omitido: {medio} ({type(e).__name__})')
    print(f'RSS: {len(notas)} titulares de IA en {len(set(n["medio"] for n in notas))} medios.')
    return notas

def ponerse_al_dia(ruta):
    """Suma al archivo lo publicado desde la última corrida (hasta 10 días la primera vez)."""
    ahora = dt.datetime.now(UTC).replace(second=0, microsecond=0)
    viejo = json.loads(ruta.read_text(encoding='utf-8')) if ruta.exists() else dict(hasta=None, notas=[])
    desde = max(dt.datetime.fromisoformat(viejo['hasta']) - dt.timedelta(minutes=45), ahora - dt.timedelta(days=10)) if viejo['hasta'] else ahora - dt.timedelta(days=10)
    minutos = [desde + dt.timedelta(minutes=k) for k in range(int((ahora - desde).total_seconds() // 60))]
    # GDELT publica en los minutos 1 y 2 de cada cuarto de hora; miro también los vecinos
    minutos = [m for m in minutos if m.minute % 15 in (0, 1, 2, 3)]
    def uno(m):
        try: return bajar(m)
        except RuntimeError as e: return e
    with concurrent.futures.ThreadPoolExecutor(8) as grupo: tandas = list(grupo.map(uno, minutos))
    hechos = [t for t in tandas if isinstance(t, list)]; errores = [t for t in tandas if isinstance(t, RuntimeError)]
    if len(errores) > max(3, len(hechos) / 5) or (len(minutos) > 60 and not hechos): sys.exit(f'GDELT no respondió bien ({len(errores)} fallas). No se cambió nada.')
    limite, unicas, enlaces = ahora - dt.timedelta(days=14), {}, set()
    for n in canales(ahora) + viejo['notas'] + [n for t in hechos for n in t]:
        try: cuando = dt.datetime.fromisoformat(n['cuando'].replace('Z', '+00:00'))
        except ValueError: continue
        url = n['url'].split('#')[0].rstrip('/')
        if limite < cuando <= ahora and url not in enlaces:
            enlaces.add(url)
            unicas.setdefault((n['sitio'].removeprefix('www.'), plano(n['titulo'])), n)
    print(f'{len(hechos)} archivos nuevos, {len(errores)} con error, {len(unicas)} títulos de IA guardados.')
    return dict(hasta=ahora.isoformat(), notas=list(unicas.values()))

NOTAS = []
def recientes(dias):
    limite = dt.datetime.now(UTC) - dt.timedelta(days=dias)
    return [n for n in NOTAS if n['cuando'] > limite]

CONOCIDOS = re.compile(r'el pa[ií]s|infobae|\befe\b|bbc|cnn|la naci[oó]n|clar[ií]n|el mundo|forbes|xataka|reuters|\bdw\b|france 24|euronews|el tiempo|el comercio|primicias|prensa libre|'
                       r'la tercera|el universo|la rep[uú]blica|abc|el economista|el observador|la vanguardia|p[aá]gina|bloomberg|el espectador|teleamazonas|el heraldo|la prensa|5d[ií]as|europa press|wired', re.I)
def sirve(n):
    t = n['titulo']
    return (25 <= len(t) <= 135 and not t.endswith(('...', '…')) and ES_IA.search(t) and not NO_VA.search(t) and not t.isupper()
            and '?' not in t and t.count('“') == t.count('”') and t.count('«') == t.count('»') and t.count('"') % 2 == 0 and n['medio'] and not MEDIOS_NO.search(n['medio']) and n['url'].startswith('https://')
            and not re.search(r'\b(the|and|with|for|da|não|uma|com|em|na|il|di)\b', t.lower()))

def agrupar(notas):
    """Junta la misma noticia contada por varios medios; más medios = más importante."""
    grupos = []
    for n in notas:
        for g in grupos:
            if parecidas(n['titulo'], g[0]['titulo']): g.append(n); break
        else: grupos.append([n])
    return grupos

def medios(g): return list(dict.fromkeys(n['medio'] for n in g))

def puntos(g):
    dias = (dt.datetime.now(dt.timezone.utc) - max(n['cuando'] for n in g)).total_seconds() / 86400
    return 2 * min(len(medios(g)), 6) + (2 if any(CONOCIDOS.search(m) for m in medios(g)) else 0) - dias

def ficha(g, usados, region=False):
    n = min(g, key=lambda x: (len(x['titulo']) > 110, not CONOCIDOS.search(x['medio']), -x['cuando'].timestamp()))
    tema, img = 'tecnología', None
    for nombre, grabado, palabras in TEMAS:
        if re.search(palabras, n['titulo'], re.I): tema, img = nombre, grabado; break
    if not img or img in usados: img = next((x for x in ([img] if img and img not in usados else []) + GRABADO_LIBRE if x not in usados), 'globo')
    usados.add(img)
    otros = [m for m in medios(g) if m != n['medio']][:2]
    texto = f'Tema: {tema}.' + (f' También lo publicó {otros[0]}.' if len(otros) == 1 else f' También lo publicaron {otros[0]} y {otros[1]}.' if otros else '')
    d = dict(titulo=n['titulo'].removesuffix('.') if not n['titulo'].endswith('..') else n['titulo'], texto=texto, medio=n['medio'], fecha=fecha_es(n['cuando'].astimezone(ARG)), url=n['url'], img=img)
    if region: d['region'] = True
    return d, n['cuando'].astimezone(ARG).date()

def elegir(grupos, cuantas, usados, ya=(), region=False):
    fichas, fechas, vistos, temas = [], [], list(ya), set()
    limite = dt.datetime.now(UTC) - dt.timedelta(hours=24)
    hoy, anteriores = [], []
    for g in sorted(grupos, key=puntos, reverse=True):
        (hoy if any(n['cuando'] >= limite for n in g) else anteriores).append(g)
    # Primera vuelta: variar tema y medio dentro de las últimas 24 h antes de buscar notas anteriores.
    elegidos = set()
    for g, variada in ((g, v) for tanda in (hoy, anteriores) for v in (True, False) for g in tanda):
        if len(fichas) == cuantas: break
        tema = next((t for t, _, pal in TEMAS if re.search(pal, g[0]['titulo'], re.I)), None)
        if variada and ((tema and tema in temas) or all(n['medio'] in elegidos for n in g)): continue
        if any(parecidas(n['titulo'], v, True) for n in g[:4] for v in vistos): continue
        frescas = [n for n in g if n['cuando'] >= limite]
        f, d = ficha(frescas or g, usados, region); fichas.append(f); fechas.append(d); vistos.append(f['titulo'])
        temas.add(tema); elegidos.add(f['medio'])
    return fichas, fechas

def rango(desde, hasta):
    if desde == hasta: return f'Noticias del {fecha_es(hasta)} de {hasta.year}'
    if (desde.month, desde.year) == (hasta.month, hasta.year): return f'Noticias del {desde.day} al {fecha_es(hasta)} de {hasta.year}'
    return f'Noticias del {fecha_es(desde)}' + (f' de {desde.year}' if desde.year != hasta.year else '') + f' al {fecha_es(hasta)} de {hasta.year}'

def guardar(ruta, datos):
    tmp = ruta.with_suffix('.tmp')
    tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding='utf-8')
    os.replace(tmp, ruta)

def pais_edicion(sigla, regionales):
    pais, capital, consulta, palabras, dominio = PAISES[sigla]
    otros = re.compile(r'\b(?:' + '|'.join(v[3] for k, v in PAISES.items() if k != sigla) + ')', re.I)
    propia = re.compile(r'\b(?:' + palabras + ')', re.I)
    for dias in (4, 12):
        todas = [n for n in recientes(dias) if propia.search(n['titulo']) or n['sitio'].endswith(dominio)]
        locales = [n for n in todas if sirve(n) and propia.search(n['titulo'])]
        # Un medio del país puede contar algo local sin nombrarlo: vale si no nombra a otro país
        locales += [n for n in todas if sirve(n) and n not in locales and n['sitio'].endswith(dominio)
                    and not otros.search(n['titulo']) and not MUNDO.search(n['titulo']) and re.search(r'gobierno|ministeri|municip|senado|diputad|alcald|provincia|universidad|hospital', n['titulo'], re.I)]
        grupos = agrupar(locales)
        if len(grupos) >= 3: break
    usados = set()
    fichas, fechas = elegir(grupos, 3, usados)
    if len(fichas) < 3:
        f2, d2 = elegir(regionales, 3 - len(fichas), usados, [f['titulo'] for f in fichas], True)
        fichas += f2; fechas += d2
    if len(fichas) < 3: raise RuntimeError('no hay tres noticias confiables')
    fuente = dict(medio='GDELT y RSS', url='https://www.gdeltproject.org/')
    todas = [n for n in recientes(7) if propia.search(n['titulo']) or n['sitio'].endswith(dominio)]
    cifras = [dict(n=str(len(todas)), t=f'títulos sobre IA de {pais} encontramos en los últimos 7 días', **fuente),
              dict(n=str(len(set(n['medio'] for n in todas))), t='medios distintos los publicaron', **fuente)]
    if len(todas) < 5: # casi nada del país: cifras de la región, sin repetir las generales
        semana = recientes(7); region = [n for n in semana if re.search(REGION_PALABRAS, n['titulo'], re.I)]
        cifras = [dict(n=str(len(region)), t='títulos sobre IA nombran a América Latina esta semana', **fuente),
                  dict(n=str(len(set(n['sitio'] for n in semana))), t='medios en español publicaron sobre IA esta semana', **fuente)]
    return dict(pais=pais, codigo=sigla, capital=capital, rango=rango(min(fechas), max(fechas)), nacionales=fichas, cifras=cifras)

def fecha_de_texto(t, hoy):
    """'22 de diciembre' -> fecha; si caería en el futuro, es del año pasado."""
    d, mes = re.match(r'(\d+) de (\w+)', t).groups()
    f = dt.date(hoy.year, MESES.index(mes) + 1, int(d))
    return f if f <= hoy else f.replace(year=hoy.year - 1)

def modelos_nuevos(lanzamientos, anteriores, hoy):
    """Tres novedades: primero las últimas 48 horas, luego se amplía hasta 14 días.
    Una semana sin modelos nuevos (las fiestas, por ejemplo) no tiene que frenar todo el diario."""
    for dias in (2, 8, 14):
        fichas, fechas = elegir(agrupar(lanzamientos(dias)), 3, set())
        if len(fichas) == 3: return fichas, fechas
    for v in anteriores:
        if len(fichas) == 3: break
        if any(parecidas(v['titulo'], f['titulo'], True) for f in fichas): continue
        fichas.append(v); fechas.append(fecha_de_texto(v['fecha'], hoy))
    return fichas, fechas

def main():
    p = argparse.ArgumentParser(); p.add_argument('carpeta'); p.add_argument('archivo'); p.add_argument('--paises', default=','.join(PAISES))
    a = p.parse_args(); carpeta, ruta = pathlib.Path(a.carpeta), pathlib.Path(a.archivo)
    viejo = json.loads((carpeta / 'comun.json').read_text(encoding='utf-8'))
    hoy = dt.datetime.now(ARG).date()
    archivo = ponerse_al_dia(ruta)
    NOTAS[:] = [dict(n, cuando=dt.datetime.fromisoformat(n['cuando'].replace('Z', '+00:00'))) for n in archivo['notas']]

    # Primero lo común: si esto falla, no se toca nada
    de_un_pais = re.compile(r'\b(?:' + '|'.join(v[3] for v in PAISES.values()) + ')', re.I)
    generales = [n for n in recientes(14) if sirve(n) and not de_un_pais.search(n['titulo'])]
    limite = dt.datetime.now(UTC) - dt.timedelta(days=3)
    mundo = [n for n in generales if n['cuando'] > limite and
             (MUNDO.search(n['titulo']) or MUNDO_IA.search(n['titulo']) or AVANCE.search(n['titulo']))]
    def lanzamientos(dias):
        desde = dt.datetime.now(UTC) - dt.timedelta(days=dias)
        return [n for n in generales if n['cuando'] > desde and
                ((ES_MODELO.search(n['titulo']) and ES_LANZAMIENTO.search(n['titulo'])) or AVANCE.search(n['titulo']))]
    regionales = agrupar([n for n in recientes(8) if sirve(n) and re.search(REGION_PALABRAS, n['titulo'], re.I)])
    fm, dm = modelos_nuevos(lanzamientos, viejo.get('modelos', []), hoy)
    fw, dw = elegir(agrupar(mundo), 4, set(), [f['titulo'] for f in fm])
    if len(fw) < 4 or len(fm) < 3: sys.exit(f'No alcanzan las noticias generales ({len(fw)} de 4 y {len(fm)} de 3). No se cambió nada.')

    listas, fallas, siglas = {}, [], a.paises.split(',')
    for sigla in siglas:
        try: listas[sigla] = pais_edicion(sigla, regionales)
        except Exception as e: fallas.append(f'{sigla}: {e}')
    if len(fallas) > len(siglas) / 2: sys.exit('Fallaron demasiados países. No se cambió nada.\n' + '\n'.join(fallas))
    gd = dict(medio='GDELT y RSS', url='https://www.gdeltproject.org/')
    comun = dict(automatica=True, fecha=hoy.isoformat(), fechaTexto=f'{DIAS[hoy.weekday()]} {fecha_es(hoy)} de {hoy.year}', rango=rango(min(dw + dm), max(dw + dm)),
                 numeroUno=fw[0], mundo=fw[1:], modelos=fm, herramienta=viejo['herramienta'],
                 cifras=[dict(n=str(len(recientes(7))), t='títulos sobre IA en español encontramos esta semana', **gd), dict(n=str(len(PAISES)), t='países tienen su propia edición', medio='La Gaceta Artificial', url='https://cofrep.com/gaceta/')])
    for sigla, e in listas.items(): guardar(carpeta / f'{sigla.lower()}.json', e)
    guardar(carpeta / 'comun.json', comun)
    guardar(ruta, archivo)
    print(f'{hoy}: {len(listas)} de {len(siglas)} países renovados.')
    for f in fallas: print('Conserva la edición anterior ->', f)

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); main()
