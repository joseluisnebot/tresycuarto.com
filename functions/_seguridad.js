// Piezas de seguridad compartidas por las Functions (revisión del 04/12/2026).
// Sin handlers onRequest: Pages no lo publica como ruta, solo se importa.

// JSON dentro de <script type="application/ld+json">: JSON.stringify no escapa "<",
// así que un nombre con "</script><script>…" cerraba el bloque y ejecutaba código.
export function jsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

// Solo enlaces http(s). esc() no basta: "javascript:…" no lleva < > " &.
// Sin esquema ("mibar.com") se asume https, como ya hacía la bio.
export function urlSegura(u) {
  const s = String(u ?? "").trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null;   // javascript:, data:, vbscript:…
  return `https://${s.replace(/^\/+/, "")}`;
}

// Contenido para adultos: el 25/11/2026 se coló así un servicio de escorts.
export const ADULTO = /\b(e?scorts?|putas?|prostitu\w*|sexo|sexual\w*|er[oó]tic\w*|masajes? (con final|er[oó]tic\w*|t[aá]ntric\w*)|onlyfans|contactos? (para )?adultos|acompa[nñ]antes?|chicas? (de compa[nñ][ií]a|vip)|damas? de compa[nñ][ií]a|top ?damas|swinger\w*|liberal(es)? club|webcam|camgirl|xxx|porno|pornogr\w*)\b/i;
export function pareceAdulto(...campos) {
  return ADULTO.test(campos.filter(Boolean).map(c => (typeof c === "string" ? c : JSON.stringify(c))).join(" "));
}

export const EMAIL_OK = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
export function emailValido(e) {
  return typeof e === "string" && e.length <= 254 && EMAIL_OK.test(e.trim());
}

// La API de Listmonk ejecuta `query` como SQL en Postgres: comillas dobladas siempre.
export function listmonkTexto(s) {
  return String(s ?? "").replace(/'/g, "''");
}

// Además de `success`, el token tiene que haberse resuelto en nuestra web: un token
// de otro sitio con la misma clave pública no vale.
const HOSTS_TURNSTILE = /^(www\.)?tresycuarto\.com$|(^|\.)tresycuarto\.pages\.dev$/;
export async function verifyTurnstile(token, secret, ip) {
  if (!secret || !token) return false;
  const body = new URLSearchParams({ secret, response: token, remoteip: ip || "" });
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  const data = await res.json().catch(() => ({}));
  return data.success === true && HOSTS_TURNSTILE.test(String(data.hostname || ""));
}

// Devuelve una Response 403 si el captcha falla, o null si pasa. Sin TURNSTILE_SECRET
// ya NO deja pasar (antes, si faltaba el secreto, no se comprobaba nada).
export async function exigirTurnstile(env, request, token) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (await verifyTurnstile(token, env.TURNSTILE_SECRET, ip)) return null;
  return Response.json({ error: "Verificación fallida, inténtalo de nuevo" }, { status: 403 });
}

// Comparación de secretos en tiempo constante.
export function igualSeguro(a, b) {
  const x = new TextEncoder().encode(String(a ?? ""));
  const y = new TextEncoder().encode(String(b ?? ""));
  if (x.length !== y.length || !x.length) return false;
  let r = 0;
  for (let i = 0; i < x.length; i++) r |= x[i] ^ y[i];
  return r === 0;
}

export function ip(request) {
  return request.headers.get("CF-Connecting-IP") || "?";
}

// Límite de intentos: contador en la tabla D1 `limites` (clave, n, desde).
// Si la tabla no existe todavía, deja pasar: nunca debe tumbar el login.
// Devuelve true si se ha superado el límite.
export async function superaLimite(env, clave, max, ventanaSeg) {
  try {
    const ahora = Math.floor(Date.now() / 1000);
    const fila = await env.DB.prepare(
      `INSERT INTO limites (clave, n, desde) VALUES (?, 1, ?)
       ON CONFLICT(clave) DO UPDATE SET
         n = CASE WHEN desde < ? THEN 1 ELSE n + 1 END,
         desde = CASE WHEN desde < ? THEN excluded.desde ELSE desde END
       RETURNING n`
    ).bind(clave, ahora, ahora - ventanaSeg, ahora - ventanaSeg).first();
    return (fila?.n || 0) > max;
  } catch {
    return false;
  }
}

export function demasiados() {
  return Response.json({ error: "Demasiados intentos. Espera unos minutos y vuelve a probar." }, { status: 429 });
}

// Firma por suscriptor: la app la guarda y la presenta para leer o cambiar SUS ciudades.
// Sin ella cualquiera consultaba o modificaba las suscripciones de otro con solo su correo.
export async function firmaSuscriptor(env, email) {
  const clave = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(`suscriptor:${env.ADMIN_TOKEN || ""}`),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(String(email).toLowerCase().trim()));
  return Array.from(new Uint8Array(sig)).slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}

// Cuenta de propietario sobre una ficha que aún no ha aprobado JL.
export const PENDIENTE = "pendiente";
export function respuestaPendiente() {
  return Response.json({
    error: "Tu solicitud para gestionar esta ficha está pendiente de aprobación. Te avisaremos por email.",
    pendiente: true,
  }, { status: 403 });
}

// Solo lectura del contador (sin sumar): para bloquear ANTES de comprobar un secreto.
export async function yaBloqueado(env, clave, max, ventanaSeg) {
  try {
    const fila = await env.DB.prepare("SELECT n, desde FROM limites WHERE clave = ?").bind(clave).first();
    return !!fila && fila.desde >= Math.floor(Date.now() / 1000) - ventanaSeg && fila.n >= max;
  } catch {
    return false;
  }
}

// Token de administración: tiempo constante y, tras 10 fallos en 15 min desde una IP,
// esa IP queda bloqueada aunque acierte. Devuelve una Response de error o null si vale.
export async function exigirAdmin(env, request, token) {
  const clave = `admin-fallo:${ip(request)}`;
  if (await yaBloqueado(env, clave, 10, 900)) return demasiados();
  if (env.ADMIN_TOKEN && igualSeguro(token, env.ADMIN_TOKEN)) return null;
  await superaLimite(env, clave, 10, 900);
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

// Caché en el borde sin tener en cuenta los parámetros: "/sitemap.xml?x=123" ya no
// fuerza otra lectura completa de `locales` en D1. Solo cachea respuestas 200.
// `version`: súbela cuando cambies el código de la página; si no, la copia antigua sigue en caché
// hasta una hora después del despliegue.
export async function conCache(context, ttlSeg, generar, version = "") {
  const url = new URL(context.request.url);
  const clave = new Request(`${url.origin}${url.pathname}${version ? `?v=${version}` : ""}`, { method: "GET" });
  const cache = caches.default;
  const guardada = await cache.match(clave);
  if (guardada) return guardada;
  const r = await generar(context);
  if (r.status === 200) {
    const copia = new Response(r.clone().body, r);
    copia.headers.set("Cache-Control", `public, max-age=${ttlSeg}`);
    context.waitUntil(cache.put(clave, copia));
  }
  return r;
}

// Cabeceras de seguridad (M7). Las mismas que public/_headers: si se cambia una, cambiar
// la otra. _headers cubre lo estático; esto, lo que generan las Functions (fichas, bio…).
// script-src lleva 'unsafe-inline' porque Next.js exporta scripts en línea; aun así
// impide cargar scripts de otros dominios. Imágenes de cualquier https: las fotos de los
// locales vienen de sus webs, Instagram, etc.
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://unpkg.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' https: data: blob:",
  "connect-src 'self' https://challenges.cloudflare.com https://api.open-meteo.com https://cloudflareinsights.com",
  "frame-src https://challenges.cloudflare.com https://www.openstreetmap.org",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "upgrade-insecure-requests",
].join("; ");

export const CABECERAS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": CSP,
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "geolocation=(self), camera=(), microphone=(), payment=()",
};

// Token en la cabecera Authorization ("Bearer …"), nunca en la URL: en la URL se queda
// en logs, historial del navegador y cabecera Referer.
export function tokenBearer(request) {
  const h = request.headers.get("Authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}

// Firma de un enlace de acción mandado por correo (p. ej. rechazar un evento): sirve solo
// para esa acción y ese id, así el correo ya no lleva el ADMIN_TOKEN.
// scripts/scraper_eventos.py calcula la misma: HMAC-SHA256(ADMIN_TOKEN, "<accion>:<id>"), 32 hex.
export async function firmaAccion(env, accion, id) {
  const clave = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.ADMIN_TOKEN || ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(`${accion}:${id}`));
  return Array.from(new Uint8Array(sig)).slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}

export const escHtml = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Tipo real de un fichero subido, por sus primeros bytes. El tipo que manda el navegador
// lo elige quien sube: se podía subir cualquier cosa diciendo «image/png».
export function tipoReal(buf) {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  return null;
}
