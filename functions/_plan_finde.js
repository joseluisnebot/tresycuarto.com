// «Plan del finde»: edición pública por ciudad (viernes a domingo) con los eventos reales de
// la base de datos y los locales cercanos a cada uno. Es la misma materia prima del correo
// semanal (eventos_geo + eventos_geo_locales), así que NO se genera relleno: una ciudad sin
// al menos MIN_EVENTOS eventos esa semana no tiene edición (la página sale con noindex).
import CITIES from "../data/cities.json";

export const MIN_EVENTOS = 2;     // por debajo, no hay edición: noindex y sin sitemap
const MAX_EVENTOS = 12;           // Madrid tiene cientos: se enseñan los primeros por fecha
const LOCALES_POR_EVENTO = 3;

const POR_SLUG = new Map(CITIES.map(c => [c.slug, c.nombre]));
const POR_NOMBRE = new Map(CITIES.map(c => [c.nombre, c.slug]));
export const nombreCiudad = slug => POR_SLUG.get(slug) || null;
export const slugCiudad = nombre => POR_NOMBRE.get(nombre) || null;

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const sumaDias = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Fecha de hoy en Madrid (no en UTC: a las 00:30 del viernes ya es viernes)
export function hoyMadrid(ahora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(ahora);
}

// De lunes a jueves: del viernes al domingo que vienen. Viernes a domingo: de hoy al domingo.
export function ventanaFinde(hoy = hoyMadrid()) {
  const wd = new Date(`${hoy}T12:00:00Z`).getUTCDay();   // 0 = domingo
  const hasta = sumaDias(hoy, (7 - wd) % 7);
  const desde = wd >= 1 && wd <= 4 ? sumaDias(hoy, 5 - wd) : hoy;
  return { desde, hasta };
}

export function fechaLarga(ymd) {
  const d = new Date(`${ymd}T12:00:00Z`);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}`;
}
export function rangoTexto({ desde, hasta }) {
  const a = new Date(`${desde}T12:00:00Z`), b = new Date(`${hasta}T12:00:00Z`);
  if (desde === hasta) return `el ${DIAS[b.getUTCDay()]} ${b.getUTCDate()} de ${MESES[b.getUTCMonth()]}`;
  const mes = a.getUTCMonth() === b.getUTCMonth() ? "" : ` de ${MESES[a.getUTCMonth()]}`;
  return `del ${DIAS[a.getUTCDay()]} ${a.getUTCDate()}${mes} al ${DIAS[b.getUTCDay()]} ${b.getUTCDate()} de ${MESES[b.getUTCMonth()]}`;
}

const ESTADOS = "('aprobado','enviado')";

// El scraper recoge a veces el mismo acto de dos agendas con el nombre escrito distinto
// («Concierto. «Recital de piano, por X»» y «Concierto: Recital de piano por X»). En una página
// pública eso es contenido repetido: se queda uno por acto (misma fecha, misma hora o sin hora,
// y nombres casi iguales).
const PARADAS = new Set(["para", "por", "con", "del", "los", "las", "una", "uno", "the", "de", "la", "el", "en", "y", "a", "al"]);
const palabras = n => new Set(String(n || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2 && !PARADAS.has(w)));
function parecidos(a, b) {
  if (!a.size || !b.size) return false;
  let comun = 0; for (const w of a) if (b.has(w)) comun++;
  return comun / (a.size + b.size - comun) >= 0.6 || comun / Math.min(a.size, b.size) >= 0.85;
}
export function sinDuplicados(eventos) {
  const quedan = [];
  for (const e of eventos) {
    const w = palabras(e.nombre);
    const repetido = quedan.some(q => q.fecha === e.fecha
      && (!q.hora_inicio || !e.hora_inicio || q.hora_inicio === e.hora_inicio) && parecidos(q._w, w));
    if (!repetido) quedan.push(Object.assign(e, { _w: w }));
  }
  return quedan;
}
async function eventosVentana(env, ciudad, v, limite) {
  const { results } = await env.DB.prepare(
    `SELECT id, nombre, tipo, fecha, hora_inicio, direccion, descripcion, con_ninos
       FROM eventos_geo
      WHERE activo = 1 AND estado IN ${ESTADOS} AND ciudad = ? AND fecha BETWEEN ? AND ?
      ORDER BY fecha, COALESCE(hora_inicio, '99:99'), nombre
      LIMIT ?`
  ).bind(ciudad, v.desde, v.hasta, limite).all();
  return sinDuplicados(results);
}

// Ciudades con edición esta semana (≥ MIN_EVENTOS eventos reales, sin duplicados). Solo las que tienen página.
export async function ciudadesConEdicion(env) {
  const v = ventanaFinde();
  const { results } = await env.DB.prepare(
    `SELECT ciudad, COUNT(*) AS n FROM eventos_geo
      WHERE activo = 1 AND estado IN ${ESTADOS} AND fecha BETWEEN ? AND ?
      GROUP BY ciudad HAVING n >= ? ORDER BY n DESC`
  ).bind(v.desde, v.hasta, MIN_EVENTOS).all();
  const ciudades = [];
  for (const r of results.filter(r => POR_NOMBRE.has(r.ciudad))) {
    const vistos = await eventosVentana(env, r.ciudad, v, 60);
    const n = r.n - (Math.min(r.n, 60) - vistos.length);   // restamos los duplicados que hemos visto
    if (n >= MIN_EVENTOS) ciudades.push({ ciudad: r.ciudad, slug: POR_NOMBRE.get(r.ciudad), n });
  }
  return { ventana: v, ciudades: ciudades.sort((x, y) => y.n - x.n) };
}

// Edición de una ciudad: eventos de la ventana + locales cercanos (solo con ubicación real del
// evento: «aleatorio» no es cercano) + nota solo si es real (regla de CLAUDE.md).
export async function cargarEdicion(env, ciudad) {
  const v = ventanaFinde();
  const vistos = await eventosVentana(env, ciudad, v, 60);
  const eventos = vistos.slice(0, MAX_EVENTOS);
  const { results: cuenta } = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM eventos_geo WHERE activo = 1 AND estado IN ${ESTADOS} AND ciudad = ? AND fecha BETWEEN ? AND ?`
  ).bind(ciudad, v.desde, v.hasta).all();
  const bruto = cuenta[0]?.n || 0;
  const total = bruto - (Math.min(bruto, 60) - vistos.length);   // sin los duplicados vistos

  const cercanos = new Map();
  if (eventos.length) {
    const marcas = eventos.map(() => "?").join(",");
    const { results: filas } = await env.DB.prepare(
      `SELECT el.evento_id, el.distancia_m, l.nombre, l.tipo, l.slug, l.terraza,
              CASE WHEN (l.google_place_id IS NOT NULL AND l.google_place_id <> '' AND l.rating_count <= 5000) THEN l.rating END AS rating
         FROM eventos_geo_locales el
         JOIN locales l ON l.id = el.local_id
        WHERE el.evento_id IN (${marcas}) AND el.distancia_m >= 0 AND l.slug IS NOT NULL
          AND (l.fuente IS NULL OR l.fuente NOT IN ('demo','spam','b2b_pendiente'))
        ORDER BY el.evento_id, el.distancia_m`
    ).bind(...eventos.map(e => e.id)).all();
    for (const f of filas) {
      const l = cercanos.get(f.evento_id) || [];
      if (l.length < LOCALES_POR_EVENTO) { l.push(f); cercanos.set(f.evento_id, l); }
    }
  }
  for (const e of eventos) delete e._w;
  return { ventana: v, eventos, total, cercanos };
}
