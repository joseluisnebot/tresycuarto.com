import { firmaAccion, igualSeguro, escHtml } from "../../_seguridad.js";

// Enlace «Rechazar» del correo de eventos en revisión (scripts/scraper_eventos.py).
// - El enlace lleva una firma de ESE evento (firmaAccion), no el ADMIN_TOKEN: antes el
//   token de administración viajaba en cada correo.
// - GET solo enseña un botón; el cambio se hace con POST. Los antivirus y escáneres de
//   enlaces del correo abren los GET y rechazaban eventos sin que nadie pulsara nada.

function pagina(titulo, cuerpo, status = 200) {
  return new Response(`<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<style>body{font-family:sans-serif;background:#F5F0E8;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}
.box{background:#fff;border-radius:16px;padding:40px;text-align:center;max-width:400px;}
.ok{font-size:48px;margin-bottom:16px;}
h2{color:#1C1917;margin:0 0 8px;}p{color:#78716C;font-size:14px;}
button{background:#EF4444;color:#fff;border:0;border-radius:8px;padding:10px 20px;font-weight:700;font-size:15px;cursor:pointer;margin-top:12px}</style>
</head><body><div class="box">${cuerpo}</div></body></html>`, {
    status,
    headers: { "Content-Type": "text/html;charset=UTF-8", "Cache-Control": "no-store" },
  });
}

async function valido(env, id, firma) {
  return !!id && !!env.ADMIN_TOKEN && igualSeguro(firma, await firmaAccion(env, "rechazar", id));
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  const firma = url.searchParams.get("firma") || "";
  if (!(await valido(env, id, firma))) return pagina("No autorizado", "<h2>Enlace no válido</h2>", 403);

  const ev = await env.DB.prepare("SELECT nombre, ciudad, fecha FROM eventos_geo WHERE id = ?").bind(id).first();
  return pagina("Rechazar evento", `
  <div class="ok">🚫</div>
  <h2>¿Rechazar este evento?</h2>
  <p><strong>${escHtml(ev?.nombre || id)}</strong>${ev ? ` · ${escHtml(ev.ciudad)} · ${escHtml(ev.fecha)}` : ""}</p>
  <form method="POST">
    <input type="hidden" name="id" value="${escHtml(id)}">
    <input type="hidden" name="firma" value="${escHtml(firma)}">
    <button type="submit">Sí, rechazarlo</button>
  </form>`);
}

export async function onRequestPost({ request, env }) {
  const form = await request.formData().catch(() => null);
  const id = String(form?.get("id") || "");
  const firma = String(form?.get("firma") || "");
  if (!(await valido(env, id, firma))) return pagina("No autorizado", "<h2>Enlace no válido</h2>", 403);

  await env.DB.prepare("UPDATE eventos_geo SET estado='rechazado' WHERE id=?").bind(id).run();
  return pagina("Evento rechazado", `
  <div class="ok">✅</div>
  <h2>Evento rechazado</h2>
  <p>El evento <strong>${escHtml(id)}</strong> ha sido marcado como rechazado y no se enviará a los suscriptores.</p>`);
}
