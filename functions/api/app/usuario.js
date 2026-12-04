import { igualSeguro, firmaSuscriptor } from "../../_seguridad.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json",
};

// GET /api/app/usuario?email=…&firma=…
// Devuelve las ciudades del suscriptor. Exige la `firma` que da /api/app/suscribir:
// antes bastaba el correo y cualquiera podía saber si alguien estaba suscrito y a qué
// ciudades (revisión de seguridad 04/12/2026). Sin firma responde como «no existe».
// Ya no consulta Listmonk: la búsqueda metía el correo en SQL sin escapar, y además
// fallaba siempre porque no enviaba las cabeceras de Cloudflare Access.
export async function onRequestGet({ request, env }) {
  const url   = new URL(request.url);
  const email = url.searchParams.get("email")?.toLowerCase().trim();
  const firma = url.searchParams.get("firma") || "";

  if (!email) {
    return Response.json({ error: "Email requerido" }, { status: 400, headers: CORS });
  }
  if (!igualSeguro(firma, await firmaSuscriptor(env, email))) {
    return Response.json({ existe: false, ciudades: [], firma_requerida: true }, { headers: CORS });
  }

  const row = await env.DB.prepare(
    "SELECT email, ciudad, ciudades FROM leads_app WHERE email=?"
  ).bind(email).first();
  if (!row) return Response.json({ existe: false, ciudades: [] }, { headers: CORS });

  let ciudades = [];
  if (row.ciudades) {
    try { ciudades = JSON.parse(row.ciudades); } catch { ciudades = []; }
  } else if (row.ciudad) {
    ciudades = [row.ciudad];
  }
  return Response.json({ existe: true, ciudades }, { headers: CORS });
}

export async function onRequestOptions() {
  return new Response(null, { headers: { ...CORS, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
}
