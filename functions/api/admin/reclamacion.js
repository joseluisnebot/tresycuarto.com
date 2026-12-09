import { exigirAdmin, tokenBearer, escHtml } from "../../_seguridad.js";

// POST /api/admin/reclamacion   (Authorization: Bearer <ADMIN_TOKEN>)
// Body: { id, accion: "aprobar" | "rechazar" }   id = usuario_locales.id
//
// Cierra el flujo de reclamar una ficha existente (revisión de seguridad 04/12/2026):
// la cuenta queda usuario_locales.plan='pendiente' y no puede editar nada hasta que se
// apruebe aquí. Antes había que hacerlo con SQL a mano y el dueño no recibía ningún aviso.
//
// - aprobar: plan='trial' + locales.claimed=1 + correo «ficha aprobada» con botón a /local/login/.
// - rechazar: borra la vinculación (la ficha queda libre) + correo neutro. La cuenta de
//   usuario NO se borra: así el mismo correo no puede volver a reclamar en bucle.
// Solo actúa sobre vinculaciones que siguen 'pendiente': repetir la petición no reenvía
// correos ni toca nada.

async function enviarCorreo(env, { email, asunto, html }) {
  if (!env.BREVO_API_KEY || !email) return false;
  try {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
        to: [{ email }],
        subject: asunto,
        htmlContent: html,
      }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

const marco = (cuerpo) => `
  <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#1C1917;padding:2rem">
    <p style="font-size:1.5rem;font-weight:800">tres<span style="color:#FB923C">y</span>cuarto</p>
    ${cuerpo}
    <p style="color:#A8A29E;font-size:0.8rem;margin-top:2rem">El equipo de tresycuarto ☀️</p>
  </div>`;

function correoAprobada(nombre, ciudad) {
  return {
    asunto: `✅ Ficha aprobada: ya puedes gestionar ${nombre} en tresycuarto`,
    html: marco(`
    <h2 style="color:#1C1917;margin-bottom:0.5rem">¡Tu ficha ha sido aprobada! 🎉</h2>
    <p style="color:#44403C;margin-bottom:1rem">Hemos comprobado que gestionas <strong>${escHtml(nombre)}</strong> en ${escHtml(ciudad)}. Ya puedes entrar con tu cuenta.</p>
    <p style="color:#44403C;margin-bottom:1.5rem">Desde tu panel podrás:</p>
    <ul style="color:#44403C;margin-bottom:1.5rem;padding-left:1.2rem;line-height:1.8">
      <li>📸 Subir fotos de tu local</li>
      <li>🕐 Actualizar horarios y datos</li>
      <li>📅 Publicar eventos y promociones</li>
    </ul>
    <a href="https://tresycuarto.com/local/login/" style="display:inline-block;padding:0.9rem 2rem;background:linear-gradient(135deg,#FB923C,#F59E0B);color:white;font-weight:700;text-decoration:none;border-radius:0.75rem;font-size:1rem">
      Entrar a mi panel →
    </a>`),
  };
}

function correoRechazada(nombre) {
  return {
    asunto: "Tu solicitud en tresycuarto",
    html: marco(`
    <h2 style="color:#1C1917;margin-bottom:0.5rem">Sobre tu solicitud</h2>
    <p style="color:#44403C;margin-bottom:1rem">No hemos podido confirmar que puedas gestionar <strong>${escHtml(nombre)}</strong> en tresycuarto, así que de momento no hemos vinculado la ficha a tu cuenta.</p>
    <p style="color:#44403C">Si crees que es un error, escríbenos a <a href="mailto:hola@tresycuarto.com" style="color:#FB923C">hola@tresycuarto.com</a> con algún dato que nos ayude a comprobarlo (por ejemplo, el teléfono o la web del local) y lo revisamos.</p>`),
  };
}

export async function onRequestPost(context) {
  const { env, request } = context;

  const denegado = await exigirAdmin(env, request, tokenBearer(request));
  if (denegado) return denegado;

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }
  const id = Number(body.id);
  const { accion } = body;
  if (!Number.isInteger(id) || id <= 0 || !["aprobar", "rechazar"].includes(accion)) {
    return Response.json({ error: "Parámetros inválidos" }, { status: 400 });
  }

  const fila = await env.DB.prepare(
    `SELECT ul.id, ul.local_id, u.email, l.nombre, l.ciudad
       FROM usuario_locales ul
       JOIN usuarios u ON u.id = ul.usuario_id
       LEFT JOIN locales l ON l.id = ul.local_id
      WHERE ul.id = ? AND ul.plan = 'pendiente'`
  ).bind(id).first();
  if (!fila) {
    return Response.json({ error: "No es una reclamación pendiente (¿ya resuelta?)" }, { status: 404 });
  }
  const nombre = fila.nombre || "tu local";
  const ciudad = fila.ciudad || "";

  if (accion === "aprobar") {
    // El WHERE plan='pendiente' evita que dos clics seguidos aprueben (y manden el correo) dos veces
    const r = await env.DB.prepare("UPDATE usuario_locales SET plan = 'trial' WHERE id = ? AND plan = 'pendiente'").bind(id).run();
    if (!r.meta?.changes) return Response.json({ error: "Ya resuelta" }, { status: 409 });
    await env.DB.prepare("UPDATE locales SET claimed = 1 WHERE id = ?").bind(fila.local_id).run();
    const c = correoAprobada(nombre, ciudad);
    const enviado = await enviarCorreo(env, { email: fila.email, ...c });
    return Response.json({ ok: true, estado: "aprobada", correo_enviado: enviado });
  }

  const r = await env.DB.prepare("DELETE FROM usuario_locales WHERE id = ? AND plan = 'pendiente'").bind(id).run();
  if (!r.meta?.changes) return Response.json({ error: "Ya resuelta" }, { status: 409 });
  const c = correoRechazada(nombre);
  const enviado = await enviarCorreo(env, { email: fila.email, ...c });
  return Response.json({ ok: true, estado: "rechazada", correo_enviado: enviado });
}
