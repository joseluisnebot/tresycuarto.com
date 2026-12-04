import { listmonkTexto, igualSeguro, firmaSuscriptor } from "../../_seguridad.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json",
};

const LISTMONK_URL  = "https://listmonk.tresycuarto.com";

async function listmonkRequest(method, path, body, env) {
  try {
    const auth = btoa(`${env.LISTMONK_API_USER}:${env.LISTMONK_API_PASS}`);
    const headers = { "Authorization": `Basic ${auth}`, "Content-Type": "application/json" };
    if (env?.CF_ACCESS_CLIENT_ID) {
      headers["CF-Access-Client-Id"] = env.CF_ACCESS_CLIENT_ID;
      headers["CF-Access-Client-Secret"] = env.CF_ACCESS_CLIENT_SECRET;
    }
    const res = await fetch(`${LISTMONK_URL}${path}`, {
      method, headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) return null;
    const text = await res.text();
    try { return JSON.parse(text); } catch { return null; }
  } catch { return null; }
}

async function syncListmonk(email, ciudades, env) {
  const search = await listmonkRequest("GET", `/api/subscribers?query=${encodeURIComponent(`email='${listmonkTexto(email)}'`)}&per_page=1`, null, env);
  // Solo si es exactamente ese correo (la búsqueda es SQL en Listmonk)
  const encontrado = search?.data?.results?.[0];
  const existing = encontrado && String(encontrado.email).toLowerCase() === email ? encontrado : null;
  if (!existing) return;
  const attribs = { ...(existing.attribs || {}), ciudades };
  await listmonkRequest("PUT", `/api/subscribers/${existing.id}`, {
    email, name: existing.name || email.split("@")[0],
    lists: [3], attribs, status: "enabled",
  }, env);
}

export async function onRequestPost({ request, env, waitUntil }) {
  let email, ciudad, firma;
  try {
    ({ email, ciudad, firma } = await request.json());
  } catch {
    return Response.json({ error: "Datos inválidos" }, { status: 400, headers: CORS });
  }

  if (!email || !ciudad) {
    return Response.json({ error: "Email y ciudad requeridos" }, { status: 400, headers: CORS });
  }

  email = String(email).toLowerCase().trim();
  // Sin la firma que devuelve /api/app/suscribir, cualquiera podía quitarle las ciudades
  // a otro conociendo su correo. Para darse de baja sin la app: el enlace del correo.
  if (!igualSeguro(firma, await firmaSuscriptor(env, email))) {
    return Response.json({ error: "No autorizado" }, { status: 401, headers: CORS });
  }

  const existing = await env.DB.prepare(
    "SELECT email, ciudades, ciudad FROM leads_app WHERE email=?"
  ).bind(email).first();

  if (!existing) {
    return Response.json({ ok: true, ciudades: [] }, { headers: CORS });
  }

  let ciudadesActuales = [];
  if (existing.ciudades) {
    try { ciudadesActuales = JSON.parse(existing.ciudades); } catch { ciudadesActuales = []; }
  } else if (existing.ciudad) {
    ciudadesActuales = [existing.ciudad];
  }

  ciudadesActuales = ciudadesActuales.filter(c => c !== ciudad);

  await env.DB.prepare(
    "UPDATE leads_app SET ciudades=?, ciudad=? WHERE email=?"
  ).bind(JSON.stringify(ciudadesActuales), ciudadesActuales[0] || null, email).run();

  waitUntil(syncListmonk(email, ciudadesActuales, env).catch(() => {}));

  return Response.json({ ok: true, ciudades: ciudadesActuales }, { headers: CORS });
}

export async function onRequestOptions() {
  return new Response(null, { headers: { ...CORS, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
}
