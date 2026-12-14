import { pareceAdulto, exigirTurnstile, superaLimite, demasiados, ip, PENDIENTE, igualSeguro, emailValido } from "../../_seguridad.js";

// Mismo texto para cualquier problema con el correo al registrarse: «este email ya tiene
// cuenta» servía para averiguar quién es propietario en tresycuarto.
const YA_EXISTE = "No hemos podido crear la cuenta con ese email. Si ya tienes una, entra o recupera tu contraseña.";

// Hash password con PBKDF2 (Web Crypto — disponible en CF Workers)
async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations: 100000, hash: "SHA-256" },
    key, 256
  );
  return Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(n = 16) {
  const arr = new Uint8Array(n);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, "0")).join("");
}

function generateSlug(nombre, ciudad) {
  const norm = s => s.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .trim().replace(/\s+/g, "-");
  return `${norm(nombre)}-${norm(ciudad)}`.slice(0, 60);
}

function sessionExpires() {
  return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
}

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function sendVerificationEmail(env, email, verifyToken, nombre) {
  const verifyUrl = `https://tresycuarto.com/local/verificar?token=${verifyToken}`;
  try {
    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
        to: [{ email }],
        subject: "Confirma tu cuenta en tresycuarto",
        htmlContent: `
          <div style="font-family:system-ui,sans-serif;max-width:500px;margin:0 auto;padding:2rem;background:#FFF8EF">
            <p style="font-size:1.5rem;font-weight:800;color:#1C1917">tres<span style="color:#FB923C">y</span>cuarto</p>
            <h2 style="color:#1C1917">Confirma tu email</h2>
            <p style="color:#78716C">Hola, ya tienes tu cuenta de propietario para <strong>${esc(nombre)}</strong>.</p>
            <p style="color:#78716C">Haz clic para confirmar tu email:</p>
            <a href="${verifyUrl}" style="display:inline-block;margin:1rem 0;padding:0.9rem 2rem;background:linear-gradient(135deg,#FB923C,#F59E0B);color:white;font-weight:700;text-decoration:none;border-radius:0.75rem">
              Confirmar email →
            </a>
            <p style="color:#A8A29E;font-size:0.8rem">Si no has creado esta cuenta, ignora este email.</p>
          </div>`,
      }),
    });
  } catch { /* silencioso */ }
}

// Aviso al admin cuando un propietario COMPLETA el alta. Sin esto no había forma de
// enterarse: solo se avisaba del claim, no del registro, que es el paso que importa.
// Contenido para adultos: el 25/11/2026 se coló así un servicio de escorts. Se rechaza
// el alta; aunque pase, el local queda pendiente de aprobación (fuente='b2b_pendiente').
// `reclamacion`: el propietario pide gestionar una ficha que YA existe. Desde el 04/12/2026
// no se concede sola (cualquiera podía quedarse con la de cualquier bar): queda
// usuario_locales.plan='pendiente' y no puede editar nada hasta que JL la apruebe.
async function notificarAltaAdmin(env, { email, nombre, ciudad, localId, slug, reclamacion = false }) {
  if (!env.BREVO_API_KEY) return;
  try {
    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: "tresycuarto", email: "hola@tresycuarto.com" },
        // mifsut.com entra en la bandeja (la de gmail la archiva un filtro)
        to: [{ email: "joseluisnebot@mifsut.com", name: "Jose Luis" }],
        subject: reclamacion
          ? `🔑 Reclamación de ficha pendiente de aprobar: ${esc(nombre)} (${esc(ciudad)})`
          : `⏳ Local nuevo pendiente de aprobar: ${esc(nombre)} (${esc(ciudad)})`,
        htmlContent: `
          <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#1C1917">
            <h2>${reclamacion ? "🔑 Alguien quiere gestionar una ficha existente" : "⏳ Local nuevo de un propietario, pendiente de aprobar"}</h2>
            <p>${reclamacion
              ? "No puede editar nada (ni nombre, ni web, ni fotos, ni eventos) hasta que lo apruebes. Comprueba que es el dueño (p. ej. llamando al teléfono de la ficha) y apruébalo o recházalo en el panel."
              : "No se publica (ni ficha, ni página, ni sitemap) hasta que lo apruebes."}</p>
            <ul>
              <li><strong>Local:</strong> ${esc(nombre)} (${esc(ciudad)})</li>
              <li><strong>Email:</strong> ${esc(email)}</li>
              <li><strong>Local ID:</strong> ${esc(localId)}</li>
            </ul>
            <p>Slug reservado: ${esc(slug)}</p>
            <p><a href="https://tresycuarto.com/dashboard/" style="display:inline-block;padding:0.7rem 1.4rem;background:#FB923C;color:#fff;font-weight:700;text-decoration:none;border-radius:0.6rem">Revisar en el panel →</a></p>
            <p style="color:#78716C;font-size:0.85rem">En el panel, «${reclamacion ? "Reclamaciones de fichas" : "Locales nuevos pendientes"}»: Aprobar o Rechazar (al dueño le llega un correo).</p>
            <p style="color:#A8A29E;font-size:0.8rem">La cuenta queda sin verificar hasta que confirme su email.</p>
          </div>`,
      }),
    });
  } catch { /* silencioso: nunca debe romper el registro */ }
}

// getAuthUser: busca sesión en usuarios + usuario_locales
// local_id se toma de la cabecera X-Local-Id (si hay varios locales)
async function getAuthUser(env, request) {
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return null;
  const now = new Date().toISOString();

  const { results: users } = await env.DB.prepare(
    "SELECT * FROM usuarios WHERE session_token = ? AND session_expires > ?"
  ).bind(token, now).all();
  if (!users.length) return null;
  const user = users[0];

  const localId = request.headers.get("X-Local-Id");
  let ulStmt;
  if (localId) {
    ulStmt = env.DB.prepare("SELECT * FROM usuario_locales WHERE usuario_id = ? AND local_id = ?").bind(user.id, localId);
  } else {
    ulStmt = env.DB.prepare("SELECT * FROM usuario_locales WHERE usuario_id = ? LIMIT 1").bind(user.id);
  }
  const { results: uls } = await ulStmt.all();
  if (!uls.length) return null;
  const ul = uls[0];

  return {
    id: user.id,
    ul_id: ul.id,
    email: user.email,
    password_hash: user.password_hash,
    salt: user.salt,
    verified: user.verified,
    verify_token: user.verify_token,
    local_id: ul.local_id,
    slug: ul.slug,
    plan: ul.plan || "trial",
    trial_inicio: ul.trial_inicio,
    plan_expires: ul.plan_expires,
    stripe_customer_id: ul.stripe_customer_id,
    stripe_subscription_id: ul.stripe_subscription_id,
  };
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const user = await getAuthUser(env, request);
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { results: locales } = await env.DB.prepare(
    "SELECT id, nombre, tipo, ciudad, direccion, telefono, web, instagram, horario, terraza, descripcion, foto_perfil, slug FROM locales WHERE id = ?"
  ).bind(user.local_id).all();
  const local = locales[0] || null;

  // Lista de todos los locales del usuario (para selector)
  const { results: userLocales } = await env.DB.prepare(
    "SELECT ul.local_id, ul.slug, l.nombre, l.ciudad FROM usuario_locales ul LEFT JOIN locales l ON l.id = ul.local_id WHERE ul.usuario_id = ? ORDER BY ul.created_at ASC"
  ).bind(user.id).all();

  return Response.json({
    id: user.id,
    local_id: user.local_id,
    email: user.email,
    plan: user.plan,
    trial_inicio: user.trial_inicio,
    plan_expires: user.plan_expires || null,
    slug: user.slug,
    verified: user.verified === 1,
    pendiente: user.plan === PENDIENTE,
    local,
    locales: userLocales,
  });
}

export async function onRequestPost(context) {
  const { env, request } = context;

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }

  const { action, password, local_id, cf_token } = body;
  // Correo siempre en minúsculas: antes el registro lo guardaba tal cual y la recuperación
  // de contraseña lo buscaba en minúsculas, así que con mayúsculas no se podía recuperar.
  const email = typeof body.email === "string" ? body.email.toLowerCase().trim() : body.email;

  // Límite de intentos por IP (y por correo en el login). Sin esto se podían probar
  // contraseñas sin fin y automatizar altas y reclamaciones.
  const ipCliente = ip(request);
  if (action === "login") {
    if (await superaLimite(env, `login-ip:${ipCliente}`, 30, 900)) return demasiados();
    if (email && await superaLimite(env, `login-email:${String(email).toLowerCase().trim()}`, 8, 900)) return demasiados();
  } else if (["register", "register_new", "add_local"].includes(action)) {
    if (await superaLimite(env, `alta-ip:${ipCliente}`, 6, 3600)) return demasiados();
  }

  // Turnstile en todo lo que crea cuentas o vincula locales (alta nueva, reclamar una
  // ficha existente y añadir local). Antes reclamar no lo pedía y se podía automatizar
  // la toma de miles de fichas. El login no lo lleva: lo frena el límite de intentos.
  if (["register", "register_new", "add_local"].includes(action)) {
    const fallo = await exigirTurnstile(env, request, cf_token);
    if (fallo) return fallo;
  }

  // add_local no necesita email/password — el usuario ya está autenticado
  if (action !== "add_local") {
    if (!action || !email || !password) {
      return Response.json({ error: "Faltan campos" }, { status: 400 });
    }
    if (typeof password !== "string" || password.length < 8) {
      return Response.json({ error: "La contraseña debe tener al menos 8 caracteres" }, { status: 400 });
    }
    if (password.length > 200) return Response.json({ error: "Contraseña demasiado larga" }, { status: 400 });
    if (action !== "login" && !emailValido(email)) return Response.json({ error: "Email no válido" }, { status: 400 });
  }

  // --- REGISTER ---
  if (action === "register") {
    if (!local_id) return Response.json({ error: "Falta local_id" }, { status: 400 });

    // Verificar que el local existe
    const { results: locales } = await env.DB.prepare("SELECT id, nombre, ciudad FROM locales WHERE id = ?").bind(local_id).all();
    if (!locales.length) return Response.json({ error: "Local no encontrado" }, { status: 404 });
    const local = locales[0];

    // Verificar que el local no esté ya reclamado
    const { results: existing } = await env.DB.prepare("SELECT id FROM usuario_locales WHERE local_id = ?").bind(local_id).all();
    if (existing.length) return Response.json({ error: "Este local ya tiene una cuenta registrada" }, { status: 409 });

    // Verificar email único
    const { results: emailExists } = await env.DB.prepare("SELECT id FROM usuarios WHERE email = ?").bind(email).all();
    if (emailExists.length) return Response.json({ error: YA_EXISTE }, { status: 409 });

    const salt = randomHex(16);
    const passwordHash = await hashPassword(password, salt);
    const sessionToken = randomHex(32);
    const expires = sessionExpires();

    // Generar slug único
    let slug = generateSlug(local.nombre, local.ciudad);
    const { results: slugExists } = await env.DB.prepare("SELECT id FROM usuario_locales WHERE slug = ?").bind(slug).all();
    if (slugExists.length) slug = `${slug}-${randomHex(3)}`;

    const verifyToken = randomHex(24);

    // Crear usuario
    const { meta: userMeta } = await env.DB.prepare(
      "INSERT INTO usuarios (email, password_hash, salt, session_token, session_expires, verify_token, verified) VALUES (?, ?, ?, ?, ?, ?, 0)"
    ).bind(email, passwordHash, salt, sessionToken, expires, verifyToken).run();
    const userId = userMeta.last_row_id;

    // Crear relación usuario-local, PENDIENTE de que JL la apruebe (ver notificarAltaAdmin)
    await env.DB.prepare(
      "INSERT INTO usuario_locales (usuario_id, local_id, slug, trial_inicio, plan) VALUES (?, ?, ?, datetime('now'), ?)"
    ).bind(userId, local_id, slug, PENDIENTE).run();

    // `claimed = 1` se pone al APROBAR, no aquí: si no, la ficha dejaba de ofrecer
    // «¿eres el dueño?» en cuanto alguien la reclamaba, fuera o no el dueño.
    // NO se toca `locales.slug`: ese slug es la URL pública de la ficha
    // (/locales/<ciudad>/<slug>), ya indexada en Google y referenciada en la lista
    // blanca de _ranking_whitelist.js. Reescribirlo aquí convertía la ficha en un 404
    // en el momento en que el dueño se registraba. El slug de la cuenta (nombre-ciudad,
    // usado por la página link-in-bio /<slug>) vive en usuario_locales.slug.

    await sendVerificationEmail(env, email, verifyToken, local.nombre);
    await notificarAltaAdmin(env, { email, nombre: local.nombre, ciudad: local.ciudad, localId: local_id, slug, reclamacion: true });

    return Response.json({ ok: true, token: sessionToken, slug, local_id, email, pendiente: true });
  }

  // --- REGISTER NEW (local no existe en DB) ---
  if (action === "register_new") {
    const { nombre, tipo, ciudad, direccion, telefono, web, instagram } = body;
    if (!nombre || !ciudad) return Response.json({ error: "Nombre y ciudad son obligatorios" }, { status: 400 });
    if (String(nombre).length > 120 || String(ciudad).length > 60) return Response.json({ error: "Nombre o ciudad demasiado largos" }, { status: 400 });
    if (pareceAdulto(nombre, direccion, web, instagram)) {
      return Response.json({ error: "No podemos dar de alta este local en tresycuarto." }, { status: 400 });
    }

    // Verificar email único
    const { results: emailExists } = await env.DB.prepare("SELECT id FROM usuarios WHERE email = ?").bind(email).all();
    if (emailExists.length) return Response.json({ error: YA_EXISTE }, { status: 409 });

    const newLocalId = `b2b_${randomHex(8)}`;
    const salt = randomHex(16);
    const passwordHash = await hashPassword(password, salt);
    const sessionToken = randomHex(32);
    const expires = sessionExpires();

    // Generar slug único
    let slug = generateSlug(nombre, ciudad);
    const { results: slugExists } = await env.DB.prepare("SELECT id FROM usuario_locales WHERE slug = ?").bind(slug).all();
    if (slugExists.length) slug = `${slug}-${randomHex(3)}`;

    // Insertar el local nuevo en la tabla locales
    await env.DB.prepare(
      "INSERT INTO locales (id, nombre, tipo, ciudad, direccion, telefono, web, instagram, fuente, claimed, slug, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'b2b_pendiente', 1, ?, datetime('now'))"
    ).bind(newLocalId, nombre, tipo || "bar", ciudad, direccion || null, telefono || null, web || null, instagram || null, slug).run();

    // Crear usuario
    const verifyToken = randomHex(24);
    const { meta: userMeta } = await env.DB.prepare(
      "INSERT INTO usuarios (email, password_hash, salt, session_token, session_expires, verify_token, verified) VALUES (?, ?, ?, ?, ?, ?, 0)"
    ).bind(email, passwordHash, salt, sessionToken, expires, verifyToken).run();
    const userId = userMeta.last_row_id;

    // Crear relación usuario-local
    await env.DB.prepare(
      "INSERT INTO usuario_locales (usuario_id, local_id, slug, trial_inicio) VALUES (?, ?, ?, datetime('now'))"
    ).bind(userId, newLocalId, slug).run();

    await sendVerificationEmail(env, email, verifyToken, nombre);
    await notificarAltaAdmin(env, { email, nombre, ciudad, localId: newLocalId, slug });

    return Response.json({ ok: true, token: sessionToken, slug, local_id: newLocalId, email });
  }

  // --- LOGIN ---
  if (action === "login") {
    const { results } = await env.DB.prepare("SELECT * FROM usuarios WHERE email = ?").bind(email).all();
    // Se calcula el hash aunque el correo no exista: si no, la respuesta tardaba mucho
    // menos y delataba qué correos tienen cuenta.
    const user = results[0];
    const hash = await hashPassword(String(password), user ? user.salt : "sin-cuenta-00000000");
    if (!user || !igualSeguro(hash, user.password_hash)) return Response.json({ error: "Email o contraseña incorrectos" }, { status: 401 });

    const sessionToken = randomHex(32);
    const expires = sessionExpires();
    await env.DB.prepare("UPDATE usuarios SET session_token = ?, session_expires = ? WHERE id = ?")
      .bind(sessionToken, expires, user.id).run();

    // Obtener lista de locales del usuario
    const { results: userLocales } = await env.DB.prepare(
      "SELECT ul.local_id, ul.slug, l.nombre, l.ciudad FROM usuario_locales ul LEFT JOIN locales l ON l.id = ul.local_id WHERE ul.usuario_id = ? ORDER BY ul.created_at ASC"
    ).bind(user.id).all();

    const firstLocal = userLocales[0] || null;
    return Response.json({
      ok: true,
      token: sessionToken,
      email: user.email,
      locales: userLocales,
      // Compatibilidad: si hay exactamente 1 local, devolver local_id y slug directamente
      local_id: firstLocal?.local_id || null,
      slug: firstLocal?.slug || null,
    });
  }

  // --- ADD LOCAL (usuario ya autenticado añade otro local a su cuenta) ---
  if (action === "add_local") {
    // Verificar sesión activa
    const authHeader = request.headers.get("Authorization") || "";
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
    if (!bearerToken) return Response.json({ error: "No autorizado" }, { status: 401 });
    const now = new Date().toISOString();
    const { results: users } = await env.DB.prepare(
      "SELECT id FROM usuarios WHERE session_token = ? AND session_expires > ?"
    ).bind(bearerToken, now).all();
    if (!users.length) return Response.json({ error: "No autorizado" }, { status: 401 });
    const userId = users[0].id;

    if (local_id) {
      // Local ya existe en DB
      const { results: locales } = await env.DB.prepare("SELECT id, nombre, ciudad FROM locales WHERE id = ?").bind(local_id).all();
      if (!locales.length) return Response.json({ error: "Local no encontrado" }, { status: 404 });
      const local = locales[0];

      // Verificar que no está ya reclamado
      const { results: existing } = await env.DB.prepare("SELECT id FROM usuario_locales WHERE local_id = ?").bind(local_id).all();
      if (existing.length) return Response.json({ error: "Este local ya tiene una cuenta registrada" }, { status: 409 });

      let slug = generateSlug(local.nombre, local.ciudad);
      const { results: slugExists } = await env.DB.prepare("SELECT id FROM usuario_locales WHERE slug = ?").bind(slug).all();
      if (slugExists.length) slug = `${slug}-${randomHex(3)}`;

      // Pendiente de aprobación, como en `register`. Y NUNCA se toca `locales.slug`:
      // es la URL pública ya indexada de la ficha (antes aquí se reescribía y daba 404).
      await env.DB.prepare(
        "INSERT INTO usuario_locales (usuario_id, local_id, slug, trial_inicio, plan) VALUES (?, ?, ?, datetime('now'), ?)"
      ).bind(userId, local_id, slug, PENDIENTE).run();

      const { results: yo } = await env.DB.prepare("SELECT email FROM usuarios WHERE id = ?").bind(userId).all();
      await notificarAltaAdmin(env, { email: yo[0]?.email || "?", nombre: local.nombre, ciudad: local.ciudad, localId: local_id, slug, reclamacion: true });

      return Response.json({ ok: true, local_id, slug, pendiente: true });
    }

    // Local nuevo (no existe en DB)
    const { nombre, tipo, ciudad, direccion, telefono, web, instagram } = body;
    if (!nombre || !ciudad) return Response.json({ error: "Nombre y ciudad son obligatorios" }, { status: 400 });
    if (String(nombre).length > 120 || String(ciudad).length > 60) return Response.json({ error: "Nombre o ciudad demasiado largos" }, { status: 400 });
    if (pareceAdulto(nombre, direccion, web, instagram)) {
      return Response.json({ error: "No podemos dar de alta este local en tresycuarto." }, { status: 400 });
    }

    const newLocalId = `b2b_${randomHex(8)}`;
    let slug = generateSlug(nombre, ciudad);
    const { results: slugExists } = await env.DB.prepare("SELECT id FROM usuario_locales WHERE slug = ?").bind(slug).all();
    if (slugExists.length) slug = `${slug}-${randomHex(3)}`;

    await env.DB.prepare(
      "INSERT INTO locales (id, nombre, tipo, ciudad, direccion, telefono, web, instagram, fuente, claimed, slug, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'b2b_pendiente', 1, ?, datetime('now'))"
    ).bind(newLocalId, nombre, tipo || "bar", ciudad, direccion || null, telefono || null, web || null, instagram || null, slug).run();

    await env.DB.prepare(
      "INSERT INTO usuario_locales (usuario_id, local_id, slug, trial_inicio) VALUES (?, ?, ?, datetime('now'))"
    ).bind(userId, newLocalId, slug).run();

    // Antes este alta no avisaba al admin (así añadió el spammer su segundo local)
    const { results: yo } = await env.DB.prepare("SELECT email FROM usuarios WHERE id = ?").bind(userId).all();
    await notificarAltaAdmin(env, { email: yo[0]?.email || "?", nombre, ciudad, localId: newLocalId, slug });

    return Response.json({ ok: true, local_id: newLocalId, slug });
  }

  return Response.json({ error: "Acción no válida" }, { status: 400 });
}

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Local-Id",
    },
  });
}
