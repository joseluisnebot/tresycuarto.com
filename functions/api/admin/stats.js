import { exigirAdmin, tokenBearer } from "../../_seguridad.js";

const ZONE_ID = "5cde45781dcb65b4336b5c8626603520";

export async function onRequestGet(context) {
  const { env, request } = context;

  const token = tokenBearer(request);   // cabecera, no ?token= (se quedaba en logs)
  const denegado = await exigirAdmin(env, request, token);
  if (denegado) return denegado;

  const hace7dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [
    { results: localStats },
    { results: solicitudes },
    { results: calidadRows },
    { results: geocoderRows },
    { results: b2bRows },
    { results: b2bListaRows },
    { results: eventosPendientes },
    { results: emailsPersonales },
    { results: reclamaciones },
    { results: localesNuevos },
  ] = await Promise.all([
    env.DB.prepare("SELECT ciudad, COUNT(*) as total FROM locales GROUP BY ciudad ORDER BY total DESC").all(),
    // Solo las que requieren acción. Los claims auto-otorgados quedan guardados en la
    // tabla para trazabilidad, pero no son cola de aprobación: si se "aprobaran" otra
    // vez se reenviarían los correos al dueño.
    env.DB.prepare("SELECT * FROM solicitudes WHERE estado = 'pendiente' ORDER BY creado_en DESC LIMIT 50").all(),
    env.DB.prepare(`
      SELECT ciudad,
        COUNT(*) as total,
        SUM(CASE WHEN direccion IS NOT NULL AND direccion != '' THEN 1 ELSE 0 END) as con_dir,
        SUM(CASE WHEN instagram IS NOT NULL AND instagram != '' THEN 1 ELSE 0 END) as con_ig,
        SUM(CASE WHEN web IS NOT NULL AND web != '' THEN 1 ELSE 0 END) as con_web,
        SUM(CASE WHEN telefono IS NOT NULL AND telefono != '' THEN 1 ELSE 0 END) as con_tel
      FROM locales GROUP BY ciudad ORDER BY ciudad
    `).all(),
    env.DB.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN direccion IS NOT NULL AND direccion != '' THEN 1 ELSE 0 END) as con_dir,
        SUM(CASE WHEN direccion IS NULL OR direccion = '' THEN 1 ELSE 0 END) as pendientes
      FROM locales
    `).all(),
    env.DB.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN u.verified = 1 THEN 1 ELSE 0 END) as verificados,
        SUM(CASE WHEN u.created_at >= ? THEN 1 ELSE 0 END) as esta_semana
      FROM usuarios u
    `).bind(hace7dias).all(),
    env.DB.prepare(`
      SELECT u.email, ul.slug, ul.plan, u.verified, u.created_at,
             l.nombre, l.ciudad, l.tipo
      FROM usuarios u
      JOIN usuario_locales ul ON ul.usuario_id = u.id
      LEFT JOIN locales l ON l.id = ul.local_id
      ORDER BY u.created_at DESC LIMIT 20
    `).all(),
    env.DB.prepare(`
      SELECT id, nombre, ciudad, fecha, hora_inicio, direccion, tipo, descripcion, radio_m, dias_previos_envio, estado
      FROM eventos_geo
      WHERE estado IN ('pendiente', 'revision_enviada')
      ORDER BY fecha ASC
    `).all(),
    env.DB.prepare(`
      SELECT id, nombre, ciudad, tipo, email_personal, web, instagram, slug, rating
      FROM locales
      WHERE email_personal IS NOT NULL AND email_personal != ''
        AND claimed = 0
        AND (email_outreach_sent IS NULL OR email_outreach_sent = 0)
      ORDER BY rating DESC NULLS LAST
      LIMIT 50
    `).all(),
    // Reclamaciones de fichas existentes pendientes de aprobar (usuario_locales.plan='pendiente').
    // Columnas explícitas: nada de la fila de usuarios salvo el correo y si lo ha verificado.
    env.DB.prepare(`
      SELECT ul.id, ul.created_at, u.email, u.verified,
             l.nombre, l.ciudad, l.direccion, l.telefono, l.web, l.instagram, l.slug
      FROM usuario_locales ul
      JOIN usuarios u ON u.id = ul.usuario_id
      LEFT JOIN locales l ON l.id = ul.local_id
      WHERE ul.plan = 'pendiente'
      ORDER BY ul.created_at DESC LIMIT 50
    `).all(),
    // Locales NUEVOS de propietario pendientes de aprobar (locales.fuente='b2b_pendiente').
    env.DB.prepare(`
      SELECT l.id, l.creado_en, l.nombre, l.tipo, l.ciudad, l.direccion, l.telefono, l.web, l.instagram,
             u.email, u.verified
      FROM locales l
      LEFT JOIN usuario_locales ul ON ul.local_id = l.id
      LEFT JOIN usuarios u ON u.id = ul.usuario_id
      WHERE l.fuente = 'b2b_pendiente'
      ORDER BY l.creado_en DESC LIMIT 50
    `).all(),
  ]);

  const totalLocales = localStats.reduce((s, r) => s + r.total, 0);
  const geocoder = geocoderRows[0] || { total: 0, con_dir: 0, pendientes: 0 };
  const b2b = b2bRows[0] || { total: 0, verificados: 0, esta_semana: 0 };

  // Suscriptores desde Listmonk
  let suscriptores = 0;
  let listaSuscriptores = [];
  let suscriptoresEstaSemana = 0;
  try {
    const auth = btoa(`${env.LISTMONK_API_USER}:${env.LISTMONK_API_PASS}`);
    const lmHeaders = { Authorization: `Basic ${auth}` };
    if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
      lmHeaders["CF-Access-Client-Id"] = env.CF_ACCESS_CLIENT_ID;
      lmHeaders["CF-Access-Client-Secret"] = env.CF_ACCESS_CLIENT_SECRET;
    }
    const lmRes = await fetch("https://listmonk.tresycuarto.com/api/subscribers?page=1&per_page=100&order_by=created_at&order=DESC", {
      headers: lmHeaders,
    });
    const lmData = await lmRes.json();
    suscriptores = lmData.data?.total || 0;
    const hace7dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    listaSuscriptores = (lmData.data?.results || []).map(s => ({
      email: s.email,
      ciudad: s.attribs?.ciudades?.join(", ") || s.attribs?.ciudad || "",
      fecha: s.created_at?.slice(0, 10) || "",
      status: s.status,
    }));
    suscriptoresEstaSemana = listaSuscriptores.filter(s => s.fecha >= hace7dias).length;
  } catch {}

  // Analytics Cloudflare.
  // Dos consultas: el total por día (httpRequests1dGroups) y las VISITAS desde España
  // (httpRequestsAdaptiveGroups). Antes las dos iban en una sola con `clientCountryName` dentro
  // de httpRequests1dGroups, que Cloudflare ya no admite: fallaba la consulta entera y el
  // `catch {}` lo tragaba en silencio (el panel enseñaba 0 visitas sin ningún aviso).
  // `analiticaError` dice ahora qué responde Cloudflare (sin ningún secreto).
  let visitas = [];
  let visitasEspana = [];
  let visitantesEspanaSemana = 0;
  let analiticaError = null;
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const gql = async (query) => {
      const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
        method: "POST",
        headers: { "Authorization": `Bearer ${env.CF_ANALYTICS_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.errors?.length) {
        throw new Error(`HTTP ${res.status} ${(data.errors?.[0]?.message || data.errors?.[0]?.code || "").toString().slice(0, 160)}`);
      }
      return data.data?.viewer?.zones?.[0] || {};
    };
    const total = await gql(`{ viewer { zones(filter: { zoneTag: "${ZONE_ID}" }) {
      total: httpRequests1dGroups(limit: 7, orderBy: [date_ASC], filter: { date_gt: "${since}" }) {
        dimensions { date }
        sum { pageViews }
        uniq { uniques }
      }
    } } }`);
    visitas = total.total || [];
    const es = await gql(`{ viewer { zones(filter: { zoneTag: "${ZONE_ID}" }) {
      espana: httpRequestsAdaptiveGroups(limit: 10, orderBy: [date_ASC], filter: { date_gt: "${since}", clientCountryName: "ES", requestSource: "eyeball" }) {
        dimensions { date }
        sum { visits }
      }
    } } }`);
    // Misma forma que antes (el panel lee uniq.uniques), pero con VISITAS: la consulta ya no da únicos por país
    visitasEspana = (es.espana || []).map(g => ({
      dimensions: g.dimensions,
      sum: { pageViews: g.sum.visits },
      uniq: { uniques: g.sum.visits },
    }));
    visitantesEspanaSemana = visitasEspana.reduce((s, v) => s + v.uniq.uniques, 0);
  } catch (e) {
    analiticaError = String(e?.message || e).slice(0, 200);
  }

  const conversion = visitantesEspanaSemana > 0
    ? ((suscriptoresEstaSemana / visitantesEspanaSemana) * 100).toFixed(1)
    : null;

  return Response.json({
    suscriptores,
    listaSuscriptores,
    suscriptoresEstaSemana,
    totalLocales,
    totalSolicitudes: solicitudes.length,
    localStats,
    solicitudes,
    visitas,
    visitasEspana,
    visitantesEspanaSemana,
    conversion,
    calidad: calidadRows,
    geocoder,
    b2b,
    b2bLista: b2bListaRows,
    eventosPendientes,
    analiticaError,
    emailsPersonales,
    reclamaciones,
    localesNuevos,
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
