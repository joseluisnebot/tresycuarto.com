// /plan-del-finde — qué ciudades tienen plan del finde esta semana (≥ MIN_EVENTOS eventos reales).
// Sin ciudades con edición no hay nada que enseñar: noindex.
import { escHtml as esc, conCache } from "../_seguridad.js";
import { ciudadesConEdicion, rangoTexto } from "../_plan_finde.js";
import { cabecera, pie } from "./_pagina.js";

const BASE = "https://tresycuarto.com";

async function generar(context) {
  const { env, request } = context;
  if (new URL(request.url).pathname.endsWith("/")) return Response.redirect(`${BASE}/plan-del-finde`, 301);
  const { ventana, ciudades } = await ciudadesConEdicion(env);
  const hay = ciudades.length > 0;
  const rango = rangoTexto(ventana);
  let html = cabecera({
    titulo: hay ? `Plan del finde: qué hacer en ${ciudades.length} ciudades ${rango} | tresycuarto` : "Plan del finde | tresycuarto",
    descripcion: hay ? `Los planes de tarde de ${rango} en ${ciudades.slice(0, 4).map(c => c.ciudad).join(", ")} y más, con los locales cerca de cada uno.`
                     : "El plan del finde de tu ciudad, cada semana en tu correo.",
    canonical: `${BASE}/plan-del-finde`, indexable: hay,
  });
  html += `<main>
    <div class="crumb"><a href="/">tresycuarto</a> › Plan del finde</div>
    <span class="tag">Esta semana</span>
    <h1>Plan del finde</h1>
    <p class="sub">${hay ? `Qué hacer ${esc(rango)}. Elige tu ciudad:` : "Todavía no hay planes confirmados para este fin de semana. Vuelve en unos días."}</p>
    ${hay ? `<ul class="ciudades">${ciudades.map(c => `<li><a href="/plan-del-finde/${c.slug}">${esc(c.ciudad)} <span>${c.n} planes</span></a></li>`).join("")}</ul>` : ""}
  </main>` + pie();
  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600",
    ...(hay ? {} : { "X-Robots-Tag": "noindex, follow" }),
  } });
}

export async function onRequestGet(context) { return conCache(context, 3600, generar, "2"); }
export async function onRequestHead(context) {
  const r = await onRequestGet(context);
  return new Response(null, { status: r.status, headers: r.headers });
}
