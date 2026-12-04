import { PENDIENTE, respuestaPendiente, pareceAdulto, urlSegura } from "../../_seguridad.js";

// Enlace solo http(s) ("javascript:…" se pintaba como enlace en la ficha y la bio) y
// sin contenido para adultos. Devuelve el mensaje de error o null.
function validarEvento(b) {
  if (pareceAdulto(b.titulo, b.descripcion, b.enlace)) return "Ese contenido no está permitido en tresycuarto.";
  if (b.enlace && !urlSegura(b.enlace)) return "El enlace debe empezar por http:// o https://";
  for (const k of ["titulo", "descripcion", "enlace", "precio", "fecha", "hora_inicio", "hora_fin"]) {
    if (b[k] != null && typeof b[k] !== "string") return "Formato inválido";
    if (typeof b[k] === "string" && b[k].length > 2000) return "Texto demasiado largo";
  }
  return null;
}

async function getAuthUser(env, request) {
  const token = (request.headers.get("Authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  const now = new Date().toISOString();

  const { results: users } = await env.DB.prepare(
    "SELECT * FROM usuarios WHERE session_token = ? AND session_expires > ?"
  ).bind(token, now).all();
  if (!users.length) return null;
  const user = users[0];

  const localId = request.headers.get("X-Local-Id");
  const { results: uls } = localId
    ? await env.DB.prepare("SELECT * FROM usuario_locales WHERE usuario_id = ? AND local_id = ?").bind(user.id, localId).all()
    : await env.DB.prepare("SELECT * FROM usuario_locales WHERE usuario_id = ? LIMIT 1").bind(user.id).all();
  if (!uls.length) return null;
  const ul = uls[0];

  return {
    id: user.id, ul_id: ul.id, verified: user.verified,
    local_id: ul.local_id, slug: ul.slug,
    plan: ul.plan || "trial", trial_inicio: ul.trial_inicio, plan_expires: ul.plan_expires,
  };
}

function isPlanActive(user) {
  // Modelo gratuito (decidido 2026-06-12): todas las funciones abiertas para todos.
  // Para reactivar el freemium, restaurar la lógica de plan/trial y el botón "Hazte Pro".
  return true;
}

// GET — lista eventos del local
export async function onRequestGet(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { results } = await env.DB.prepare(
    "SELECT * FROM eventos WHERE local_id = ? ORDER BY fecha ASC, hora_inicio ASC"
  ).bind(user.local_id).all();

  return Response.json({ eventos: results });
}

// POST — crear evento
export async function onRequestPost(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (user.plan === PENDIENTE) return respuestaPendiente();
  if (!user.verified) return Response.json({ error: "Confirma tu email para poder publicar eventos." }, { status: 403 });

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }

  const { titulo, descripcion, fecha, hora_inicio, hora_fin, precio, enlace } = body;
  if (!titulo || !fecha) return Response.json({ error: "Título y fecha son obligatorios" }, { status: 400 });
  const invalido = validarEvento(body);
  if (invalido) return Response.json({ error: invalido }, { status: 400 });

  const { meta } = await env.DB.prepare(
    "INSERT INTO eventos (local_id, titulo, descripcion, fecha, hora_inicio, hora_fin, precio, enlace) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(user.local_id, titulo, descripcion || null, fecha, hora_inicio || null, hora_fin || null, precio || null, enlace ? urlSegura(enlace) : null).run();

  return Response.json({ ok: true, id: meta.last_row_id });
}

// PUT — editar evento
export async function onRequestPut(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (user.plan === PENDIENTE) return respuestaPendiente();
  if (!user.verified) return Response.json({ error: "Confirma tu email para poder editar eventos." }, { status: 403 });

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }

  const { id, titulo, descripcion, fecha, hora_inicio, hora_fin, precio, enlace } = body;
  if (!id || !titulo || !fecha) return Response.json({ error: "id, título y fecha son obligatorios" }, { status: 400 });
  const invalido = validarEvento(body);
  if (invalido) return Response.json({ error: invalido }, { status: 400 });

  // Verificar que pertenece a este local
  const { results } = await env.DB.prepare("SELECT id FROM eventos WHERE id = ? AND local_id = ?").bind(id, user.local_id).all();
  if (!results.length) return Response.json({ error: "No encontrado" }, { status: 404 });

  await env.DB.prepare(
    "UPDATE eventos SET titulo=?, descripcion=?, fecha=?, hora_inicio=?, hora_fin=?, precio=?, enlace=? WHERE id=?"
  ).bind(titulo, descripcion || null, fecha, hora_inicio || null, hora_fin || null, precio || null, enlace ? urlSegura(enlace) : null, id).run();

  return Response.json({ ok: true });
}

// DELETE — eliminar evento (?id=...)
export async function onRequestDelete(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (user.plan === PENDIENTE) return respuestaPendiente();
  if (!user.verified) return Response.json({ error: "Confirma tu email para poder gestionar eventos." }, { status: 403 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Falta id" }, { status: 400 });

  // Verificar que el evento pertenece a este local
  const { results } = await env.DB.prepare("SELECT id FROM eventos WHERE id = ? AND local_id = ?").bind(id, user.local_id).all();
  if (!results.length) return Response.json({ error: "No encontrado" }, { status: 404 });

  await env.DB.prepare("DELETE FROM eventos WHERE id = ?").bind(id).run();
  return Response.json({ ok: true });
}
