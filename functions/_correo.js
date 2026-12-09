// Correo al dueño desde hola@tresycuarto.com (Brevo REST). Lo usan los endpoints de admin
// que aprueban o rechazan reclamaciones y locales nuevos. Devuelve true si Brevo lo aceptó.
export async function enviarCorreo(env, { email, asunto, html }) {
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

export const marco = (cuerpo) => `
  <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#1C1917;padding:2rem">
    <p style="font-size:1.5rem;font-weight:800">tres<span style="color:#FB923C">y</span>cuarto</p>
    ${cuerpo}
    <p style="color:#A8A29E;font-size:0.8rem;margin-top:2rem">El equipo de tresycuarto ☀️</p>
  </div>`;

export const boton = (href, texto) =>
  `<a href="${href}" style="display:inline-block;padding:0.9rem 2rem;background:linear-gradient(135deg,#FB923C,#F59E0B);color:white;font-weight:700;text-decoration:none;border-radius:0.75rem;font-size:1rem">${texto}</a>`;
