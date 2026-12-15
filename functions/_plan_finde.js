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

// Ciudades con edición esta semana (≥ MIN_EVENTOS eventos reales). Solo las que tienen página.
export async function ciudadesConEdicion(env) {
  const v = ventanaFinde();
  const { results } = await env.DB.prepare(
    `SELECT ciudad, COUNT(*) AS n FROM eventos_geo
      WHERE activo = 1 AND estado IN ${ESTADOS} AND fecha BETWEEN ? AND ?
      GROUP BY ciudad HAVING n >= ? ORDER BY n DESC`
  ).bind(v.desde, v.hasta, MIN_EVENTOS).all();
  return {
    ventana: v,
    ciudades: results.filter(r => POR_NOMBRE.has(r.ciudad)).map(r => ({ ciudad: r.ciudad, slug: POR_NOMBRE.get(r.ciudad), n: r.n })),
  };
}

// Edición de una ciudad: eventos de la ventana + locales cercanos (solo con ubicación real del
// evento: «aleatorio» no es cercano) + nota solo si es real (regla de CLAUDE.md).
export async function cargarEdicion(env, ciudad) {
  const v = ventanaFinde();
  const { results: eventos } = await env.DB.prepare(
    `SELECT id, nombre, tipo, fecha, hora_inicio, direccion, descripcion, con_ninos
       FROM eventos_geo
      WHERE activo = 1 AND estado IN ${ESTADOS} AND ciudad = ? AND fecha BETWEEN ? AND ?
      ORDER BY fecha, COALESCE(hora_inicio, '99:99'), nombre
      LIMIT ?`
  ).bind(ciudad, v.desde, v.hasta, MAX_EVENTOS).all();
  const { results: cuenta } = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM eventos_geo WHERE activo = 1 AND estado IN ${ESTADOS} AND ciudad = ? AND fecha BETWEEN ? AND ?`
  ).bind(ciudad, v.desde, v.hasta).all();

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
  return { ventana: v, eventos, total: cuenta[0]?.n || 0, cercanos };
}
