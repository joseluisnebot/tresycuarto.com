import { PENDIENTE, respuestaPendiente, tipoReal } from "../../_seguridad.js";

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
    id: user.id, ul_id: ul.id, email: user.email, verified: user.verified,
    local_id: ul.local_id, slug: ul.slug,
    plan: ul.plan || "trial", trial_inicio: ul.trial_inicio, plan_expires: ul.plan_expires,
  };
}

function isPlanActive(user) {
  // Modelo gratuito (decidido 2026-06-12): todas las funciones abiertas para todos.
  // Para reactivar el freemium, restaurar la lógica de plan/trial y el botón "Hazte Pro".
  return true;
}

// GET — lista de fotos del local
export async function onRequestGet(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { results } = await env.DB.prepare("SELECT foto_perfil, fotos FROM locales WHERE id = ?").bind(user.local_id).all();
  const local = results[0] || {};
  const fotos = local.fotos ? JSON.parse(local.fotos) : [];
  return Response.json({ foto_perfil: local.foto_perfil || null, fotos });
}

// POST — subir foto (multipart/form-data con campo "file" y "tipo": "perfil"|"galeria")
export async function onRequestPost(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (user.plan === PENDIENTE) return respuestaPendiente();
  if (!user.verified) return Response.json({ error: "Confirma tu email para poder subir fotos." }, { status: 403 });

  let formData;
  try { formData = await request.formData(); } catch { return Response.json({ error: "Formato inválido" }, { status: 400 }); }

  const file = formData.get("file");
  const tipo = formData.get("tipo") || "galeria"; // "perfil" | "galeria"

  if (!file || typeof file === "string") return Response.json({ error: "Falta el archivo" }, { status: 400 });
  if (file.size > 2 * 1024 * 1024) return Response.json({ error: "Máximo 2MB por foto" }, { status: 400 });
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return Response.json({ error: "Solo se aceptan JPG, PNG o WebP" }, { status: 400 });
  }
  // El tipo se decide por los bytes reales, no por lo que declare el navegador
  const datos = await file.arrayBuffer();
  const mime = tipoReal(datos);
  if (!mime || !["image/jpeg", "image/png", "image/webp"].includes(mime)) {
    return Response.json({ error: "Solo se aceptan JPG, PNG o WebP" }, { status: 400 });
  }

  // Plan check para galería (perfil de foto siempre libre)
  if (tipo === "galeria" && !isPlanActive(user)) {
    return Response.json({ error: "La galería requiere el plan Pro" }, { status: 403 });
  }

  // Limitar galería a 6 fotos
  if (tipo === "galeria") {
    const { results } = await env.DB.prepare("SELECT fotos FROM locales WHERE id = ?").bind(user.local_id).all();
    const fotosActuales = results[0]?.fotos ? JSON.parse(results[0].fotos) : [];
    if (fotosActuales.length >= 6) return Response.json({ error: "Máximo 6 fotos en la galería" }, { status: 400 });
  }

  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const folder = user.slug || user.local_id;
  const key = `${folder}/${tipo === "perfil" ? "perfil" : `galeria_${Date.now()}`}.${ext}`;

  await env.MEDIA.put(key, datos, {
    httpMetadata: { contentType: mime, cacheControl: "public, max-age=31536000" },
  });

  const url = `https://media.tresycuarto.com/${key}`;

  if (tipo === "perfil") {
    await env.DB.prepare("UPDATE locales SET foto_perfil = ? WHERE id = ?").bind(url, user.local_id).run();
  } else {
    const { results } = await env.DB.prepare("SELECT fotos FROM locales WHERE id = ?").bind(user.local_id).all();
    const fotos = results[0]?.fotos ? JSON.parse(results[0].fotos) : [];
    fotos.push(url);
    await env.DB.prepare("UPDATE locales SET fotos = ? WHERE id = ?").bind(JSON.stringify(fotos), user.local_id).run();
  }

  return Response.json({ ok: true, url });
}

// DELETE — eliminar foto (?url=...)
export async function onRequestDelete(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });
  if (user.plan === PENDIENTE) return respuestaPendiente();
  if (!user.verified) return Response.json({ error: "Confirma tu email para poder gestionar tus fotos." }, { status: 403 });

  const url = new URL(request.url).searchParams.get("url");
  if (!url) return Response.json({ error: "Falta url" }, { status: 400 });

  // Verificar que la foto pertenece a este local
  const validFolders = [user.local_id, user.slug].filter(Boolean);
  if (!validFolders.some(f => url.includes(`/${f}/`))) return Response.json({ error: "No autorizado" }, { status: 403 });

  const key = url.replace("https://media.tresycuarto.com/", "");
  try { await env.MEDIA.delete(key); } catch { /* no existe, ok */ }

  const { results } = await env.DB.prepare("SELECT foto_perfil, fotos FROM locales WHERE id = ?").bind(user.local_id).all();
  const local = results[0] || {};

  if (local.foto_perfil === url) {
    await env.DB.prepare("UPDATE locales SET foto_perfil = NULL WHERE id = ?").bind(user.local_id).run();
  } else {
    const fotos = local.fotos ? JSON.parse(local.fotos).filter((f) => f !== url) : [];
    await env.DB.prepare("UPDATE locales SET fotos = ? WHERE id = ?").bind(JSON.stringify(fotos), user.local_id).run();
  }

  return Response.json({ ok: true });
}
