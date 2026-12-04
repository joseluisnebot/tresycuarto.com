import { exigirAdmin, tokenBearer } from "../../_seguridad.js";

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function onRequestPost(context) {
  const { env, request } = context;

  const token = tokenBearer(request);   // cabecera, no ?token= (se quedaba en logs)
  const denegado = await exigirAdmin(env, request, token);
  if (denegado) return denegado;

  const { id, accion } = await request.json();
  if (!id || !["aceptar", "descartar"].includes(accion)) {
    return Response.json({ error: "Parámetros inválidos" }, { status: 400 });
  }

  const { results } = await env.DB.prepare("SELECT * FROM solicitudes WHERE id = ?").bind(id).all();
  if (!results.length) {
    return Response.json({ error: "Solicitud no encontrada" }, { status: 404 });
  }

  if (accion === "aceptar") {
    const s = results[0];

    if (s.tipo_solicitud === "claim" && s.local_id) {
      // Claim: marcar local existente como verificado
      await env.DB.prepare("UPDATE locales SET claimed = 1 WHERE id = ?").bind(s.local_id).run();

      // Email al propietario con enlace para crear su cuenta
      if (env.BREVO_API_KEY && s.contacto_email) {
        const registerUrl = `https://tresycuarto.com/local/registro?local_id=${encodeURIComponent(s.local_id)}&email=${encodeURIComponent(s.contacto_email)}`;
        await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "Content-Type": "application/json", "api-key": env.BREVO_API_KEY },
          body: JSON.stringify({
            sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
            to: [{ email: s.contacto_email, name: s.contacto_nombre || s.nombre }],
            subject: `✅ Solicitud aprobada: ya puedes gestionar ${esc(s.nombre)} en tresycuarto`,
            htmlContent: `
              <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1C1917;padding:2rem">
                <p style="font-size:1.5rem;font-weight:800">tres<span style="color:#FB923C">y</span>cuarto</p>
                <h2 style="color:#1C1917;margin-bottom:0.5rem">¡Tu ficha ha sido aprobada! 🎉</h2>
                <p style="color:#78716C;margin-bottom:1.5rem">Hola ${esc(s.contacto_nombre || "")},</p>
                <p style="color:#44403C;margin-bottom:1rem">Hemos verificado que eres el propietario de <strong>${esc(s.nombre)}</strong> en ${esc(s.ciudad)}. Ya puedes crear tu cuenta y gestionar tu ficha.</p>
                <p style="color:#44403C;margin-bottom:1.5rem">Con tu cuenta podrás:</p>
                <ul style="color:#44403C;margin-bottom:1.5rem;padding-left:1.2rem;line-height:1.8">
                  <li>📸 Subir fotos de tu local</li>
                  <li>🕐 Actualizar horarios y datos</li>
                  <li>📅 Publicar eventos y promociones</li>
                  <li>📊 Ver estadísticas de visitas</li>
                </ul>
                <a href="${registerUrl}" style="display:inline-block;padding:0.9rem 2rem;background:linear-gradient(135deg,#FB923C,#F59E0B);color:white;font-weight:700;text-decoration:none;border-radius:0.75rem;font-size:1rem">
                  Crear mi cuenta →
                </a>
                <p style="color:#A8A29E;font-size:0.8rem;margin-top:2rem">El equipo de tresycuarto ☀️</p>
              </div>
            `,
          }),
        });
      }
    } else {
      // Nuevo local: insertar en D1 (claimed=1 para que el dueño se registre sin captcha)
      const localId = `solicitud_${id}_${Date.now()}`;
      await env.DB.prepare(`
        INSERT OR IGNORE INTO locales (id, nombre, tipo, ciudad, direccion, telefono, web, instagram, horario, terraza, claimed, fuente)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'solicitud')
      `).bind(
        localId, s.nombre, s.tipo || null, s.ciudad, s.direccion || null,
        s.telefono || null, s.web || null, s.instagram || null,
        s.horario || null, s.terraza ? 1 : 0
      ).run();

      // Email al solicitante con el enlace para crear su cuenta y gestionar la ficha
      if (env.BREVO_API_KEY && s.contacto_email) {
        const registerUrl = `https://tresycuarto.com/local/registro?local_id=${encodeURIComponent(localId)}&email=${encodeURIComponent(s.contacto_email)}`;
        await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "Content-Type": "application/json", "api-key": env.BREVO_API_KEY },
          body: JSON.stringify({
            sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
            to: [{ email: s.contacto_email, name: s.contacto_nombre || s.nombre }],
            subject: `✅ Tu local ${esc(s.nombre)} ya está en tresycuarto`,
            htmlContent: `
              <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1C1917;padding:2rem">
                <p style="font-size:1.5rem;font-weight:800">tres<span style="color:#FB923C">y</span>cuarto</p>
                <h2 style="color:#1C1917;margin-bottom:0.5rem">¡Tu local ya está publicado! 🎉</h2>
                <p style="color:#78716C;margin-bottom:1.5rem">Hola ${esc(s.contacto_nombre || "")},</p>
                <p style="color:#44403C;margin-bottom:1.5rem">Hemos añadido <strong>${esc(s.nombre)}</strong> en ${esc(s.ciudad)}. Crea tu cuenta para gestionarlo: fotos, horarios, eventos y estadísticas.</p>
                <a href="${registerUrl}" style="display:inline-block;padding:0.9rem 2rem;background:linear-gradient(135deg,#FB923C,#F59E0B);color:white;font-weight:700;text-decoration:none;border-radius:0.75rem;font-size:1rem">
                  Crear mi cuenta →
                </a>
                <p style="color:#A8A29E;font-size:0.8rem;margin-top:2rem">El equipo de tresycuarto ☀️</p>
              </div>`,
          }),
        });
      }
    }
  }

  // NO se borra la fila: se archiva cambiando el estado. Borrarla destruía el único
  // registro del contacto del propietario (nombre, email, local) y ya se perdió uno así.
  // La cola de admin solo lista estado='pendiente', así que desaparece de la vista igual.
  await env.DB.prepare("UPDATE solicitudes SET estado = ? WHERE id = ?")
    .bind(accion === "aceptar" ? "aprobada" : "descartada", id).run();

  return Response.json({ ok: true });
}
