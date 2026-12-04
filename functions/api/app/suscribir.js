import { emailValido, listmonkTexto, superaLimite, ip, firmaSuscriptor } from "../../_seguridad.js";

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json",
};

const LISTMONK_URL  = "https://listmonk.tresycuarto.com";
const LISTMONK_LIST = 3;

async function listmonkRequest(method, path, body, env) {
  try {
    const auth = btoa(`${env.LISTMONK_API_USER}:${env.LISTMONK_API_PASS}`);
    const headers = { "Authorization": `Basic ${auth}`, "Content-Type": "application/json" };
    if (env?.CF_ACCESS_CLIENT_ID) {
      headers["CF-Access-Client-Id"] = env.CF_ACCESS_CLIENT_ID;
      headers["CF-Access-Client-Secret"] = env.CF_ACCESS_CLIENT_SECRET;
    }
    const res = await fetch(`${LISTMONK_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) return null;
    const text = await res.text();
    try { return JSON.parse(text); } catch { return null; }
  } catch { return null; }
}

async function syncListmonk(email, ciudades, env) {
  // Buscar suscriptor existente
  const search = await listmonkRequest("GET", `/api/subscribers?query=${encodeURIComponent(`email='${listmonkTexto(email)}'`)}&per_page=1`, null, env);
  // Solo si es exactamente ese correo (la búsqueda es SQL en Listmonk)
  const encontrado = search?.data?.results?.[0];
  const existing = encontrado && String(encontrado.email).toLowerCase() === email ? encontrado : null;

  if (existing) {
    // Actualizar atributos manteniendo los existentes
    const attribs = { ...(existing.attribs || {}), ciudades };
    await listmonkRequest("PUT", `/api/subscribers/${existing.id}`, {
      email, name: existing.name || email.split("@")[0],
      lists: [LISTMONK_LIST], attribs, status: "enabled",
    }, env);
  } else {
    // Crear nuevo suscriptor
    await listmonkRequest("POST", "/api/subscribers", {
      email, name: email.split("@")[0],
      lists: [LISTMONK_LIST], attribs: { ciudades }, status: "enabled",
      // Doble confirmación: la app no tiene captcha y cualquiera podía apuntar correos ajenos
      preconfirm_subscriptions: false,
    }, env);
  }
}

async function sendWelcome(email, ciudad, brevoKey) {
  const body = {
    sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
    to: [{ email }],
    subject: "¡Ya estás dentro! 🍊 tresycuarto",
    htmlContent: `<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;background:#FFF8EF;margin:0;padding:32px 16px">
<div style="max-width:520px;margin:0 auto;background:white;border-radius:16px;padding:32px;border:1px solid #F5E6D3">
  <div style="font-size:1.4rem;font-weight:900;color:#1C1917;margin-bottom:24px">tres<span style="color:#FB923C">y</span>cuarto 🍊</div>
  <h1 style="font-size:1.3rem;font-weight:800;color:#1C1917;margin:0 0 12px">¡Bienvenido al tardeo!</h1>
  <p style="color:#57534E;line-height:1.6;margin:0 0 16px">
    Ya eres parte de tresycuarto. Te avisaremos de los mejores planes${ciudad ? ` en <strong>${esc(ciudad)}</strong>` : ""} para que no te pierdas nada.
  </p>
  <a href="https://tresycuarto.com" style="display:inline-block;background:#FB923C;color:white;font-weight:700;padding:12px 24px;border-radius:12px;text-decoration:none">
    Ver locales →
  </a>
</div>
</body></html>`,
  };
  await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": brevoKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function onRequestPost({ request, env, waitUntil }) {
  let email, ciudad;
  try {
    ({ email, ciudad } = await request.json());
  } catch {
    return Response.json({ error: "Datos inválidos" }, { status: 400, headers: CORS });
  }

  if (!emailValido(email)) {
    return Response.json({ error: "Email no válido" }, { status: 400, headers: CORS });
  }
  if (ciudad != null && (typeof ciudad !== "string" || ciudad.length > 60)) {
    return Response.json({ error: "Ciudad no válida" }, { status: 400, headers: CORS });
  }
  // Sin captcha (es la app): límite por IP para que no sirva para mandar correos en masa
  if (await superaLimite(env, `app-suscribir-ip:${ip(request)}`, 5, 3600)) {
    return Response.json({ error: "Demasiados intentos. Espera un rato." }, { status: 429, headers: CORS });
  }

  email = email.toLowerCase().trim();
  const now = new Date().toISOString();

  // Buscar si ya existe el email
  const existing = await env.DB.prepare(
    "SELECT email, ciudades, ciudad FROM leads_app WHERE email=?"
  ).bind(email).first();

  let ciudadesActuales = [];
  let esNuevo = false;

  if (existing) {
    // Parsear ciudades existentes
    if (existing.ciudades) {
      try { ciudadesActuales = JSON.parse(existing.ciudades); } catch { ciudadesActuales = []; }
    } else if (existing.ciudad) {
      ciudadesActuales = [existing.ciudad];
    }
    // Añadir nueva ciudad si no está ya
    if (ciudad && !ciudadesActuales.includes(ciudad)) {
      ciudadesActuales.push(ciudad);
    }
    await env.DB.prepare(
      "UPDATE leads_app SET ciudades=?, ciudad=? WHERE email=?"
    ).bind(JSON.stringify(ciudadesActuales), ciudadesActuales[0] || null, email).run();
  } else {
    esNuevo = true;
    ciudadesActuales = ciudad ? [ciudad] : [];
    await env.DB.prepare(
      "INSERT INTO leads_app (email, ciudad, ciudades, created_at) VALUES (?, ?, ?, ?)"
    ).bind(email, ciudad || null, JSON.stringify(ciudadesActuales), now).run();
  }

  // Sincronizar con Listmonk (waitUntil para que no se mate al enviar respuesta)
  waitUntil(syncListmonk(email, ciudadesActuales, env).catch(() => {}));

  // Enviar bienvenida solo si es nuevo
  if (esNuevo) {
    waitUntil(sendWelcome(email, ciudad, env.BREVO_API_KEY).catch(() => {}));
  }

  // `firma`: la app la guarda y la presenta para consultar o quitar SUS ciudades
  // (/api/app/usuario y /api/app/desuscribir ya no aceptan solo el correo).
  return Response.json({ ok: true, ciudades: ciudadesActuales, firma: await firmaSuscriptor(env, email) }, { headers: CORS });
}

export async function onRequestOptions() {
  return new Response(null, { headers: { ...CORS, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
}
