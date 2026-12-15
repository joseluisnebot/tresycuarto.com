// /plan-del-finde/<ciudad> — el plan del próximo fin de semana, con eventos y locales reales.
// Indexable solo si hay edición (≥ MIN_EVENTOS eventos esa semana); si no, noindex (nunca una
// página vacía en el índice de Google). Desconocida la ciudad → 404. Sin datos de suscriptores.
import { escHtml as esc, conCache } from "../_seguridad.js";
import { nombreCiudad, slugCiudad, cargarEdicion, rangoTexto, fechaLarga, MIN_EVENTOS } from "../_plan_finde.js";
import { cabecera, pie, formularioAlta } from "./_pagina.js";

const BASE = "https://tresycuarto.com";
const TIPO = { concierto: "Concierto", teatro: "Teatro", festival: "Festival", feria: "Feria", cine: "Cine", exposicion: "Exposición", mercado: "Mercado", gastronomia: "Gastronomía", procesion: "Procesión", deporte: "Deporte", otro: "Plan" };

function pagina404() {
  return new Response(cabecera({ titulo: "Plan del finde no encontrado | tresycuarto", descripcion: "Esta ciudad no tiene plan del finde.", canonical: `${BASE}/plan-del-finde`, indexable: false })
    + `<main><h1>No encontramos esa ciudad</h1><p class="sub"><a href="/plan-del-finde">Ver los planes del finde</a></p></main>` + pie(),
    { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}

async function generar(context) {
  const { env, params, request } = context;
  const slug = String(params.ciudad || "").replace(/\/+$/, "").toLowerCase();
  const ciudad = nombreCiudad(slug);
  if (!ciudad) return pagina404();

  // Una sola URL canónica, sin barra final
  const url = new URL(request.url);
  if (url.pathname.endsWith("/")) return Response.redirect(`${BASE}/plan-del-finde/${slug}`, 301);

  const ed = await cargarEdicion(env, ciudad);
  const hayEdicion = ed.total >= MIN_EVENTOS;
  const rango = rangoTexto(ed.ventana);
  const canonical = hayEdicion ? `${BASE}/plan-del-finde/${slug}` : `${BASE}/locales/${slug}/`;

  const titulo = hayEdicion
    ? `Plan del finde en ${ciudad}: ${ed.total} planes ${rango} | tresycuarto`
    : `Plan del finde en ${ciudad} | tresycuarto`;
  const nombres = ed.eventos.slice(0, 3).map(e => e.nombre).join(", ");
  const descripcion = hayEdicion
    ? `Qué hacer en ${ciudad} ${rango}: ${nombres}${ed.total > 3 ? " y más" : ""}. Con los bares y locales cerca de cada plan.`
    : `El plan del finde en ${ciudad} sale cada semana en cuanto hay planes. Recíbelo los jueves en tu correo.`;

  let html = cabecera({ titulo, descripcion, canonical, indexable: hayEdicion });
  html += `<main>
    <div class="crumb"><a href="/">tresycuarto</a> › <a href="/plan-del-finde">Plan del finde</a> › ${esc(ciudad)}</div>
    <span class="tag">Plan del finde · ${esc(ciudad)}</span>
    <h1>${hayEdicion ? `Qué hacer en ${esc(ciudad)} ${esc(rango)}` : `Plan del finde en ${esc(ciudad)}`}</h1>`;

  if (!hayEdicion) {
    html += `<p class="sub">Todavía no hay planes confirmados para este fin de semana en ${esc(ciudad)}. Publicamos el plan en cuanto salen eventos.</p>
    <div class="vacio">Mientras tanto, mira <a href="/locales/${slug}/" style="color:#FB923C;font-weight:700">los mejores sitios de tardeo en ${esc(ciudad)}</a>.</div>`;
  } else {
    html += `<p class="sub">${ed.total} plan${ed.total > 1 ? "es" : ""} para ${esc(rango)}${ed.total > ed.eventos.length ? ` (los ${ed.eventos.length} primeros)` : ""}, con los locales más cercanos a cada uno para tomar algo antes o después.</p>`;
    for (const e of ed.eventos) {
      const cerca = ed.cercanos.get(e.id) || [];
      html += `<article class="card">
        <div class="cuando">${esc(fechaLarga(e.fecha))}${e.hora_inicio ? ` · ${esc(e.hora_inicio)}` : ""}</div>
        <h2>${esc(e.nombre)}</h2>
        <div class="meta">${esc(TIPO[e.tipo] || "Plan")}${e.direccion ? ` · ${esc(e.direccion)}` : ""}${e.con_ninos ? `<span class="badge">Con niños</span>` : ""}</div>
        ${e.descripcion ? `<p class="desc">${esc(e.descripcion)}</p>` : ""}
        ${cerca.length ? `<div class="cerca"><p>Cerca</p>${cerca.map(l =>
          `<a href="/locales/${slug}/${encodeURIComponent(l.slug)}">${esc(l.nombre)} <span>${l.distancia_m} m${l.rating ? ` · ★ ${Number(l.rating).toFixed(1)} en Google` : ""}</span></a>`).join("")}</div>` : ""}
      </article>`;
    }
  }
  html += formularioAlta(ciudad);
  html += `<p class="sub" style="margin-top:1rem">Actualizado automáticamente cada día con las agendas públicas. <a href="/locales/${slug}/" style="color:#FB923C;font-weight:700">Todos los locales de ${esc(ciudad)} →</a></p></main>` + pie();

  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=3600",
    ...(hayEdicion ? {} : { "X-Robots-Tag": "noindex, follow" }),
  } });
}

export async function onRequestGet(context) {
  return conCache(context, 3600, generar);
}
export async function onRequestHead(context) {
  const r = await onRequestGet(context);
  return new Response(null, { status: r.status, headers: r.headers });
}
