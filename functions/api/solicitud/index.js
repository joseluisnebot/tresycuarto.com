import { exigirTurnstile, superaLimite, demasiados, ip, emailValido, pareceAdulto } from "../../_seguridad.js";

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Email al propietario con el enlace para crear su cuenta y gestionar la ficha
function emailRegistro(brevoHeaders, contacto_email, contacto_nombre, nombre, ciudad, localId) {
  const registerUrl = `https://tresycuarto.com/local/registro?local_id=${encodeURIComponent(localId)}&email=${encodeURIComponent(contacto_email)}`;
  return fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: brevoHeaders,
    body: JSON.stringify({
      sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
      to: [{ email: contacto_email, name: contacto_nombre || nombre }],
      subject: `✅ Ya puedes gestionar ${esc(nombre)} en tresycuarto`,
      htmlContent: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1C1917;padding:2rem">
          <p style="font-size:1.5rem;font-weight:800">tres<span style="color:#FB923C">y</span>cuarto</p>
          <h2 style="color:#1C1917;margin-bottom:0.5rem">¡Tu ficha está lista! 🎉</h2>
          <p style="color:#78716C;margin-bottom:1.5rem">Hola ${esc(contacto_nombre || "")},</p>
          <p style="color:#44403C;margin-bottom:1rem">Ya puedes crear tu cuenta y gestionar <strong>${esc(nombre)}</strong> en ${esc(ciudad)}.</p>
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
        </div>`,
    }),
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try { body = await request.json(); } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }

  const { nombre, ciudad, direccion, telefono, web, instagram, tiktok, horario, tipo,
          terraza, descripcion, contacto_email, contacto_nombre,
          local_id, tipo_solicitud } = body;

  if (!nombre || !ciudad || !contacto_email) {
    return Response.json({ error: "Faltan campos obligatorios" }, { status: 400 });
  }
  // Este formulario manda correos a la dirección que se escriba: sin captcha ni límite
  // servía para enviar spam desde hola@tresycuarto.com (revisión 04/12/2026).
  if (!emailValido(contacto_email)) return Response.json({ error: "Email no válido" }, { status: 400 });
  if (String(nombre).length > 120 || String(ciudad).length > 60) return Response.json({ error: "Nombre o ciudad demasiado largos" }, { status: 400 });
  if (await superaLimite(env, `solicitud-ip:${ip(request)}`, 5, 3600)) return demasiados();
  const fallo = await exigirTurnstile(env, request, body.cf_token);
  if (fallo) return fallo;
  if (pareceAdulto(nombre, descripcion, web, instagram, tiktok, direccion)) {
    return Response.json({ error: "No podemos dar de alta este local en tresycuarto." }, { status: 400 });
  }

  const esClaim = tipo_solicitud === "claim";
  const brevoHeaders = env.BREVO_API_KEY
    ? { "Content-Type": "application/json", "api-key": env.BREVO_API_KEY }
    : null;

  // ── CLAIM de ficha existente → AUTO-OTORGADO ──────────────────────────────
  // El dueño recibe al instante el enlace para crear su cuenta. La cuenta queda
  // sin verificar hasta que confirme su email (safeguard anti-bots). Se avisa al
  // admin de cada claim por si hubiera que intervenir.
  if (esClaim && local_id) {
    const { results: loc } = await env.DB.prepare(
      "SELECT id, nombre, ciudad FROM locales WHERE id = ?"
    ).bind(local_id).all();
    if (!loc.length) return Response.json({ error: "Local no encontrado" }, { status: 404 });

    const { results: yaTiene } = await env.DB.prepare(
      "SELECT id FROM usuario_locales WHERE local_id = ?"
    ).bind(local_id).all();
    if (yaTiene.length) {
      return Response.json({ error: "Este local ya tiene un propietario registrado" }, { status: 409 });
    }

    // Un claim otorgado y sin completar reserva la ficha 7 días. Pasado ese plazo
    // vuelve a estar disponible, para no bloquearla si el dueño nunca se registra.
    // Si vuelve la MISMA persona, no se bloquea: se le reenvía el enlace.
    const { results: claimPrevio } = await env.DB.prepare(`
      SELECT contacto_email FROM solicitudes
      WHERE local_id = ? AND tipo_solicitud = 'claim'
        AND creado_en > datetime('now', '-7 days')
      ORDER BY id DESC LIMIT 1
    `).bind(local_id).all();
    const mismoSolicitante = claimPrevio.length &&
      String(claimPrevio[0].contacto_email || "").toLowerCase() === String(contacto_email).toLowerCase();
    if (claimPrevio.length && !mismoSolicitante) {
      return Response.json({
        error: "Otra persona ha reclamado este local hace poco. Si eres el propietario, escríbenos a hola@tresycuarto.com",
      }, { status: 409 });
    }

    // Ya NO se marca claimed ni se concede nada aquí: el enlace lleva al registro, donde
    // la vinculación queda pendiente hasta que JL la apruebe.

    // Dejar constancia del claim: sin esto el email del dueño no queda en ninguna
    // parte y no hay forma de saber quién reclamó qué ni de hacer seguimiento.
    if (!mismoSolicitante) {
      await env.DB.prepare(`
        INSERT INTO solicitudes
          (nombre, ciudad, contacto_email, contacto_nombre, local_id, tipo_solicitud, estado)
        VALUES (?, ?, ?, ?, ?, 'claim', 'enlace-enviado')
      `).bind(nombre, ciudad, contacto_email, contacto_nombre || null, local_id).run();
    }

    if (brevoHeaders) {
      // Enlace de registro al propietario (acceso inmediato)
      await emailRegistro(brevoHeaders, contacto_email, contacto_nombre, nombre, ciudad, local_id);
      // Aviso informativo al admin
      await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST", headers: brevoHeaders,
        body: JSON.stringify({
          sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
          to: [{ email: "joseluisnebot@mifsut.com", name: "Jose Luis" }],
          subject: `🔑 Claim solicitado (pendiente de su registro): ${esc(nombre)} (${esc(ciudad)})`,
          htmlContent: `
            <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1C1917">
              <h2>🔑 Claim solicitado</h2>
              <p>Se le ha enviado el enlace de registro. Si se registra, te llegará otro aviso: la ficha no podrá editarse hasta que lo apruebes.</p>
              <ul>
                <li><strong>Local ID:</strong> ${esc(local_id)}</li>
                <li><strong>Local:</strong> ${esc(nombre)}</li>
                <li><strong>Ciudad:</strong> ${esc(ciudad)}</li>
                <li><strong>Contacto:</strong> ${esc(contacto_nombre || "—")} — ${esc(contacto_email)}</li>
              </ul>
              <p><a href="https://tresycuarto.com/locales/-/${encodeURIComponent(local_id)}">Ver ficha →</a></p>
            </div>`,
        }),
      });
    }

    return Response.json({ ok: true, auto: true });
  }

  // ── LOCAL NUEVO → cola para revisión del admin ────────────────────────────
  await env.DB.prepare(`
    INSERT INTO solicitudes
      (nombre, ciudad, direccion, telefono, web, instagram, tiktok, horario, tipo, terraza, descripcion, contacto_email, contacto_nombre, local_id, tipo_solicitud)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    nombre, ciudad, direccion || null, telefono || null, web || null,
    instagram || null, tiktok || null, horario || null, tipo || "bar",
    terraza ? 1 : 0, descripcion || null, contacto_email, contacto_nombre || null,
    local_id || null, tipo_solicitud || "nuevo"
  ).run();

  if (brevoHeaders) {
    // Confirmación al solicitante
    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", headers: brevoHeaders,
      body: JSON.stringify({
        sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
        to: [{ email: contacto_email, name: contacto_nombre || nombre }],
        subject: "Hemos recibido tu solicitud — tresycuarto",
        htmlContent: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1C1917">
            <h2 style="color:#FB923C">☀️ tresycuarto</h2>
            <p>Hola ${esc(contacto_nombre || "")},</p>
            <p>Hemos recibido la solicitud para <strong>${esc(nombre)}</strong> en ${esc(ciudad)}. La revisaremos en breve y te contactaremos en este email.</p>
            <p style="color:#78716C;font-size:0.9rem">El equipo de tresycuarto ☀️</p>
          </div>`,
      }),
    });

    // Notificación interna a Jose Luis
    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", headers: brevoHeaders,
      body: JSON.stringify({
        sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
        to: [{ email: "joseluisnebot@mifsut.com", name: "Jose Luis" }],
        subject: `Nuevo local: ${esc(nombre)} (${esc(ciudad)})`,
        htmlContent: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1C1917">
            <h2>Nuevo local solicitado</h2>
            <ul>
              <li><strong>Local:</strong> ${esc(nombre)}</li>
              <li><strong>Ciudad:</strong> ${esc(ciudad)}</li>
              <li><strong>Tipo:</strong> ${esc(tipo)}</li>
              <li><strong>Dirección:</strong> ${esc(direccion || "—")}</li>
              <li><strong>Instagram:</strong> ${esc(instagram || "—")}</li>
              <li><strong>TikTok:</strong> ${esc(tiktok || "—")}</li>
              <li><strong>Web:</strong> ${esc(web || "—")}</li>
              <li><strong>Terraza:</strong> ${terraza ? "Sí" : "No"}</li>
              <li><strong>Contacto:</strong> ${esc(contacto_nombre || "—")} — ${esc(contacto_email)}</li>
            </ul>
            ${descripcion ? `<p><strong>Descripción:</strong> ${esc(descripcion)}</p>` : ""}
          </div>`,
      }),
    });
  }

  return Response.json({ ok: true });
}
