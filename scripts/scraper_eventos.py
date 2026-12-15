#!/usr/bin/env python3
"""
Scraper de eventos desde portales de turismo regionales.
Extrae eventos con Ollama local, geocodifica con Nominatim, inserta en D1.

Uso:
  python3 scraper_eventos.py                  # todas las fuentes
  python3 scraper_eventos.py --comunidad andalucia
  python3 scraper_eventos.py --dry-run        # no inserta en D1
"""
import os
import json, urllib.request, urllib.parse, os, sys, argparse, hashlib, hmac, time, re
from datetime import datetime, timedelta
from bs4 import BeautifulSoup

# Brevo por API REST: el login SMTP daba 535 y los resúmenes no llegaban
BREVO_KEY  = os.environ.get("BREVO_API_KEY", "")
NOTIFY_TO  = "joseluisnebot@gmail.com"

API_TOKEN  = os.environ.get("CLOUDFLARE_API_TOKEN", "")
ADMIN_TOKEN = os.environ.get("ADMIN_TOKEN", "")
ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "0c4d9c91bb0f3a4c905545ecc158ec65")
DB_ID      = "458672aa-392f-4767-8d2b-926406628ba0"
D1_URL     = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/d1/database/{DB_ID}/query"
OLLAMA_URL   = "http://localhost:11434/api/generate"
OLLAMA_EMBED = "http://localhost:11434/api/embeddings"
MODEL_EXTRACT = "qwen3.5:9b"   # extracción JSON estructurado
MODEL_ENRICH  = "qwen3.5:9b"          # mejorar descripciones en español
MODEL_EMBED   = "nomic-embed-text"    # embeddings para deduplicación

HOY    = datetime.now().strftime("%Y-%m-%d")
LIMITE = (datetime.now() + timedelta(days=365)).strftime("%Y-%m-%d")

# ── Fuentes por comunidad autónoma ─────────────────────────────────────────
FUENTES = [
    # Andalucía
    {
        "id": "andalucia",
        "nombre": "Turismo Andalucía",
        "url": "https://www.andalucia.org/eventos/",
        "ciudades": ["Sevilla", "Málaga", "Cádiz", "Córdoba", "Granada",
                     "Jerez de la Frontera", "Almería", "Huelva", "Jaén"],
        "encoding": "utf-8",
    },
    {
        "id": "cordoba_agenda",
        "nombre": "Agenda Única Córdoba",
        "url": "https://agendaunica.cordoba.es/",
        "ciudades": ["Córdoba"],
        "encoding": "utf-8",
    },
    {
        "id": "jerez_agenda",
        "nombre": "Agenda Jerez",
        "url": "https://www.jerez.es/eventos",
        "ciudades": ["Jerez de la Frontera"],
        "encoding": "utf-8",
    },
    # Castilla y León
    {
        "id": "castilla_leon",
        "nombre": "Turismo Castilla y León",
        "url": "https://www.turismocastillayleon.com/es/servicios/agenda-cultural",
        "ciudades": ["Valladolid", "Zamora", "León", "Salamanca", "Burgos",
                     "Segovia", "Ávila", "Soria", "Palencia"],
        "encoding": "utf-8",
    },
    {
        # Datos abiertos de la Junta: estructurado y con coordenadas, sin Ollama.
        # Es la única fuente que trae eventos de Soria.
        "id": "castilla_leon_opendata",
        "nombre": "Open Data Junta CyL — agenda cultural",
        "url": "https://analisis.datosabiertos.jcyl.es/api/explore/v2.1/catalog/datasets/eventos-de-la-agenda-cultural-categorizados-y-geolocalizados/records",
        "ciudades": ["Valladolid", "Zamora", "León", "Salamanca", "Burgos",
                     "Segovia", "Ávila", "Soria", "Palencia"],
        "tipo": "json_api_jcyl",
    },
    {
        "id": "salamanca_agenda",
        "nombre": "Agenda Salamanca",
        "url": "https://salamanca.es/es/agenda",
        "ciudades": ["Salamanca"],
        "encoding": "utf-8",
    },
    # Región de Murcia
    {
        "id": "murcia",
        "nombre": "Turismo Región de Murcia",
        "url": "https://www.turismoregiondemurcia.es/es/agenda/",
        "ciudades": ["Murcia", "Cartagena", "Lorca", "Mazarrón", "Águilas"],
        "encoding": "latin-1",
        "recortar_desde": "Ver todos",   # quita menús y lista de pueblos (~1.700 car.)
        "fechas": "mes_dia",   # «DIC ⏎ 20» → 20/12/2026,
        "ciudad_exacta": True,   # agenda regional: no asignar Totana/Abarán/… a «Murcia»
        "parser": "mes_dia",     # lector directo (sin modelo): ver parser_mes_dia
    },
    # Castilla-La Mancha
    {
        "id": "castilla_mancha",
        "nombre": "Turismo Castilla-La Mancha",
        "url": "https://www.turismocastillalamancha.es/es/agenda/",
        "ciudades": ["Cuenca", "Toledo", "Albacete", "Ciudad Real", "Guadalajara"],
        "encoding": "utf-8",
        "retirada": "la web cambió y ya no hay una agenda cultural pública equivalente (la URL antigua da 403, también con navegador; las páginas candidatas no son una agenda de eventos). Revisado el 15/12/2026",
    },
    {
        "id": "toledo_agenda",
        "nombre": "Agenda Toledo",
        "url": "https://www.toledo.es/agenda/",
        "ciudades": ["Toledo"],
        "encoding": "utf-8",
        "navegador": True,   # carga los eventos con JavaScript
    },
    # Comunitat Valenciana
    {
        "id": "valencia",
        "nombre": "Turisme Comunitat Valenciana",
        "url": "https://www.comunitatvalenciana.com/es/eventos",
        "ciudades": ["Valencia", "Alicante", "Castellón", "Benidorm", "Dénia", "Vinaròs", "Vinaros"],
        "encoding": "utf-8",
        "retirada": "comunitatvalenciana.com/es/eventos carga los eventos con JavaScript (0 fechas en el texto); Valencia ciudad la cubre visitvalencia. Revisado el 15/12/2026",
    },
    {
        "id": "visitvalencia",
        "nombre": "Agenda Visit Valencia",
        "url": "https://www.visitvalencia.com/agenda-valencia",
        "ciudades": ["Valencia"],
        "encoding": "utf-8",
    },
    {
        "id": "vinaros_agenda",
        "nombre": "Agenda Vinaròs",
        "url": "https://www.vinaros.es/es/contenido/agenda-vinaros/agenda",
        "ciudades": ["Vinaròs"],
        "encoding": "utf-8",
    },
    # Madrid
    {
        "id": "madrid",
        "nombre": "Open Data Madrid — eventos culturales 100 días",
        "url": "https://datos.madrid.es/dataset/206974-0-agenda-eventos-culturales-100/resource/206974-0-agenda-eventos-culturales-100-json/download/206974-0-agenda-eventos-culturales-100-json.json",
        "ciudades": ["Madrid"],
        "tipo": "json_api_madrid",
    },
    # España — portal nacional
    {
        "id": "spain_info",
        "nombre": "Spain.info — agenda nacional",
        "url": "https://www.spain.info/es/agenda/",
        "ciudades": ["Sevilla", "Málaga", "Cádiz", "Córdoba", "Granada",
                     "Jerez de la Frontera", "Valladolid", "Zamora", "León",
                     "Murcia", "Cartagena", "Lorca", "Cuenca", "Toledo",
                     "Valencia", "Alicante", "Madrid", "Salamanca", "Burgos"],
        "encoding": "utf-8",
    },
    # Cataluña
    {
        "id": "girona_agenda",
        "nombre": "Agenda Girona",
        "url": "https://www.girona.cat/cultura/cat/agenda.php",
        "ciudades": ["Girona"],
        "encoding": "utf-8",
        "navegador": True,   # carga los eventos con JavaScript,
        "retirada": "los eventos se cargan con JavaScript desde la plataforma Girona Cultura: el HTML solo trae la cabecera (1.359 car., 0 eventos); girona.cat/agenda y turisme tampoco traen eventos. Hace falta su API interna. Revisado el 15/12/2026",
    },
    {
        "id": "tarragona_agenda",
        "nombre": "Agenda Tarragona",
        "url": "https://www.tarragona.cat/cultura/agenda",
        "ciudades": ["Tarragona"],
        "encoding": "utf-8",
        "navegador": True,   # carga los eventos con JavaScript
    },
    {
        "id": "lleida_agenda",
        "nombre": "Agenda Lleida",
        "url": "https://www.paeria.cat/cat/activitats/agenda.asp",
        "ciudades": ["Lleida"],
        "encoding": "iso-8859-1",
    },
    {
        "id": "barcelona_agenda",
        "nombre": "Agenda Barcelona",
        "url": "https://www.barcelona.cat/barcelonacultura/es/agenda",
        "ciudades": ["Barcelona"],
        "encoding": "utf-8",
        "retirada": "la web cambió y ya no hay una agenda cultural pública equivalente (la URL antigua da 404; las páginas candidatas no son una agenda de eventos). Revisado el 15/12/2026",
    },
    # País Vasco
    {
        "id": "bilbao_agenda",
        "nombre": "Agenda Bilbao",
        "url": "https://www.bilbaoturismo.net/BilbaoTurismo/es/agenda",
        "ciudades": ["Bilbao"],
        "encoding": "utf-8",
        "retirada": "la web cambió y ya no hay una agenda cultural pública equivalente (la URL antigua da 404; las páginas candidatas no son una agenda de eventos). Revisado el 15/12/2026",
    },
    {
        "id": "donostia_agenda",
        "nombre": "Agenda San Sebastián",
        "url": "https://www.donostia.eus/ataria/es/web/turismoa/agenda",
        "ciudades": ["San Sebastián"],
        "encoding": "utf-8",
        "retirada": "la URL devuelve la portada del Ayuntamiento (trámites); donostiakultura.eus bloquea con Cloudflare (403) y sansebastianturismo.com no responde. Revisado el 15/12/2026",
    },
    {
        "id": "vitoria_agenda",
        "nombre": "Agenda Vitoria",
        "url": "https://www.vitoria-gasteiz.org/we001/was/we001Action.do?idioma=es&accion=ficha&uid=u_agenda_inicio",
        "ciudades": ["Vitoria"],
        "encoding": "utf-8",
        "retirada": "la web cambió y ya no hay una agenda cultural pública equivalente (la URL antigua da 404; las páginas candidatas no son una agenda de eventos). Revisado el 15/12/2026",
    },
    {
        "id": "barakaldo_agenda",
        "nombre": "Agenda Barakaldo",
        "url": "https://www.barakaldo.org/portal/web/cultura",
        "ciudades": ["Barakaldo"],
        "encoding": "utf-8",
        "navegador": True,   # 14/12/2026: no responde o da 403 al scraper normal; se prueba con navegador real,
        "retirada": "no se puede abrir ni desde el CT ni con el navegador real de Cloudflare (conexión reiniciada). Revisado el 15/12/2026; probar de nuevo más adelante",
    },
    # Galicia
    {
        "id": "galicia",
        "nombre": "Turismo Galicia",
        "url": "https://www.cultura.gal/gl/axenda",
        "ciudades": ["A Coruña", "Pontevedra", "Lugo", "Vigo"],
        "encoding": "utf-8",
        "ciudad_exacta": True,   # la web lista Santiago, Ourense… que no tenemos: no asignarlas a otra ciudad,
        "recortar_desde": "\neventos\n",   # tras «Atopáronse un total de N eventos»: quita ~2.300 car. de menús y categorías,
        "paginas": 8,   # ?page=0..7: ~8 eventos por página, de hoy hasta el fin de semana
    },
    {
        "id": "coruna_agenda",
        "nombre": "Agenda A Coruña",
        "url": "https://www.coruna.gal/ocio/es/agenda",
        "ciudades": ["La Coruña"],
        "encoding": "utf-8",
        "retirada": "la web cambió y ya no hay una agenda cultural pública equivalente (la URL antigua da 404; las páginas candidatas no son una agenda de eventos). Revisado el 15/12/2026",
    },
    # Aragón
    {
        "id": "aragon",
        "nombre": "Turismo Aragón",
        "url": "https://www.turismodearagon.com/agenda-aragon/",
        "ciudades": ["Zaragoza", "Huesca", "Teruel"],
        "encoding": "utf-8",
        "retirada": "no se puede abrir ni desde el CT ni con el navegador real de Cloudflare (certificado SSL roto y conexión reiniciada). Revisado el 15/12/2026; probar de nuevo más adelante",
    },
    {
        "id": "zaragoza_agenda",
        "nombre": "Agenda Zaragoza",
        "url": "https://www.zaragoza.es/sede/portal/cultura/agenda",
        "ciudades": ["Zaragoza"],
        "encoding": "utf-8",
        "retirada": "la web cambió y ya no hay una agenda cultural pública equivalente (la URL antigua da 404; las páginas candidatas no son una agenda de eventos). Revisado el 15/12/2026",
    },
    # Asturias
    {
        "id": "asturias",
        "nombre": "Turismo Asturias",
        "url": "https://www.turismoasturias.es/descubre/cultura/agenda",
        "ciudades": ["Oviedo"],
        "encoding": "utf-8",
        "navegador": True,   # 14/12/2026: no responde o da 403 al scraper normal; se prueba con navegador real,
        "retirada": "no se puede abrir ni desde el CT ni con el navegador real de Cloudflare (timeout de navegación). Revisado el 15/12/2026; probar de nuevo más adelante",
    },
    # Cantabria
    {
        "id": "cantabria",
        "nombre": "Turismo Cantabria",
        "url": "https://www.turismodecantabria.com/disfrutala/agenda",
        "ciudades": ["Santander"],
        "encoding": "utf-8",
    },
    # La Rioja
    {
        "id": "larioja",
        "nombre": "Turismo La Rioja",
        "url": "https://lariojaturismo.com/comunidad/larioja/agenda",
        "ciudades": ["Logroño"],
        "encoding": "utf-8",
        "navegador": True,   # 14/12/2026: no responde o da 403 al scraper normal; se prueba con navegador real,
        "retirada": "la web bloquea al scraper (403 y, con navegador real, solo 293 caracteres de una página de bloqueo). Revisado el 15/12/2026",
    },
    # Navarra
    {
        "id": "navarra",
        "nombre": "Turismo Navarra",
        "url": "https://www.visitnavarra.es/es/agenda",
        "ciudades": ["Pamplona"],
        "encoding": "utf-8",
    },
    # Extremadura
    {
        "id": "extremadura",
        "nombre": "Turismo Extremadura",
        "url": "https://turismoextremadura.com/es/agenda/",
        "ciudades": ["Badajoz", "Cáceres"],
        "encoding": "utf-8",
        "retirada": "turismoextremadura.com ya no tiene agenda propia, solo enlaza a viralagenda.com (14/12/2026)",
    },
    # Canarias
    {
        "id": "canarias",
        "nombre": "Turismo Canarias",
        "url": "https://www.turismodecanarias.com/islas-canarias-espana/agenda-eventos/",
        "ciudades": ["Santa Cruz de Tenerife", "Las Palmas", "Arona"],
        "encoding": "utf-8",
        "retirada": "la URL de agenda da 404 y la web ya no tiene página de agenda (14/12/2026)",
    },
    {
        "id": "arona_agenda",
        "nombre": "Agenda Arona",
        "url": "https://www.arona.org/Agenda",
        "ciudades": ["Arona"],
        "encoding": "utf-8",
    },
    # Baleares
    {
        "id": "baleares",
        "nombre": "Turismo Baleares",
        "url": "https://www.illesbalears.travel/es/agenda",
        "ciudades": ["Palma"],
        "encoding": "utf-8",
        "retirada": "la web cambió y ya no hay una agenda cultural pública equivalente (la URL antigua da 500; las páginas candidatas no son una agenda de eventos). Revisado el 15/12/2026",
    },
    {
        "id": "palma_agenda",
        "nombre": "Agenda Palma",
        "url": "https://www.palma.cat/agenda-de-actividades",
        "ciudades": ["Palma"],
        "encoding": "utf-8",
        "retirada": "el listado (112 páginas) solo trae títulos sin fecha: habría que abrir cada ficha. Revisado el 15/12/2026",
    },
    # Madrid — área metropolitana
    {
        "id": "alcala_agenda",
        "nombre": "Agenda Alcalá de Henares",
        "url": "https://culturalcala.es/agenda/",
        "ciudades": ["Alcalá de Henares"],
        "encoding": "utf-8",
        "conservar": ["aside"],   # la agenda de culturalcala.es está dentro de <aside>
        "ciudad_exacta": True,
    },
    {
        "id": "getafe_agenda",
        "nombre": "Agenda Getafe",
        "url": "https://www.getafe.es/es/agenda",
        "ciudades": ["Getafe"],
        "encoding": "utf-8",
        "retirada": "la URL era la «Agenda 2030»; la agenda real (cultura.getafe.es/agenda/) da conexión reiniciada incluso con el navegador de Cloudflare. Revisado el 15/12/2026",
    },
    {
        "id": "leganes_agenda",
        "nombre": "Agenda Leganés",
        "url": "https://www.leganes.org/agenda",
        "ciudades": ["Leganés"],
        "encoding": "utf-8",
    },
    {
        "id": "mostoles_agenda",
        "nombre": "Agenda Móstoles",
        "url": "https://www.mostoles.es/es/agenda-actividades",
        "ciudades": ["Móstoles"],
        "encoding": "utf-8",
    },
    # Andalucía — extra
    {
        "id": "algeciras_agenda",
        "nombre": "Agenda Algeciras",
        "url": "https://www.algeciras.es/es/agenda",
        "ciudades": ["Algeciras"],
        "encoding": "utf-8",
        "navegador": True,   # carga los eventos con JavaScript
    },
    # Valencia — ciudades extra
    {
        "id": "altea_agenda",
        "nombre": "Agenda Altea",
        "url": "https://www.altea.es/es/agenda",
        "ciudades": ["Altea"],
        "encoding": "utf-8",
    },
    {
        "id": "cullera_agenda",
        "nombre": "Agenda Cullera",
        "url": "https://www.cullera.es/va/agenda",
        "ciudades": ["Cullera"],
        "encoding": "utf-8",
        "retirada": "cullera.es ya no tiene página de agenda: /agenda y /va/agenda dan 404 (14/12/2026)",
    },
    {
        "id": "santapola_agenda",
        "nombre": "Agenda Santa Pola",
        "url": "https://www.santapola.es/es/agenda",
        "ciudades": ["Santa Pola"],
        "encoding": "utf-8",
    },
    {
        "id": "torrevieja_agenda",
        "nombre": "Agenda Torrevieja",
        "url": "https://www.torrevieja.es/es/agenda",
        "ciudades": ["Torrevieja"],
        "encoding": "utf-8",
        "navegador": True,   # 14/12/2026: no responde o da 403 al scraper normal; se prueba con navegador real,
        "retirada": "no se puede abrir ni desde el CT ni con el navegador real de Cloudflare (timeout de navegación). Revisado el 15/12/2026; probar de nuevo más adelante",
    },
]

# Tipos de evento → dias_previos_envio
DIAS_PREVIOS = {
    "procesion": 2, "feria": 3, "festival": 3, "concierto": 1,
    "mercado": 1, "exposicion": 1, "deporte": 1, "otro": 2,
}

RADIO_M = {
    "procesion": 500, "feria": 800, "festival": 600, "concierto": 300,
    "mercado": 400, "exposicion": 300, "deporte": 400, "otro": 400,
}


# ── Relevancia tardeo: solo entran eventos de ocio/salir ────────────────────
# Normalización de tipo (catalán/sinónimos → castellano canónico)
TIPO_NORM = {
    "teatre": "teatro", "dansa": "teatro", "danza": "teatro", "escena": "teatro",
    "comedia": "teatro", "magia": "teatro", "circo": "teatro", "espectacle": "teatro",
    "música": "concierto", "musica": "concierto", "concert": "concierto",
    "cultural": "otro", "cultura": "otro", "actividad": "otro", "evento": "otro",
    "exposicio": "exposicion", "exposición": "exposicion",
    "procesión": "procesion", "cinema": "cine",
    "fiesta": "feria", "fiestas": "feria", "festa": "feria", "festes": "feria",
    "gastronomía": "gastronomia", "xerrada": "charla",
}
# Criterio: mantenemos todo lo que ATRAE PÚBLICO a la calle (promociona los bares
# cercanos vía "bares cerca"). Solo descartamos actos sin afluencia o no públicos.
# Tipos que NO generan afluencia → fuera
TIPOS_BLOQUEADOS = {"charla", "xerrada", "conferencia", "ponencia", "taller",
                    "curso", "seminario", "presentacion", "presentación",
                    "visita", "visita guiada", "itinerario", "webinar", "online",
                    "escolar"}
# Palabras que indican acto sin afluencia / no promocionable
KW_BLOQUEO = ["taller de", "curso de", "conferencia", "ponencia", "webinar",
              "seminario", "presentación del libro", "presentacion del libro",
              "ruta ornitol", "visita guiada", "itinerario", "campamento",
              "escuela de verano", "online", "en línea", "en linea",
              "inauguración del plafón", "jornada técnica", "jornadas técnicas",
              "club de lectura",
              # Lista de JL (07/11/2026): ni con inscripción, ni culto, ni infantil
              "inscripción previa", "inscripcion previa", "imprescindible inscripción",
              "necesario inscribirse", "misa ", "eucaristía", "pleno municipal"]

# Infantil/familiar: solo el sábado por la tarde y con la etiqueta "con niños"
KW_NINOS = ["cuentacuentos", "títeres", "titeres", "marionetas", "infantil", "familiar",
            "para niños", "para niñas", "en familia", "peques"]


def es_con_ninos(nombre, tipo, descripcion=""):
    # Solo nombre y categoría: la descripción de un mercado navideño dice "en familia"
    # y eso no lo convierte en actividad infantil
    return normaliza_tipo(tipo) == "infantil" or any(k in f" {nombre} ".lower() for k in KW_NINOS)

# Tipos que solo entran en algunos casos (lista de JL, 07/11/2026)
SOLO_SI = {
    "exposicion": ["inaugura"],                                   # la inauguración, no la expo
    "cine": ["aire libre", "verano", "ciclo", "festival", "muestra"],  # no la cartelera
    "deporte": ["carrera", "maratón", "maraton", "san silvestre", "derbi"],
}
HORA_MINIMA = "16:00"   # tardeo: lo que empieza antes no entra (sin hora conocida, sí)
# Duran horas: empezar a mediodía no quita el ambiente de la tarde
SIN_HORA_MINIMA = {"festival", "feria", "procesion", "gastronomia"}


def normaliza_tipo(t):
    t = (t or "otro").lower().strip()
    return TIPO_NORM.get(t, t)


def motivo_descarte(nombre, tipo, descripcion="", hora=None, fecha=None):
    """None si el evento es de tardeo; si no, el motivo. Aplica la lista acordada
    con JL el 07/11/2026: de tarde, abierto al público, que junte gente."""
    t = normaliza_tipo(tipo)
    if t in TIPOS_BLOQUEADOS:
        return f"sin afluencia (tipo={t})"
    texto = f" {nombre} {descripcion} ".lower()
    kw = next((k for k in KW_BLOQUEO if k in texto), None)
    if kw:
        return f"sin afluencia ({kw.strip()})"
    if es_con_ninos(nombre, tipo, descripcion):
        try:
            sabado = datetime.strptime(fecha or "", "%Y-%m-%d").weekday() == 5
        except ValueError:
            sabado = False
        if not sabado:
            return "infantil fuera de sábado"
    if t in SOLO_SI and not any(k in texto for k in SOLO_SI[t]):
        return f"{t} sin caso de tardeo"
    # "00:00" suele ser hora desconocida, no medianoche
    if hora and hora[:5] not in ("null", "", "00:00") and t not in SIN_HORA_MINIMA \
            and hora[:5] < HORA_MINIMA:
        return f"de mañana ({hora[:5]})"
    return None


def es_promocionable(nombre, tipo, descripcion="", hora=None):
    """True si el evento atrae público a la calle por la tarde (ver motivo_descarte)."""
    return motivo_descarte(nombre, tipo, descripcion, hora) is None


# ── Helpers HTTP ───────────────────────────────────────────────────────────

# Browser Run (navegador real de Cloudflare, vía /api/browser-texto). Entra en las
# 10 h/mes del plan Workers Paid; los eventos se quedan con la mitad como máximo.
BROWSER_TOKEN = os.environ.get("BROWSER_TOKEN", "")
BROWSER_URL = "https://tresycuarto.com/api/browser-texto"
BROWSER_GASTO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "logs", "browser_eventos_ms.json")
BROWSER_TOPE_MS = 5 * 3600 * 1000


def fetch_navegador(url):
    """Texto de la página pintada por un navegador real, o None."""
    if not BROWSER_TOKEN:
        return None
    mes = datetime.now().strftime("%Y-%m")
    try:
        gasto = json.load(open(BROWSER_GASTO))
    except Exception:
        gasto = {}
    if gasto.get(mes, 0) >= BROWSER_TOPE_MS:
        print(f"  [navegador] tope del mes alcanzado ({gasto[mes] // 60000} min)")
        return None
    req = urllib.request.Request(
        f"{BROWSER_URL}?{urllib.parse.urlencode({'url': url})}",
        headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) scraper-tresycuarto",
                 "Authorization": f"Bearer {BROWSER_TOKEN}"})   # el token nunca en la URL
    try:
        with urllib.request.urlopen(req, timeout=70) as r:
            res = json.loads(r.read())
    except Exception as e:
        print(f"  [navegador error] {url}: {e}")
        return None
    gasto[mes] = gasto.get(mes, 0) + int(res.get("ms") or 0)
    os.makedirs(os.path.dirname(BROWSER_GASTO), exist_ok=True)
    json.dump(gasto, open(BROWSER_GASTO, "w"))
    if not res.get("ok"):
        print(f"  [navegador error] {url}: {res.get('error')}")
        return None
    print(f"  [navegador] {len(res.get('texto', ''))} car en {res.get('ms', 0) / 1000:.1f} s")
    return res.get("texto") or None


def fetch(url, timeout=15, encoding="utf-8"):
    req = urllib.request.Request(url)
    req.add_header("User-Agent",
                   "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36")
    req.add_header("Accept-Language", "es-ES,es;q=0.9")
    req.add_header("Accept", "text/html,application/xhtml+xml,*/*")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            return raw.decode(encoding, errors="replace")
    except Exception as e:
        print(f"  [fetch error] {url}: {e}")
        return None


def html_to_text(html, max_chars=12000, conservar=()):
    """Extrae texto limpio del HTML, limitado a max_chars. `conservar`: etiquetas que NO se
    eliminan (p. ej. ["aside"]: culturalcala.es pinta ahí toda su agenda y se perdía entera)."""
    soup = BeautifulSoup(html, "html.parser")
    # Eliminar scripts, estilos, nav, footer
    for tag in soup([t for t in ("script", "style", "nav", "footer", "header", "aside") if t not in conservar]):
        tag.decompose()
    text = soup.get_text(separator="\n", strip=True)
    # Colapsar líneas vacías múltiples
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text[:max_chars]


# ── Ollama ─────────────────────────────────────────────────────────────────

# Ventana de contexto: Ollama usa 4.096 tokens por defecto y los textos de las agendas (hasta
# 20.000 caracteres) más la respuesta no caben. Con el runner nuevo, un prompt que no cabe da
# HTTP 400 (Girona) y alguna petición deja el modelo atascado; detrás se encolan todas las demás
# con su timeout de 5 min (15:00 del 14/12/2026: 11 fuentes perdidas y 2 h de pasada).
# KV cache de qwen3.5:9b: ~32 MiB cada 1.000 tokens, de sobra en los 8 GiB de la GPU.
NUM_CTX_EXTRACT = 12288
MAX_CHARS_EXTRACT = 14000   # ≈ 4.500 tokens + instrucciones ≈ 700 + respuesta ≤ 2.500 < NUM_CTX_EXTRACT
ULTIMA_RESPUESTA = {}   # última respuesta cruda del modelo (diagnóstico)
_ollama_timeouts_seguidos = 0   # cortacircuitos: tras 2 timeouts seguidos se deja de llamar a Ollama en esta pasada
OLLAMA_MAX_TIMEOUTS = 2


def rescatar_json(raw):
    """Lista de eventos de la respuesta del modelo. Si el JSON llegó cortado (tope de tokens), se
    rescatan los objetos completos en vez de perderlo todo: antes una agenda con muchos eventos
    (Visit Valencia, Girona) daba «0 eventos» porque faltaba el `]` final."""
    m = re.search(r'\[.*\]', raw, re.DOTALL)
    if m:
        try:
            return json.loads(m.group())
        except ValueError:
            pass
    objetos, prof, ini = [], 0, None
    for i, ch in enumerate(raw):
        if ch == "{":
            if prof == 0:
                ini = i
            prof += 1
        elif ch == "}" and prof:
            prof -= 1
            if prof == 0 and ini is not None:
                try:
                    objetos.append(json.loads(raw[ini:i + 1]))
                except ValueError:
                    pass
                ini = None
    return objetos


MESES_ABREV = {"ENE": 1, "FEB": 2, "MAR": 3, "ABR": 4, "MAY": 5, "JUN": 6, "JUL": 7, "AGO": 8, "SEP": 9, "OCT": 10, "NOV": 11, "DIC": 12}


def normalizar_mes_dia(texto):
    """Páginas que pintan la fecha en líneas sueltas («DIC ⏎ 20», «DIC ⏎ 04 ⏎ ENE ⏎ 06» para un
    rango) y sin año: el modelo no las entiende y contesta lista vacía (Murcia). Se convierten en
    «20/12/2026» y «04/12/2026 - 06/01/2027» (el año es el actual, o el siguiente si el mes ya pasó)."""
    hoy = datetime.now()
    def fecha(mes, dia):
        anyo = hoy.year if mes >= hoy.month - 1 else hoy.year + 1
        return f"{int(dia):02d}/{mes:02d}/{anyo}"
    pat = re.compile(r'^(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC)\n(\d{1,2})\n(?:(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC)\n(\d{1,2})\n)?', re.M)
    def sub(m):
        a = fecha(MESES_ABREV[m.group(1)], m.group(2))
        if m.group(3):
            return f"{a} - {fecha(MESES_ABREV[m.group(3)], m.group(4))} "
        return f"{a} "
    return pat.sub(sub, texto)


SECCION_TIPO = {"MÚSICA": "concierto", "TEATRO Y HUMOR": "teatro", "CINE": "cine", "EXPOSICIONES": "exposicion",
                "FESTIVALES": "festival", "ENOGASTRONOMÍA": "gastronomia", "MERCADILLOS": "mercado", "DEPORTES": "deporte",
                "RELIGIOSO": "procesion", "FIESTAS Y TRADICIONES": "otro", "NAVIDAD": "otro", "RUTAS Y VISITAS": "otro"}


def _norm(x):
    return re.sub(r"\s+", " ", re.sub(r"[\u0300-\u036f]", "", __import__("unicodedata").normalize("NFD", str(x).lower()))).strip()


def parser_mes_dia(texto, ciudades):
    """Lector directo de agendas con el formato «FECHA TÍTULO ⏎ [subtítulo] ⏎ LOCALIDAD ⏎ Ver evento»
    (Murcia, ya normalizado con normalizar_mes_dia). Sin modelo: es exacto, instantáneo y filtra por la
    localidad real, que el modelo asignaba a la ciudad más cercana (Totana → «Murcia»). Devuelve los
    eventos con la misma forma que ollama_extract."""
    validas = {_norm(c): c for c in ciudades}
    seccion, eventos = "", []
    lineas = [l.strip() for l in texto.split("\n") if l.strip()]
    i = 0
    while i < len(lineas):
        l = lineas[i]
        if l == "Ver todos" and i > 0:
            seccion = lineas[i - 1].upper()
        m = re.match(r"^(\d\d)/(\d\d)/(\d{4})(?: - (\d\d)/(\d\d)/(\d{4}))? (.+)$", l)
        if m:
            fin = next((k for k in range(i + 1, min(i + 6, len(lineas))) if lineas[k] == "Ver evento"), None)
            if fin and fin - i >= 2:
                ini = f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
                fecha = f"{m.group(6)}-{m.group(5)}-{m.group(4)}" if m.group(4) else ini
                localidad = lineas[fin - 1]
                if _norm(localidad) in validas:
                    eventos.append({"nombre": m.group(7).strip().title(), "ciudad": validas[_norm(localidad)], "inicio": ini, "fecha": fecha,
                                    "hora_inicio": None, "direccion": localidad,
                                    "tipo": SECCION_TIPO.get(seccion, "otro"),
                                    "descripcion": " · ".join(lineas[i + 1:fin - 1]).capitalize()[:150]})
                i = fin
        i += 1
    vistos, unicos = set(), []
    for e in eventos:
        k = (e["nombre"].lower(), e["inicio"], e["ciudad"])
        if e["inicio"] > e["fecha"] or k in vistos or _dura_demasiado(e):   # fechas incoherentes o repetido
            continue
        vistos.add(k); unicos.append(e)
    return unicos


def preparar_texto(texto, fuente):
    """Opciones por fuente (claves de FUENTES): recortar_desde = quita la cabecera de menús antes de
    la primera aparición de esa cadena; fechas = 'mes_dia' para el formato de líneas sueltas."""
    d = fuente.get("recortar_desde")
    if d and d in texto:
        texto = texto[texto.index(d) + len(d):]
    if fuente.get("fechas") == "mes_dia":
        texto = normalizar_mes_dia(texto)
    return texto


MAX_DIAS_EVENTO = 10   # lo que dura más (atracciones fijas, exposiciones largas, mercados de temporada) no es un plan de tarde


def _dura_demasiado(ev):
    """True si el evento dura más de MAX_DIAS_EVENTO días (fecha de inicio a fecha de fin).
    Se decide aquí y no en el prompt: pedírselo al modelo hacía que contestara lista vacía."""
    try:
        ini = datetime.strptime(str(ev.get("inicio") or ev.get("fecha")), "%Y-%m-%d")
        fin = datetime.strptime(str(ev.get("fecha")), "%Y-%m-%d")
    except ValueError:
        return False
    return (fin - ini).days > MAX_DIAS_EVENTO


ALIAS_CIUDAD = {"A Coruña": "La Coruña", "Palma de Mallorca": "Palma"}   # la web dice una cosa y el site otra


def trocear(texto, max_chars=6000):
    """Partes de ≤ max_chars cortadas por líneas: cada una cabe con su respuesta en la misma
    ventana de contexto (no se amplía: hay poca RAM libre) y no se corta a medias un evento."""
    partes, actual = [], ""
    for linea in texto.split("\n"):
        if actual and len(actual) + len(linea) + 1 > max_chars:
            partes.append(actual)
            actual = ""
        actual += linea + "\n"
    if actual.strip():
        partes.append(actual)
    return partes


def descargar_modelo():
    """Descarga qwen3.5:9b de memoria. La caché de prompts de llama-server crece (6,6 GB tras
    ~30 peticiones) en un CT de 14 GB y acaba en swap: las peticiones se quedan sin arrancar y
    dan timeout (así se perdían fuentes al azar). Se llama al empezar y cada pocas fuentes."""
    try:
        req = urllib.request.Request(OLLAMA_URL, data=json.dumps({"model": MODEL_EXTRACT, "keep_alive": 0, "think": False}).encode(), method="POST")
        urllib.request.urlopen(req, timeout=60).read()
    except Exception as e:
        print(f"  [ollama] no se pudo descargar el modelo: {e}")


def ollama_extract(texto, ciudades, ciudad_exacta=False):
    """Extrae eventos; los textos largos se trocean y se juntan los resultados.
    ciudad_exacta: solo eventos cuya localidad ES una de `ciudades` (sin asignar pueblos a la ciudad más
    cercana: en agendas regionales eso etiquetaba como «Murcia» actos de Totana o Abarán)."""
    texto = texto[:MAX_CHARS_EXTRACT]
    eventos, vistos = [], set()
    # ciudad_exacta con varias ciudades: una pasada por ciudad. Con la lista entera el modelo contesta
    # «[]» aunque haya eventos de alguna (Galicia: con ["A Coruña","Lugo",…] no sacaba nada y con
    # ["Lugo"] sí). Cuesta más llamadas, pero son cortas.
    pasadas = [(parte, [c]) for parte in trocear(texto) for c in ciudades] if (ciudad_exacta and len(ciudades) > 1) \
        else [(parte, ciudades) for parte in trocear(texto)]
    for parte, ciudades_pasada in pasadas:
        for ev in _ollama_extract_parte(parte, ciudades_pasada, ciudad_exacta):
            if _dura_demasiado(ev):
                print(f"    skip [dura más de {MAX_DIAS_EVENTO} días] {str(ev.get('nombre'))[:60]}")
                continue
            ev["ciudad"] = ALIAS_CIUDAD.get(ev.get("ciudad"), ev.get("ciudad"))
            k = (str(ev.get("nombre", "")).strip().lower(), ev.get("fecha"))
            if k not in vistos:
                vistos.add(k)
                eventos.append(ev)
    return eventos


def _ollama_extract_parte(texto, ciudades, ciudad_exacta=False):
    global _ollama_timeouts_seguidos
    if _ollama_timeouts_seguidos >= OLLAMA_MAX_TIMEOUTS:
        print("  [ollama] atascado (2 timeouts seguidos): se salta esta fuente")
        return []
    texto = texto[:MAX_CHARS_EXTRACT]
    ciudades_str = ", ".join(ciudades)
    regla_ciudad = (
        f"- Only include events whose location (the town named next to the event) is EXACTLY one of these cities: {ciudades_str}. "
        "If the event is in any other town, SKIP it; never assign a town to a nearby city"
        if ciudad_exacta else
        f"- Only include events from these cities (match nearby villages to nearest city): {ciudades_str}")
    anyo = datetime.now().year
    prompt = f"""Extract cultural events from this Spanish tourism website text. Year: {anyo}.

Dates like "MAR 22" mean March 22 {anyo} → "2026-03-22".
Month codes: ENE=01 FEB=02 MAR=03 ABR=04 MAY=05 JUN=06 JUL=07 AGO=08 SEP=09 OCT=10 NOV=11 DIC=12
The text may be in Galician or Catalan: xaneiro/gener=01 febreiro/febrer=02 marzo/març=03 abril=04 maio/maig=05 xuño/juny=06 xullo/juliol=07 agosto/agost=08 setembro/setembre=09 outubro/octubre=10 novembro/novembre=11 decembro/desembre=12 (e.g. "15 de decembro, 20:00" = December 15 at 20:00)

Rules:
{regla_ciudad}
- Only dates between {HOY} and {LIMITE}
- Use END date if range given (e.g. "09/03/2026 - 29/03/2026" → use 2026-03-29)
- inicio: FIRST day of the event, YYYY-MM-DD (same as fecha when it is a single day)
- tipo must be one of: procesion, feria, festival, concierto, teatro, cine, gastronomia, mercado, exposicion, deporte, otro
- descripcion max 150 chars
- hora_inicio: time in HH:MM format if mentioned, else null
- direccion: venue address or place name if mentioned, else null
- Return ONLY a JSON array, no other text

Format: [{{"nombre":"...","ciudad":"...","inicio":"YYYY-MM-DD","fecha":"YYYY-MM-DD","hora_inicio":"HH:MM or null","direccion":"... or null","tipo":"...","descripcion":"..."}}]

TEXT:
{texto}"""

    payload = json.dumps({
        "model": MODEL_EXTRACT,
        "prompt": prompt,
        "stream": False,
        "think": False,   # qwen3.5 piensa por defecto y sin esto devuelve la respuesta vacía
        "options": {"temperature": 0.1, "num_predict": 2500, "num_ctx": NUM_CTX_EXTRACT}
    }).encode()

    req = urllib.request.Request(OLLAMA_URL, data=payload, method="POST")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=240) as r:
            resp = json.loads(r.read())
        _ollama_timeouts_seguidos = 0
        raw = resp.get("response", "").strip()
        ULTIMA_RESPUESTA.update(raw=raw, motivo=resp.get("done_reason"), tokens=resp.get("eval_count"))   # para diagnosticar
        # Extraer JSON del response (puede venir con texto antes/después)
        return rescatar_json(raw)
    except Exception as e:
        print(f"  [ollama error] {e}")
        if "timed out" in str(e).lower():
            _ollama_timeouts_seguidos += 1
        return []


# ── Embeddings y deduplicación semántica ──────────────────────────────────

import math as _math

def embedding(texto):
    """Genera embedding con nomic-embed-text."""
    payload = json.dumps({"model": MODEL_EMBED, "prompt": texto}).encode()
    req = urllib.request.Request(OLLAMA_EMBED, data=payload, method="POST")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read())["embedding"]
    except Exception:
        return None

def cosine(a, b):
    dot  = sum(x*y for x,y in zip(a,b))
    na   = _math.sqrt(sum(x*x for x in a))
    nb   = _math.sqrt(sum(x*x for x in b))
    return dot / (na * nb) if na and nb else 0

_embed_cache = []  # lista de (ciudad, vector) de eventos ya insertados esta sesión

def es_duplicado_semantico(nombre, ciudad, fecha, umbral=0.92):
    """Devuelve True si ya existe un evento muy similar en la sesión actual.
    Solo compara dentro de la misma ciudad: una gira (mismo título en Ávila y en
    Segovia) son dos eventos distintos."""
    clave = f"{nombre} {ciudad} {fecha}"
    vec = embedding(clave)
    if not vec:
        return False
    for ciudad_prev, vec_prev in _embed_cache:
        if ciudad_prev == ciudad and cosine(vec, vec_prev) >= umbral:
            return True
    _embed_cache.append((ciudad, vec))
    return False


def enriquecer_descripcion(nombre, ciudad, tipo, fecha):
    """Genera descripción en español con qwen3.5:9b si el evento no tiene una."""
    meses = ["enero","febrero","marzo","abril","mayo","junio","julio",
             "agosto","septiembre","octubre","noviembre","diciembre"]
    try:
        f = datetime.strptime(fecha, "%Y-%m-%d")
        fecha_es = f"{f.day} de {meses[f.month-1]} de {f.year}"
    except Exception:
        fecha_es = fecha

    prompt = (f"Escribe UNA frase corta (máximo 120 caracteres) describiendo este evento español "
              f"para una app de ocio y tardeo. Sin comillas, solo la frase.\n"
              f"Evento: {nombre}\nCiudad: {ciudad}\nTipo: {tipo}\nFecha: {fecha_es}")
    payload = json.dumps({
        "model": MODEL_ENRICH,
        "prompt": prompt,
        "stream": False,
        "think": False,   # ver MODEL_EXTRACT
        "options": {"temperature": 0.4, "num_predict": 80, "num_ctx": NUM_CTX_EXTRACT}   # misma ventana que la extracción: si no, Ollama recarga el modelo en cada cambio
    }).encode()
    req = urllib.request.Request(OLLAMA_URL, data=payload, method="POST")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            resp = json.loads(r.read()).get("response","").strip()
            return resp[:150]
    except Exception:
        return ""


# ── Geocodificación ────────────────────────────────────────────────────────

_geo_cache = {}

def geocodificar(ciudad, pais="España"):
    key = ciudad.lower()
    if key in _geo_cache:
        return _geo_cache[key]
    query = urllib.parse.urlencode({"q": f"{ciudad}, {pais}", "format": "json", "limit": 1})
    url = f"https://nominatim.openstreetmap.org/search?{query}"
    req = urllib.request.Request(url)
    req.add_header("User-Agent", "tresycuarto-bot/1.0")
    try:
        time.sleep(1)  # respetar rate limit Nominatim
        with urllib.request.urlopen(req, timeout=10) as r:
            results = json.loads(r.read())
        if results:
            lat = float(results[0]["lat"])
            lon = float(results[0]["lon"])
            _geo_cache[key] = (lat, lon)
            return lat, lon
    except Exception as e:
        print(f"  [geo error] {ciudad}: {e}")
    return None, None


# ── D1 ─────────────────────────────────────────────────────────────────────

def d1_query(sql, params=None):
    payload = json.dumps({"sql": sql, "params": params or []}).encode()
    req = urllib.request.Request(D1_URL, data=payload, method="POST")
    req.add_header("Authorization", f"Bearer {API_TOKEN}")
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.loads(r.read())
    if not data.get("success"):
        raise RuntimeError(data.get("errors"))
    return data["result"][0].get("results", [])


def evento_existe(ev_id):
    rows = d1_query("SELECT id FROM eventos_geo WHERE id = ?", [ev_id])
    return len(rows) > 0


# Fiestas con fechas fijas conocidas: si el scraper extrae una con fecha fuera
# del rango correcto, se descarta para evitar contaminación de la agenda.
# Formato: (fragmento_nombre, mes_correcto_min, mes_correcto_max)
FIESTAS_FECHA_FIJA = [
    ("carnaval",        1, 3),   # enero-marzo
    ("semana santa",    3, 4),   # marzo-abril
    ("feria de abril",  4, 5),   # abril-mayo
    ("feria del caballo", 4, 6), # abril-junio
    ("mayo cordobés",   5, 6),   # mayo-junio
    ("corpus christi",  5, 7),   # mayo-julio
    ("san fermín",      7, 7),   # julio
    ("tomatina",        8, 9),   # agosto
    ("feria de málaga", 8, 9),   # agosto
    ("fiestas del pilar", 10, 10), # octubre
]

def fecha_plausible(nombre, fecha):
    """Devuelve False si el nombre corresponde a una fiesta conocida pero la fecha
    está en un mes incorrecto — probable alucinación del LLM."""
    import unicodedata
    def norm(s):
        s = unicodedata.normalize("NFD", s.lower())
        return "".join(c for c in s if unicodedata.category(c) != "Mn")
    nombre_n = norm(nombre)
    try:
        mes = int(fecha[5:7])
    except Exception:
        return True
    for fragmento, mes_min, mes_max in FIESTAS_FECHA_FIJA:
        if norm(fragmento) in nombre_n:
            if not (mes_min <= mes <= mes_max):
                return False
    return True


def evento_solapado_en_db(nombre, ciudad, fecha):
    """
    Devuelve True si ya existe en D1 un evento aprobado con la misma ciudad
    y fecha (±7 días) cuyo nombre comparte al menos 3 palabras significativas.
    Protege los eventos curados (cal_*) frente a duplicados del scraper.
    """
    try:
        from datetime import datetime, timedelta
        d = datetime.strptime(fecha, "%Y-%m-%d")
        fecha_min = (d - timedelta(days=7)).strftime("%Y-%m-%d")
        fecha_max = (d + timedelta(days=7)).strftime("%Y-%m-%d")
        rows = d1_query(
            "SELECT nombre FROM eventos_geo WHERE ciudad = ? AND fecha BETWEEN ? AND ? AND estado = 'aprobado'",
            [ciudad, fecha_min, fecha_max]
        )
        if not rows:
            return False
        # Normalizar: minúsculas, quitar tildes básicas, dividir en palabras >=4 letras
        import unicodedata
        def normalizar(s):
            s = unicodedata.normalize("NFD", s.lower())
            s = "".join(c for c in s if unicodedata.category(c) != "Mn")
            return set(w for w in s.split() if len(w) >= 4)
        palabras_nuevo = normalizar(nombre)
        for row in rows:
            palabras_existente = normalizar(row["nombre"])
            comunes = palabras_nuevo & palabras_existente
            if len(comunes) >= 2:
                return True
        return False
    except Exception:
        return False


# Palabras que bloquean SALVO que aparezca alguna palabra de contexto positivo cerca
# Ciudades válidas del site (cargadas una vez al inicio)
import pathlib as _pathlib
_CITIES_JSON = _pathlib.Path(__file__).parent.parent / "data" / "cities.json"
try:
    import json as _json
    CIUDADES_VALIDAS = set(c["nombre"] for c in _json.loads(_CITIES_JSON.read_text()))
except Exception:
    CIUDADES_VALIDAS = set()

# Prefijos de nombre genérico a descartar
NOMBRES_GENERICOS = ("Varios ", "Varias ", "Múltiples ", "Multiple ", "Diverse ")

# Palabras en descripción que indican contenido scrapeado erróneamente
DESC_BROSSA = ["cookie", "aviso legal", "política de privacidad", "politica de privacidad",
               "acepto las cookies", "configurar cookies", "cambiar los ajustes"]

PALABRAS_SENSIBLES = [
    # Duelo / muerte
    "funeral", "entierro", "velatorio", "defunción", "difunto", "luto",
    # Violencia / conflicto
    "maltrato", "tortura", "terrorismo",
    # Sexual explícito
    "erótico", "erotico", "stripper", "prostitu", "escort",
    # Drogas
    "marihuana", "cocaína", "heroína", "narcotráfico",
    # Político extremo
    "nazi", "neonazi", "fascist",
    # Religioso ofensivo
    "blasfem", "sacrilegio",
]

# Estas palabras anulan el bloqueo (contexto educativo/preventivo/conmemorativo)
CONTEXTO_POSITIVO = [
    "contra", "prevención", "prevencion", "sensibilización", "sensibilizacion",
    "educación", "educacion", "charla", "taller", "exposición", "exposicion",
    "conmemoración", "conmemoracion", "homenaje", "memoria", "historia",
    "conferencia", "debate", "jornada",
]

def es_contenido_sensible(nombre, descripcion=""):
    """
    Devuelve (bloquear, revisar, palabra):
    - (True, False, palabra)  → bloquear directamente
    - (False, True, palabra)  → insertar pero notificar para revisión
    - (False, False, None)    → ok, sin problema
    """
    texto = (nombre + " " + (descripcion or "")).lower()
    hay_contexto = any(c in texto for c in CONTEXTO_POSITIVO)
    for palabra in PALABRAS_SENSIBLES:
        if palabra in texto:
            if hay_contexto:
                return False, True, palabra   # contexto positivo → insertar pero avisar
            else:
                return True, False, palabra   # sin contexto → bloquear
    return False, False, None


# Lista global de eventos que necesitan revisión (se llena durante el scraper)
EVENTOS_REVISION = []


def insertar_evento(ev, dry_run=False):
    ev_id = "ev_" + hashlib.md5(
        f"{ev['nombre']}_{ev['ciudad']}_{ev['fecha']}".encode()
    ).hexdigest()[:10]

    if evento_existe(ev_id):
        return False, "ya existe"

    # Filtro: ciudad ha de ser del site
    if CIUDADES_VALIDAS and ev.get("ciudad", "") not in CIUDADES_VALIDAS:
        return False, f"ciudad no en site ({ev.get('ciudad','')})"

    # Filtro: nombre genérico
    nombre_strip = ev.get("nombre", "")
    if any(nombre_strip.startswith(p) for p in NOMBRES_GENERICOS):
        return False, "nombre genérico (Varios/Varias)"

    # Filtro: descartar solo actos sin afluencia (charlas, talleres, visitas, online).
    # Lo demás se queda — los eventos promocionan los bares cercanos.
    tipo_norm = normaliza_tipo(ev.get("tipo", "otro"))
    motivo = motivo_descarte(nombre_strip, tipo_norm, ev.get("descripcion", ""), ev.get("hora_inicio"), ev.get("fecha"))
    if motivo:
        return False, motivo
    ev["tipo"] = tipo_norm  # normalizado para el insert

    # Filtro: descripció brossa (cookies, aviso legal...)
    desc_lower = ev.get("descripcion", "").lower()
    for palabra in DESC_BROSSA:
        if palabra in desc_lower:
            return False, f"descripción brossa ({palabra})"

    # Fecha plausible para fiestas con mes conocido
    if not fecha_plausible(ev["nombre"], ev.get("fecha", "")):
        return False, "fecha implausible para fiesta conocida"

    # Protección fiestas curadas: no insertar si ya existe evento aprobado similar en DB
    if evento_solapado_en_db(ev["nombre"], ev.get("ciudad", ""), ev.get("fecha", "")):
        return False, "solapado con evento curado"

    # Filtro de contenido sensible
    bloquear, revisar, palabra = es_contenido_sensible(ev["nombre"], ev.get("descripcion", ""))
    if bloquear:
        return False, f"contenido sensible ({palabra})"
    if revisar:
        EVENTOS_REVISION.append({
            "id": ev_id, "nombre": ev["nombre"], "ciudad": ev.get("ciudad", ""),
            "fecha": ev.get("fecha", ""), "palabra": palabra,
            "descripcion": ev.get("descripcion", "")[:150],
        })

    # Deduplicación semántica — evita eventos muy similares aunque tengan distinto ID
    if es_duplicado_semantico(ev["nombre"], ev["ciudad"], ev["fecha"]):
        return False, "duplicado semántico"

    tipo      = ev.get("tipo", "otro")
    radio     = RADIO_M.get(tipo, 400)
    dias      = DIAS_PREVIOS.get(tipo, 2)
    desc      = ev.get("descripcion", "").strip()
    hora      = ev.get("hora_inicio") or None
    direccion = ev.get("direccion") or None
    if direccion == "null":
        direccion = None

    # Coordenadas: usar las del evento si las provee la fuente (ej. Madrid Open Data)
    lat = ev.get("_lat") or None
    lon = ev.get("_lon") or None
    # Si no, geocodificar: primero dirección específica, luego ciudad como fallback
    if not lat:
        if direccion:
            lat, lon = geocodificar(f"{direccion}, {ev['ciudad']}")
        if not lat:
            lat, lon = geocodificar(ev["ciudad"])
    if not lat:
        return False, "sin coordenadas"

    # Normalizar hora: aceptar "18:00:00" → "18:00", rechazar null/"null"
    if hora and hora != "null":
        hora = hora[:5]
    else:
        hora = None

    # Si la descripción está vacía o es muy corta, la genera qwen3.5:9b
    if len(desc) < 20:
        desc = enriquecer_descripcion(ev["nombre"], ev["ciudad"], tipo, ev["fecha"])
    desc = desc[:200]

    if dry_run:
        print(f"    [DRY] {ev_id} | {ev['nombre']} | {ev['ciudad']} | {ev['fecha']} | {tipo} | {hora or '-'} | {direccion or '-'}")
        return True, "dry-run"

    d1_query("""
        INSERT OR IGNORE INTO eventos_geo
          (id, nombre, tipo, ciudad, fecha, hora_inicio, direccion, lat, lon,
           radio_m, descripcion, activo, estado, dias_previos_envio, con_ninos)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'aprobado', ?, ?)
    """, [ev_id, ev["nombre"], tipo, ev["ciudad"], ev["fecha"],
          hora, direccion, lat, lon, radio, desc, dias,
          1 if es_con_ninos(ev["nombre"], tipo, desc) else 0])
    return True, "insertado"


# ── Scraper principal ──────────────────────────────────────────────────────

def procesar_fuente(fuente, dry_run=False):
    print(f"\n── {fuente['nombre']} ──")

    # Caso especial: API JSON de Madrid
    if fuente.get("tipo") in ("json_api", "json_api_madrid"):
        return procesar_madrid(fuente, dry_run)
    if fuente.get("tipo") == "json_api_jcyl":
        return procesar_jcyl(fuente, dry_run)

    if fuente.get("paginas"):
        # Agenda paginada (?page=0,1,2…): se leen N páginas y se juntan, cada una ya limpiada.
        # Galicia: la primera página solo trae 7 de los 310 eventos; la 5ª llega al 19/12.
        partes = []
        for n in range(int(fuente["paginas"])):
            h = fetch(f'{fuente["url"]}{"&" if "?" in fuente["url"] else "?"}page={n}', encoding=fuente.get("encoding", "utf-8"))
            if h:
                partes.append(preparar_texto(html_to_text(h, conservar=fuente.get("conservar", ())), fuente))
        texto = "\n".join(partes)
        print(f"  {len(partes)} páginas leídas")
    elif fuente.get("navegador"):
        texto = fetch_navegador(fuente["url"])
    else:
        html = fetch(fuente["url"], encoding=fuente.get("encoding", "utf-8"))
        # 403, certificado roto o sin respuesta: segundo intento con navegador real
        texto = html_to_text(html, conservar=fuente.get("conservar", ())) if html else fetch_navegador(fuente["url"])
    if not texto:
        print("  No se pudo descargar la página")
        return 0
    if not fuente.get("paginas"):
        texto = preparar_texto(texto, fuente)

    print(f"  Texto extraído: {len(texto)} chars — llamando a Ollama...")

    if fuente.get("parser") == "mes_dia":
        eventos = parser_mes_dia(texto, fuente["ciudades"])
    else:
        eventos = ollama_extract(texto, fuente["ciudades"], fuente.get("ciudad_exacta", False))
    print(f"  Ollama extrajo {len(eventos)} eventos candidatos")

    DESDE = (datetime.now() - timedelta(days=60)).strftime("%Y-%m-%d")
    insertados = 0
    for ev in eventos:
        if not all(k in ev for k in ("nombre", "ciudad", "fecha", "tipo")):
            continue
        # Validar fecha
        try:
            datetime.strptime(ev["fecha"], "%Y-%m-%d")
        except ValueError:
            continue
        # Nada anterior a hoy (como en Madrid y Castilla y León): un error de fecha del modelo
        # (una exposición de octubre «con fecha 28/10») se colaba como evento activo
        if ev["fecha"] < HOY or ev["fecha"] > LIMITE:
            continue

        ok, motivo = insertar_evento(ev, dry_run)
        estado = "OK" if ok else "skip"
        print(f"    {estado} [{motivo}] {ev['nombre']} — {ev['ciudad']} {ev['fecha']}")
        if ok:
            insertados += 1

    return insertados


def procesar_madrid(fuente, dry_run=False):
    """Madrid Open Data — JSON-LD con @graph."""
    raw = fetch(fuente["url"])
    if not raw:
        return 0
    try:
        data = json.loads(raw)
        # Puede ser lista directa o {@ graph: [...]}
        items = data if isinstance(data, list) else data.get("@graph", [])
    except Exception:
        return 0

    # Categoría real: último tramo de "@type" (…/kos/actividades/TeatroPerformance)
    TIPO_MAP = {
        "TeatroPerformance": "teatro", "DanzaBaile": "teatro", "CircoMagia": "teatro",
        "ComediaMonologo": "teatro", "Zarzuela": "teatro",
        "Musica": "concierto", "JazzSoulFunkySwingReagge": "concierto", "Flamenco": "concierto",
        "ClasicaEspanola": "concierto", "LatinaEspanola": "concierto",
        "CineActividadesAudiovisuales": "cine", "Exposiciones": "exposicion",
        "FiestasNavidadesReyes": "feria", "ActividadesDeportivas": "deporte",
        "CursosTalleres": "taller", "CapacitacionDigital": "curso", "ClubesLectura": "taller",
        "ConferenciasColoquios": "conferencia", "Historia": "conferencia", "Literatura": "conferencia",
        "RecitalesPresentacionesActosLiterarios": "presentacion",
        "ExcursionesItinerariosVisitas": "visita", "ItinerariosOtrasActividadesAmbientales": "itinerario",
        "CuentacuentosTiteresMarionetas": "infantil", "ActividadesEscolares": "escolar",
    }

    insertados = 0
    for item in items:
        nombre = item.get("title", "") or item.get("dtitle", "")
        fecha_raw = item.get("dtstart", "") or item.get("startDate", "")
        desc = item.get("description", "")[:200]
        tipo = TIPO_MAP.get((item.get("@type") or "").rsplit("/", 1)[-1], "otro")

        fecha = fecha_raw[:10] if fecha_raw else ""
        if not nombre or not fecha or fecha < HOY or fecha > LIMITE:
            continue

        # Hora: campo "time" ("18:00"); si falta, la de dtstart ("2027-01-27 18:00:00.0")
        hora = (item.get("time") or "").strip()[:5] or None
        if not hora and len(fecha_raw) >= 16 and fecha_raw[11:16] != "00:00":
            hora = fecha_raw[11:16]

        # Coordenadas específicas del venue (Madrid Open Data las provee)
        location = item.get("location", {}) or {}
        ev_lat = location.get("latitude") or None
        ev_lon = location.get("longitude") or None

        # Nombre del venue y dirección
        ev_location_name = (item.get("event-location", "") or "").strip()
        address = item.get("address", {}) or {}
        street = address.get("streetAddress", "") or "" if isinstance(address, dict) else ""
        direccion = ev_location_name or (street[:150] if street else None)

        ev = {"nombre": nombre, "ciudad": "Madrid", "fecha": fecha,
              "hora_inicio": hora, "direccion": direccion or None,
              "tipo": tipo, "descripcion": desc,
              "_lat": ev_lat, "_lon": ev_lon}
        ok, motivo = insertar_evento(ev, dry_run)
        if ok:
            insertados += 1
            print(f"    OK [{motivo}] {nombre} — {fecha}")

    return insertados


def procesar_jcyl(fuente, dry_run=False):
    """Agenda cultural de la Junta de Castilla y León (Opendatasoft, paginada).
    La mayoría son actos de bibliotecas (clubes de lectura, idiomas...): de una
    biblioteca solo entran teatro y música, y todo ha de empezar a partir de las 16:00."""
    TIPO_MAP = {"Conciertos": "concierto", "Espectáculos": "teatro", "Cine": "cine",
                "Exposiciones": "exposicion", "Otros": "otro"}
    EN_BIBLIOTECA = {"Conciertos", "Espectáculos"}

    ciudades = ",".join(f'"{c}"' for c in fuente["ciudades"])
    where = f"fecha_inicio>=now() AND nombre_localidad IN ({ciudades})"
    items = []
    for offset in range(0, 1000, 100):
        qs = urllib.parse.urlencode({"where": where, "limit": 100, "offset": offset,
                                     "order_by": "fecha_inicio"})
        raw = fetch(f"{fuente['url']}?{qs}")
        if not raw:
            break
        try:
            pagina = json.loads(raw).get("results", [])
        except Exception:
            break
        items += pagina
        if len(pagina) < 100:
            break
    print(f"  {len(items)} eventos futuros en la API")

    insertados = 0
    for item in items:
        categoria = item.get("categoria")
        if categoria not in TIPO_MAP:
            continue
        if item.get("evento_biblioteca") == "SI" and categoria not in EN_BIBLIOTECA:
            continue
        fecha = item.get("fecha_inicio") or ""
        if not fecha or fecha < HOY or fecha > LIMITE:
            continue
        # "19:30 h." → "19:30"; texto libre ("DOS SESIONES") → sin hora
        m = re.search(r"(\d{1,2}):(\d{2})", item.get("hora_inicio") or "")
        hora = f"{int(m.group(1)):02d}:{m.group(2)}" if m else None

        desc = BeautifulSoup(item.get("descripcion") or "", "html.parser").get_text(" ", strip=True)
        # "'Divinas palabras' (ATALAYA)" → "Divinas palabras (ATALAYA)"
        titulo = re.sub(r"^'([^']+)'", r"\1", (item.get("titulo") or "").strip())
        ev = {"nombre": titulo,
              "ciudad": item.get("nombre_localidad"), "fecha": fecha,
              "hora_inicio": hora, "direccion": item.get("lugar_celebracion") or None,
              "tipo": TIPO_MAP[categoria], "descripcion": desc[:200],
              "_lat": item.get("latitud"), "_lon": item.get("longitud")}
        if not ev["nombre"]:
            continue
        ok, motivo = insertar_evento(ev, dry_run)
        print(f"    {'OK' if ok else 'skip'} [{motivo}] {ev['nombre']} — {ev['ciudad']} {fecha}")
        if ok:
            insertados += 1

    return insertados


# ── Main ───────────────────────────────────────────────────────────────────

def brevo_send(subject, html):
    if os.environ.get("SCRAPER_SIN_CORREO"):   # pruebas: no mandar correos a JL
        print(f"  [sin correo] {subject}")
        return
    payload = json.dumps({
        "sender": {"name": "tresycuarto", "email": "hola@tresycuarto.com"},
        "to": [{"email": NOTIFY_TO}],
        "subject": subject,
        "htmlContent": html,
    }).encode()
    req = urllib.request.Request("https://api.brevo.com/v3/smtp/email", data=payload, method="POST")
    req.add_header("api-key", BREVO_KEY)
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.status


def enviar_resumen(resultados, total, dry_run):
    """Envía email con resumen del scraper."""
    fecha = datetime.now().strftime("%d/%m/%Y %H:%M")
    modo  = "DRY-RUN" if dry_run else "REAL"

    # Tabla HTML por fuente
    filas = ""
    for fuente_id, datos in resultados.items():
        icono  = "✅" if datos["insertados"] > 0 else ("❌" if datos["error"] else "⚪")
        estado = datos["error"] if datos["error"] else f"{datos['insertados']} nuevos"
        filas += f"""<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #E7E5E4;">{icono}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #E7E5E4;">{datos['nombre']}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #E7E5E4;color:#78716C;">{datos['candidatos']} candidatos</td>
          <td style="padding:8px 12px;border-bottom:1px solid #E7E5E4;font-weight:700;">{estado}</td>
        </tr>"""

    # Últimos eventos insertados
    try:
        ultimos = d1_query(
            "SELECT nombre, ciudad, fecha, tipo FROM eventos_geo "
            "WHERE id LIKE 'ev_%' ORDER BY rowid DESC LIMIT 10"
        )
        ev_html = "".join(
            f"<li style='margin:4px 0;'><strong>{e['nombre']}</strong> — "
            f"{e['ciudad']} · {e['fecha']} · <em>{e['tipo']}</em></li>"
            for e in ultimos
        )
    except Exception:
        ev_html = "<li>No disponible</li>"

    html = f"""<!DOCTYPE html>
<html><head><meta charset="UTF-8"></head>
<body style="font-family:'Helvetica Neue',Arial,sans-serif;background:#F5F0E8;padding:32px;">
<table width="600" style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;">
  <tr><td style="background:#1C1917;padding:24px 32px;">
    <span style="font-size:20px;font-weight:800;color:#FB923C;letter-spacing:-0.03em;">tresycuarto</span>
    <span style="font-size:12px;color:#78716C;margin-left:12px;">Scraper semanal · {fecha} · {modo}</span>
  </td></tr>
  <tr><td style="padding:28px 32px;">
    <h2 style="margin:0 0 8px;font-size:22px;color:#1C1917;">
      {"🔍 Simulación" if dry_run else "📥"} {total} eventos nuevos esta semana
    </h2>
    <p style="color:#78716C;margin:0 0 24px;">Resultado del scraper de portales de turismo</p>
    <table width="100%" style="border-collapse:collapse;font-size:14px;">
      <thead><tr style="background:#F5F0E8;">
        <th style="padding:8px 12px;text-align:left;"></th>
        <th style="padding:8px 12px;text-align:left;">Fuente</th>
        <th style="padding:8px 12px;text-align:left;">Extraídos</th>
        <th style="padding:8px 12px;text-align:left;">Insertados</th>
      </tr></thead>
      <tbody>{filas}</tbody>
    </table>
  </td></tr>
  <tr><td style="padding:0 32px 28px;">
    <h3 style="font-size:16px;color:#1C1917;margin:0 0 12px;">Últimos 10 eventos en DB</h3>
    <ul style="margin:0;padding-left:20px;font-size:13px;color:#57534E;line-height:1.8;">
      {ev_html}
    </ul>
  </td></tr>
  <tr><td style="background:#1C1917;padding:18px 32px;text-align:center;">
    <span style="font-size:11px;color:#57534E;">tresycuarto.com · Cada día a las 15:15</span>
  </td></tr>
</table>
</body></html>"""

    try:
        brevo_send(f"Scraper semanal — {total} eventos nuevos ({fecha})", html)
        print(f"  Email resumen enviado a {NOTIFY_TO}")
    except Exception as e:
        print(f"  [email error] {e}")


def enviar_alerta_revision(eventos):
    """Manda un email con los eventos que necesitan revisión por posible controversia."""
    fecha = datetime.now().strftime("%d/%m/%Y %H:%M")
    filas = ""
    for ev in eventos:
        # Firma solo de esta acción y este evento (igual que firmaAccion en functions/_seguridad.js):
        # el correo ya no lleva el ADMIN_TOKEN, y la web pide confirmar con un botón.
        firma = hmac.new(ADMIN_TOKEN.encode(), f"rechazar:{ev['id']}".encode(), hashlib.sha256).hexdigest()[:32]
        rechazar_url = f"https://tresycuarto.com/api/eventos/rechazar?{urllib.parse.urlencode({'id': ev['id'], 'firma': firma})}"
        filas += f"""<tr>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;">
            <strong>{ev['nombre']}</strong><br>
            <span style="font-size:12px;color:#78716C;">{ev['ciudad']} · {ev['fecha']} · palabra detectada: <em>{ev['palabra']}</em></span><br>
            <span style="font-size:12px;color:#A8A29E;">{ev['descripcion']}</span>
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #E7E5E4;text-align:center;white-space:nowrap;">
            <a href="{rechazar_url}" style="background:#EF4444;color:white;padding:6px 14px;border-radius:8px;text-decoration:none;font-size:13px;font-weight:700;">Rechazar</a>
          </td>
        </tr>"""

    html = f"""<!DOCTYPE html>
<html><head><meta charset="UTF-8"></head>
<body style="font-family:'Helvetica Neue',Arial,sans-serif;background:#F5F0E8;padding:32px;">
<table width="600" style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;">
  <tr><td style="background:#1C1917;padding:24px 32px;">
    <span style="font-size:20px;font-weight:800;color:#FB923C;letter-spacing:-0.03em;">tresycuarto</span>
    <span style="font-size:12px;color:#78716C;margin-left:12px;">Revisión de contenido · {fecha}</span>
  </td></tr>
  <tr><td style="padding:28px 32px;">
    <h2 style="margin:0 0 8px;font-size:20px;color:#1C1917;">⚠️ {len(eventos)} evento(s) para revisar</h2>
    <p style="color:#78716C;margin:0 0 24px;font-size:14px;">
      Estos eventos se han publicado automáticamente pero contienen palabras que podrían ser sensibles en un contexto diferente. Pulsa "Rechazar" si no te parece apropiado.
    </p>
    <table width="100%" style="border-collapse:collapse;font-size:14px;">
      <tbody>{filas}</tbody>
    </table>
  </td></tr>
  <tr><td style="background:#1C1917;padding:18px 32px;text-align:center;">
    <span style="font-size:11px;color:#57534E;">tresycuarto.com · Cada día a las 15:15</span>
  </td></tr>
</table>
</body></html>"""

    try:
        brevo_send(f"⚠️ {len(eventos)} evento(s) para revisar — tresycuarto", html)
        print(f"  Alerta revisión enviada: {len(eventos)} evento(s)")
    except Exception as e:
        print(f"  [email error alerta] {e}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--comunidad", help="ID de comunidad específica")
    parser.add_argument("--dry-run", action="store_true",
                        help="No inserta en D1, solo muestra qué encontraría")
    args = parser.parse_args()

    fuentes = [f for f in FUENTES if not f.get("retirada")]   # "retirada": fuente muerta, se conserva anotada
    if args.comunidad:
        fuentes = [f for f in FUENTES if f["id"] == args.comunidad]
        if not fuentes:
            print(f"Comunidad '{args.comunidad}' no encontrada.")
            print("Disponibles:", [f["id"] for f in FUENTES])
            sys.exit(1)

    total       = 0
    resultados  = {}   # fuente_id → {nombre, candidatos, insertados, error}

    descargar_modelo()   # empezar con el modelo fresco (ver descargar_modelo)
    DESCARGAR_CADA = 6   # fuentes entre descargas del modelo: la caché de prompts no llega a llenar la RAM
    for n_fuente, fuente in enumerate(fuentes, 1):
        if n_fuente > 1 and (n_fuente - 1) % DESCARGAR_CADA == 0:
            descargar_modelo()
        resultados[fuente["id"]] = {
            "nombre": fuente["nombre"], "candidatos": 0,
            "insertados": 0, "error": "",
        }

    # Parchear procesar_fuente para recoger estadísticas
    for fuente in fuentes:
        rid = fuente["id"]
        try:
            n = procesar_fuente(fuente, dry_run=args.dry_run)
            resultados[rid]["insertados"] = n
            total += n
        except Exception as e:
            resultados[rid]["error"] = str(e)[:60]
            print(f"  [error] {fuente['nombre']}: {e}")

    print(f"\n{'='*50}")
    print(f"Total eventos {'encontrados' if args.dry_run else 'insertados'}: {total}")

    if not args.dry_run and total > 0:
        print("\nEjecutando matching eventos → locales...")
        import subprocess
        subprocess.run([
            "python3",
            str(__file__).replace("scraper_eventos.py", "matching_eventos.py")
        ])

    # Enviar resumen por email (siempre, no solo en dry-run)
    enviar_resumen(resultados, total, args.dry_run)

    # Alerta de revisión solo si hay eventos con posible controversia
    if EVENTOS_REVISION and not args.dry_run:
        print(f"\n⚠ {len(EVENTOS_REVISION)} evento(s) con posible controversia — enviando alerta...")
        enviar_alerta_revision(EVENTOS_REVISION)


if __name__ == "__main__":
    main()
