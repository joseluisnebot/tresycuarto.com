import { PENDIENTE, respuestaPendiente, pareceAdulto, urlSegura } from "../../_seguridad.js";

async function getAuthUser(env, request) {
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return null;
  const now = new Date().toISOString();

  const { results: users } = await env.DB.prepare(
    "SELECT * FROM usuarios WHERE session_token = ? AND session_expires > ?"
  ).bind(token, now).all();
  if (!users.length) return null;
  const user = users[0];

  const localId = request.headers.get("X-Local-Id");
  let ulStmt;
  if (localId) {
    ulStmt = env.DB.prepare("SELECT * FROM usuario_locales WHERE usuario_id = ? AND local_id = ?").bind(user.id, localId);
  } else {
    ulStmt = env.DB.prepare("SELECT * FROM usuario_locales WHERE usuario_id = ? LIMIT 1").bind(user.id);
  }
  const { results: uls } = await ulStmt.all();
  if (!uls.length) return null;
  const ul = uls[0];

  return {
    id: user.id,
    ul_id: ul.id,
    email: user.email,
    verified: user.verified,
    local_id: ul.local_id,
    slug: ul.slug,
    plan: ul.plan || "trial",
    trial_inicio: ul.trial_inicio,
    plan_expires: ul.plan_expires,
    stripe_customer_id: ul.stripe_customer_id,
  };
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { results } = await env.DB.prepare(
    "SELECT id, nombre, tipo, ciudad, lat, lon, direccion, codigo_postal, telefono, web, instagram, horario, terraza, musica, descripcion, foto_perfil, fotos, menu_url, slug, redes FROM locales WHERE id = ?"
  ).bind(user.local_id).all();

  // Lista de todos los locales del usuario (para selector en dashboard)
  const { results: userLocales } = await env.DB.prepare(
    "SELECT ul.local_id, ul.slug, l.nombre, l.ciudad FROM usuario_locales ul LEFT JOIN locales l ON l.id = ul.local_id WHERE ul.usuario_id = ? ORDER BY ul.created_at ASC"
  ).bind(user.id).all();

  const local = results[0] || null;
  return Response.json({ local, email: user.email, plan: user.plan, trial_inicio: user.trial_inicio, plan_expires: user.plan_expires || null, slug: user.slug, verified: user.verified === 1, pendiente: user.plan === PENDIENTE, locales: userLocales, theme: user.theme || null });
}

export async function onRequestPut(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (user.plan === PENDIENTE) return respuestaPendiente();
  if (!user.verified) return Response.json({ error: "Confirma tu email (revisa tu bandeja) para poder editar tu ficha." }, { status: 403 });

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }

  const ALLOWED = ["nombre", "descripcion", "telefono", "web", "instagram", "horario", "terraza", "redes", "direccion"];

  // El filtro de adultos del alta no servía de nada si después se podía renombrar el
  // local a lo que fuera desde aquí.
  if (pareceAdulto(body.nombre, body.descripcion, body.web, body.instagram, body.redes, body.direccion)) {
    return Response.json({ error: "Ese contenido no está permitido en tresycuarto." }, { status: 400 });
  }
  // Web solo http(s): "javascript:…" se pintaba tal cual como enlace en la ficha.
  if ("web" in body && body.web) {
    const web = urlSegura(body.web);
    if (!web) return Response.json({ error: "La web debe empezar por http:// o https://" }, { status: 400 });
    body.web = web;
  }
  for (const k of ALLOWED) {
    if (k in body && body[k] != null && !["string", "number", "boolean"].includes(typeof body[k])) {
      return Response.json({ error: "Formato inválido" }, { status: 400 });
    }
    if (typeof body[k] === "string" && body[k].length > 3000) {
      return Response.json({ error: "Texto demasiado largo" }, { status: 400 });
    }
  }
  const updates = [];
  const values = [];

  for (const field of ALLOWED) {
    if (field in body) {
      updates.push(`${field} = ?`);
      values.push(body[field]);
    }
  }

  if (!updates.length) return Response.json({ error: "Nada que actualizar" }, { status: 400 });

  values.push(user.local_id);
  await env.DB.prepare(`UPDATE locales SET ${updates.join(", ")} WHERE id = ?`).bind(...values).run();

  // Geocodificar dirección si cambió
  if (body.direccion) {
    try {
      const { results: localRow } = await env.DB.prepare("SELECT ciudad FROM locales WHERE id = ?").bind(user.local_id).all();
      const ciudad = localRow[0]?.ciudad || "";
      const query = encodeURIComponent(`${body.direccion}, ${ciudad}, España`);
      const geoRes = await fetch(`https://nominatim.openstreetmap.org/search?q=${query}&format=json&limit=1`, {
        headers: { "User-Agent": "tresycuarto.com/1.0 (hola@tresycuarto.com)" },
      });
      const geoData = await geoRes.json();
      if (geoData.length > 0) {
        const lat = parseFloat(geoData[0].lat);
        const lon = parseFloat(geoData[0].lon);
        await env.DB.prepare("UPDATE locales SET lat = ?, lon = ? WHERE id = ?").bind(lat, lon, user.local_id).run();
      }
    } catch { /* geocodificación no crítica */ }
  }

  // El slug NO se cambia desde el panel (revisión de seguridad 04/12/2026): reescribía
  // locales.slug, la URL pública ya indexada de la ficha (quedaba en 404), y como solo
  // se comprobaba contra usuario_locales, un dueño podía ponerse el slug de otro bar de
  // su ciudad. Si alguien necesita cambiarlo, se hace a mano.

  return Response.json({ ok: true });
}

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Local-Id",
    },
  });
}
