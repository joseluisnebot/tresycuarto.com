import { exigirAdmin, tokenBearer, escHtml } from "../../_seguridad.js";
import { enviarCorreo, marco, boton } from "../../_correo.js";

// POST /api/admin/local-nuevo   (Authorization: Bearer <ADMIN_TOKEN>)
// Body: { id, accion: "aprobar" | "rechazar" }   id = locales.id (b2b_…)
//
// Locales NUEVOS dados de alta por un propietario (auth.js register_new / add_local) quedan
// fuente='b2b_pendiente' y no se publican en ninguna parte (revisión del spam de escorts,
// 27/11/2026). Aquí se aprueban o se rechazan, y el dueño recibe un correo en los dos casos.
//
// - aprobar: fuente='b2b' (ya sale en ficha, bio, sitemap y listados) + correo «tu local ya
//   está publicado».
// - rechazar: fuente='spam' (el valor que ocultan todas las consultas públicas; se conserva
//   la fila como prueba) + se quita su vinculación de dueño + correo neutro. La cuenta de
//   usuario se conserva, para que ese correo no pueda volver a darse de alta en bucle.
// Solo actúa sobre los que siguen 'b2b_pendiente': repetir la petición no reenvía correos.

function correoAprobado(nombre, ciudad, slug) {
  return {
    asunto: `✅ Tu local ${nombre} ya está publicado en tresycuarto`,
    html: marco(`
    <h2 style="color:#1C1917;margin-bottom:0.5rem">¡Tu local ya está publicado! 🎉</h2>
    <p style="color:#44403C;margin-bottom:1rem">Hemos revisado <strong>${escHtml(nombre)}</strong> (${escHtml(ciudad)}) y ya aparece en tresycuarto.${slug ? ` Tu página: <a href="https://tresycuarto.com/${encodeURIComponent(slug)}" style="color:#FB923C">tresycuarto.com/${escHtml(slug)}</a>.` : ""}</p>
    <p style="color:#44403C;margin-bottom:1.5rem">Entra con tu cuenta para completarlo: fotos, horario, carta y eventos.</p>
    ${boton("https://tresycuarto.com/local/login/", "Entrar a mi panel →")}`),
  };
}

function correoRechazado(nombre) {
  return {
    asunto: "Tu solicitud en tresycuarto",
    html: marco(`
    <h2 style="color:#1C1917;margin-bottom:0.5rem">Sobre tu solicitud</h2>
    <p style="color:#44403C;margin-bottom:1rem">De momento no hemos podido publicar <strong>${escHtml(nombre)}</strong> en tresycuarto.</p>
    <p style="color:#44403C">Si crees que es un error, escríbenos a <a href="mailto:hola@tresycuarto.com" style="color:#FB923C">hola@tresycuarto.com</a> con algún dato que nos ayude a comprobarlo (por ejemplo, el teléfono o la web del local) y lo revisamos.</p>`),
  };
}

export async function onRequestPost(context) {
  const { env, request } = context;

  const denegado = await exigirAdmin(env, request, tokenBearer(request));
  if (denegado) return denegado;

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }
  const id = String(body.id ?? "");
  const { accion } = body;
  if (!/^b2b_[0-9a-f]{8,32}$/.test(id) || !["aprobar", "rechazar"].includes(accion)) {
    return Response.json({ error: "Parámetros inválidos" }, { status: 400 });
  }

  const fila = await env.DB.prepare(
    `SELECT l.id, l.nombre, l.ciudad, ul.id AS ul_id, ul.slug, u.email
       FROM locales l
       LEFT JOIN usuario_locales ul ON ul.local_id = l.id
       LEFT JOIN usuarios u ON u.id = ul.usuario_id
      WHERE l.id = ? AND l.fuente = 'b2b_pendiente'`
  ).bind(id).first();
  if (!fila) {
    return Response.json({ error: "No es un local pendiente (¿ya resuelto?)" }, { status: 404 });
  }
  const nombre = fila.nombre || "tu local";
  const ciudad = fila.ciudad || "";

  if (accion === "aprobar") {
    // El WHERE fuente='b2b_pendiente' evita que dos clics seguidos aprueben (y manden el correo) dos veces
    const r = await env.DB.prepare("UPDATE locales SET fuente = 'b2b' WHERE id = ? AND fuente = 'b2b_pendiente'").bind(id).run();
    if (!r.meta?.changes) return Response.json({ error: "Ya resuelto" }, { status: 409 });
    const enviado = await enviarCorreo(env, { email: fila.email, ...correoAprobado(nombre, ciudad, fila.slug) });
    return Response.json({ ok: true, estado: "aprobado", correo_enviado: enviado });
  }

  const r = await env.DB.prepare("UPDATE locales SET fuente = 'spam' WHERE id = ? AND fuente = 'b2b_pendiente'").bind(id).run();
  if (!r.meta?.changes) return Response.json({ error: "Ya resuelto" }, { status: 409 });
  if (fila.ul_id) await env.DB.prepare("DELETE FROM usuario_locales WHERE id = ?").bind(fila.ul_id).run();
  const enviado = await enviarCorreo(env, { email: fila.email, ...correoRechazado(nombre) });
  return Response.json({ ok: true, estado: "rechazado", correo_enviado: enviado });
}
