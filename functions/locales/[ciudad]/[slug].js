// Ficha individual de local — URL limpia para SEO
// /locales/sevilla/bodeguita-la-reja
import { RANKING } from "../../_ranking_whitelist.js";
import { jsonLd, urlSegura } from "../../_seguridad.js";

const CIUDAD_MAP = {
  "albacete":"Albacete","alcala-de-henares":"Alcalá de Henares","algeciras":"Algeciras",
  "almeria":"Almería","altea":"Altea","arona":"Arona","avila":"Ávila",
  "badajoz":"Badajoz","barakaldo":"Barakaldo","barcelona":"Barcelona","benidorm":"Benidorm",
  "bilbao":"Bilbao","burgos":"Burgos","caceres":"Cáceres","cadiz":"Cádiz",
  "cartagena":"Cartagena","ciudad-real":"Ciudad Real","cordoba":"Córdoba","cuenca":"Cuenca",
  "cullera":"Cullera","denia":"Dénia","getafe":"Getafe","girona":"Girona",
  "granada":"Granada","guadalajara":"Guadalajara","huelva":"Huelva","huesca":"Huesca",
  "jaen":"Jaén","jerez-de-la-frontera":"Jerez de la Frontera","la-coruna":"La Coruña",
  "las-palmas":"Las Palmas","leganes":"Leganés","leon":"León","lleida":"Lleida",
  "logrono":"Logroño","lorca":"Lorca","lugo":"Lugo","madrid":"Madrid","malaga":"Málaga",
  "mostoles":"Móstoles","murcia":"Murcia","oviedo":"Oviedo","palencia":"Palencia",
  "palma":"Palma","pamplona":"Pamplona","pontevedra":"Pontevedra","salamanca":"Salamanca",
  "san-sebastian":"San Sebastián","santa-cruz-de-tenerife":"Santa Cruz de Tenerife",
  "santa-pola":"Santa Pola","santander":"Santander","segovia":"Segovia","sevilla":"Sevilla",
  "soria":"Soria","tarragona":"Tarragona","teruel":"Teruel","toledo":"Toledo",
  "torrevieja":"Torrevieja","valencia":"Valencia","valladolid":"Valladolid",
  "vinaros":"Vinaròs","vitoria":"Vitoria","zamora":"Zamora","zaragoza":"Zaragoza",
  "alicante":"Alicante","vigo":"Vigo","gijon":"Gijón",
  "hospitalet-de-llobregat":"Hospitalet de Llobregat","badalona":"Badalona","elche":"Elche",
  "sabadell":"Sabadell","terrassa":"Terrassa","alcorcon":"Alcorcón","fuenlabrada":"Fuenlabrada",
  "mataro":"Mataró","reus":"Reus","manresa":"Manresa","castello-de-la-plana":"Castelló de la Plana",
  "gandia":"Gandia","torrent":"Torrent","orihuela":"Orihuela","alcoy":"Alcoy",
  "merida":"Mérida","molina-de-segura":"Molina de Segura","velez-malaga":"Vélez-Málaga","linares":"Linares",
};

function esc(s) {
  if (!s) return "";
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function tipoLabel(tipo) {
  return { bar:"Bar", cafe:"Cafetería", pub:"Bar", biergarten:"Terraza" }[tipo] || "Local";
}

// Redimensiona vía Cloudflare Images. La foto original de R2 pesa ~160 KB y se
// servía a tamaño completo, cuando el 93% del tráfico es móvil y la muestra a
// ~400px: con width=400 + WebP baja a ~28 KB (-82%).
// Cuidado con el coste: 5.000 transformaciones/mes incluidas, luego $0,50/1.000.
// Cada combinación imagen+parámetros cuenta UNA vez al mes (después va cacheada),
// por eso se usa UN SOLO ancho (nada de srcset, que multiplicaría el consumo) y
// sólo en la foto principal de la ficha. 640px: 160 KB -> 65 KB (-59%), y sirve
// tanto a móvil (93% del tráfico) como a escritorio.
// ⚠️ DESACTIVADO el 28/09/2026 — la transformación costaba dinero de verdad.
//
// La factura de septiembre trajo 15.303 transformaciones facturables ($8,00). El
// motivo: hay 25.148 locales con foto en media.tresycuarto.com, y cada ficha que
// Google rastrea genera una transformación ÚNICA nueva. Encima `format=auto`
// devuelve AVIF, WebP o JPEG según el navegador, y Cloudflare factura cada
// formato por separado. El contador se reinicia cada mes, así que el coste no
// era puntual: se habría quedado fijo en ~$12/mes, subiendo con el rastreo.
//
// A cambio, la foto principal pasa de ~49 KB a ~145 KB (el original de R2).
// La solución buena es redimensionar AL GUARDAR, en el enriquecedor, y no al
// servir: quita el coste y recupera el peso. Mientras tanto se sirve el original.
function img(url, _width) {
  return url;
}

function renderLocal(local, ciudadSlug, bioSlug = null, eventos = []) {
  const canonicalUrl = `https://tresycuarto.com/locales/${ciudadSlug}/${esc(local.slug)}`;
  const ciudadUrl    = `https://tresycuarto.com/locales/${ciudadSlug}`;

  // Fotos. `photo_url` la rellenan el scraper y el enriquecedor; `foto_perfil` y
  // `fotos` las sube el PROPIETARIO desde su panel. La ficha sólo leía la primera,
  // así que un dueño podía subir sus fotos y no salía ninguna (le pasó al primer
  // propietario real del proyecto). Las suyas mandan: son mejores y son suyas.
  //
  // No existe un campo "logo": el dueño usa `foto_perfil` para su logo o para una
  // foto suya, y no hay forma fiable de distinguirlos. Poner ahí un logo y sacarlo
  // a sangre como cabecera lo recortaba y quedaba ilegible. Por eso, igual que en
  // las tarjetas del listado de ciudad:
  //   · la CABECERA es siempre una foto de verdad (scraper o 1ª de la galería)
  //   · `foto_perfil` va encima como insignia circular, que sirve para ambos casos
  //   · si SÓLO hay foto_perfil, se muestra centrada y sin recortar
  let galeria = [];
  try { galeria = local.fotos ? JSON.parse(local.fotos) : []; } catch { galeria = []; }
  if (!Array.isArray(galeria)) galeria = [];

  const heroFoto  = local.photo_url || galeria[0] || null;
  const insignia  = (local.foto_perfil && heroFoto) ? local.foto_perfil : null;
  const soloLogo  = (!heroFoto && local.foto_perfil) ? local.foto_perfil : null;
  // Si la cabecera sale de la galería, no se repite abajo
  const galeriaRestante = (!local.photo_url && galeria.length) ? galeria.slice(1) : galeria;
  // Para og:image y schema conviene una foto real antes que un logo
  const fotoPrincipal = heroFoto || local.foto_perfil || null;
  // Descripción SEO enriquecida con datos reales para mejorar CTR
  const tieneTerraza = local.outdoor_seating || local.terraza;
  const ratingStr    = (local.rating && local.rating > 0) ? `⭐ ${Number(local.rating).toFixed(1)}` : null;
  const terrazaStr   = tieneTerraza ? "Terraza ☀️" : null;
  const horarioStr   = local.horario ? "Horario disponible" : null;

  const descParts = [
    `${tipoLabel(local.tipo || "bar")} en ${local.ciudad}`,
    local.direccion || null,
    [terrazaStr, ratingStr, horarioStr].filter(Boolean).join(" · ") || null,
    "Ver fotos y cómo llegar.",
  ].filter(Boolean);
  const desc = local.descripcion_google || local.descripcion || descParts.join(". ");

  // jsonLd() escapa "<": con JSON.stringify a secas, un nombre con </script> ejecutaba código
  const schema = jsonLd({
    "@context": "https://schema.org",
    "@type": "BarOrPub",
    name: local.nombre,
    address: local.direccion ? {
      "@type": "PostalAddress",
      streetAddress: local.direccion,
      addressLocality: local.ciudad,
      addressCountry: "ES",
    } : undefined,
    telephone: local.telefono || undefined,
    url: urlSegura(local.web) || canonicalUrl,
    openingHours: local.horario || undefined,
    priceRange: local.price_level || undefined,
    // Sin aggregateRating: Google no admite valoraciones copiadas de otra web
    // (las reales vienen de Google Places) y la mayoría de las nuestras eran
    // sintéticas. Ver memoria project_tresycuarto_notas_inventadas (07/11/2026).
    geo: (local.lat && local.lon) ? {
      "@type": "GeoCoordinates",
      latitude: local.lat,
      longitude: local.lon,
    } : undefined,
    image: fotoPrincipal || undefined,
  });

  const breadcrumb = jsonLd({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "tresycuarto", item: "https://tresycuarto.com" },
      { "@type": "ListItem", position: 2, name: `Tardeo en ${local.ciudad}`, item: ciudadUrl },
      { "@type": "ListItem", position: 3, name: local.nombre, item: canonicalUrl },
    ],
  });

  const ogImage = fotoPrincipal || `https://tresycuarto.com/og-default.png`;
  // Title SEO con datos clave para mejorar CTR en Google
  const titleRating  = (local.rating && local.rating >= 4.0) ? ` ⭐ ${Number(local.rating).toFixed(1)}` : "";
  const titleTerraza = (local.outdoor_seating || local.terraza) ? " · Terraza" : "";
  const title = `${local.nombre} · ${tipoLabel(local.tipo || "bar")} en ${local.ciudad}${titleRating}${titleTerraza} | tresycuarto`;

  // ¿Se indexa esta ficha? La poda del 09/07/2026 (que sacó al sitio de la
  // penalización por contenido a escala) dejó fuera todo lo que no llegara a 20
  // reseñas. Eso condenaba también a las fichas de locales con DUEÑO REGISTRADO,
  // que son justo lo contrario del contenido generado en masa: las escribe una
  // persona identificada que ha verificado su email.
  //
  // Se exigen las tres cosas a la vez para que la regla no sea una puerta trasera
  // según crezcan los propietarios: dueño registrado + descripción propia + foto.
  // Una ficha vacía creada por un bot no cumpliría, y además `register_new` sigue
  // pidiendo captcha y verificación de email.
  const fichaDeDueno = Boolean(bioSlug) &&
    Boolean(local.descripcion || local.descripcion_google) &&
    Boolean(fotoPrincipal);
  // `fuente='demo'` es la ficha de ejemplo que usamos para enseñar el producto:
  // el negocio no existe y sus datos son inventados, así que NUNCA se indexa.
  const esDemo = local.fuente === "demo";
  const indexable = !esDemo && (
       local.rating_count_bruto >= 20   // criterio de indexación previo, sin tocar
    || RANKING.has(`/locales/${ciudadSlug}/${local.slug}`)
    || fichaDeDueno);

  const featureBadges = [
    (local.outdoor_seating || local.terraza) ? `<span class="fbadge badge-terraza">☀️ Terraza</span>` : "",
    local.live_music        ? `<span class="fbadge badge-musica">🎵 Música en directo</span>` : "",
    local.good_for_groups   ? `<span class="fbadge badge-grupos">👥 Ideal para grupos</span>` : "",
    local.allows_dogs       ? `<span class="fbadge badge-dogs">🐾 Pet-friendly</span>` : "",
  ].filter(Boolean).join("");

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}"/>
  <link rel="canonical" href="${canonicalUrl}"/>
  ${indexable ? "" : `<meta name="robots" content="noindex,follow"/>`}
  <meta property="og:title" content="${esc(local.nombre)} — ${esc(local.ciudad)} | tresycuarto"/>
  <meta property="og:description" content="${esc(desc)}"/>
  <meta property="og:image" content="${esc(ogImage)}"/>
  <meta property="og:type" content="place"/>
  <meta property="og:site_name" content="tresycuarto"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <!-- PWA: las fichas son el 71% de los clics y la puerta de entrada desde Google,
       pero al servirse desde esta Function no heredaban el manifest del layout de
       Next: no se podían instalar ni teñían la barra del navegador. ~120 bytes. -->
  <link rel="manifest" href="/manifest.json"/>
  <meta name="theme-color" content="#FB923C"/>
  <script type="application/ld+json">${schema}</script>
  <script type="application/ld+json">${breadcrumb}</script>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&display=swap" rel="stylesheet"/>
  <style>
    *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Inter',-apple-system,sans-serif;background:#FFF8EF;color:#1C1917;min-height:100vh}
    nav{display:flex;align-items:center;justify-content:space-between;padding:1rem 1.5rem;border-bottom:1px solid #F5E6D3;background:rgba(255,248,239,0.95);position:sticky;top:0;backdrop-filter:blur(8px);z-index:10}
    .logo{font-weight:900;font-size:1.1rem;color:#1C1917;text-decoration:none}
    .logo span{color:#FB923C}
    .container{max-width:680px;margin:0 auto;padding:2.5rem 1.5rem}
    .tipo-badge{display:inline-block;font-size:0.72rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#FB923C;background:#FEF0DC;padding:.3rem .8rem;border-radius:999px;margin-bottom:1rem}
    h1{font-size:clamp(1.8rem,5vw,2.5rem);font-weight:900;letter-spacing:-.03em;line-height:1.15;margin-bottom:.4rem}
    .ciudad-line{color:#A78BFA;font-weight:600;font-size:1rem;margin-bottom:1.5rem}
    .rating-row{display:flex;align-items:center;gap:.5rem;margin-bottom:1rem;flex-wrap:wrap}
    .stars{color:#F59E0B;font-size:1.1rem}
    .rating-num{font-weight:700;font-size:1rem}
    .rating-count{font-size:.85rem;color:#78716C}
    .price{display:inline-block;font-size:.8rem;font-weight:700;color:#059669;background:#ECFDF5;padding:.2rem .6rem;border-radius:999px}
    .feature-badges{display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:1.25rem}
    .fbadge{display:inline-flex;align-items:center;gap:.3rem;font-size:.78rem;font-weight:600;padding:.3rem .7rem;border-radius:999px}
    .badge-terraza{background:#FEF9C3;color:#92400E}
    .badge-musica{background:#EDE9FE;color:#5B21B6}
    .badge-grupos{background:#E0F2FE;color:#0369A1}
    .badge-dogs{background:#FEF3C7;color:#92400E}
    .descripcion{font-size:.95rem;color:#44403C;line-height:1.6;margin-bottom:1.5rem;font-style:italic}
    .photo{width:100%;height:240px;object-fit:cover;border-radius:1.25rem;margin-bottom:1.75rem;display:block}
    .card{background:white;border-radius:1.25rem;border:1px solid #F5E6D3;padding:1.75rem;margin-bottom:1rem}
    .row{display:flex;align-items:flex-start;gap:.75rem;padding:.6rem 0;border-bottom:1px solid #FEF0DC}
    .row:last-child{border-bottom:none}
    .icon{font-size:1.1rem;flex-shrink:0;margin-top:2px}
    .label{font-size:.75rem;color:#78716C;text-transform:uppercase;letter-spacing:.06em}
    .value{font-size:.95rem;color:#1C1917;font-weight:500}
    a.value{color:#FB923C;text-decoration:none}
    a.value:hover{text-decoration:underline}
    .horario-list{font-size:.9rem;color:#1C1917;line-height:1.8}
    .map{margin-top:1rem;border-radius:1.25rem;overflow:hidden;border:1px solid #F5E6D3}
    .eventos{margin-top:1.5rem}
    .eventos h2{font-size:1rem;font-weight:800;margin-bottom:.75rem;letter-spacing:-.02em}
    .evento{display:flex;gap:.9rem;align-items:flex-start;background:#fff;border:1px solid #F5E6D3;border-radius:1rem;padding:.9rem 1rem;margin-bottom:.6rem}
    .evento .fecha{flex:0 0 auto;text-align:center;background:#FEF0DC;border-radius:.6rem;padding:.35rem .6rem;min-width:52px}
    .evento .dia{font-size:1.1rem;font-weight:900;color:#B45309;line-height:1}
    .evento .mes{font-size:.65rem;font-weight:700;color:#B45309;text-transform:uppercase}
    .evento .tit{font-weight:700;font-size:.95rem;color:#1C1917}
    .evento .meta{font-size:.8rem;color:#78716C;margin-top:.15rem}
    .hero{position:relative}
    .hero .insignia{position:absolute;left:1rem;bottom:1rem;width:66px;height:66px;border-radius:50%;object-fit:cover;border:3px solid #fff;background:#fff;box-shadow:0 3px 14px rgba(0,0,0,.2)}
    .photo.solo-logo{object-fit:contain;background:#FFF8EF;padding:1.5rem}
    .galeria{display:flex;gap:.6rem;overflow-x:auto;margin-top:1rem;padding-bottom:.4rem;-webkit-overflow-scrolling:touch}
    .galeria img{height:160px;width:auto;border-radius:1rem;border:1px solid #F5E6D3;flex:0 0 auto;object-fit:cover;cursor:zoom-in}
    .photo{cursor:zoom-in}
    #visor{position:fixed;inset:0;background:rgba(28,25,23,.92);display:none;align-items:center;justify-content:center;z-index:100;padding:1.5rem;cursor:zoom-out}
    #visor.abierto{display:flex}
    #visor img{max-width:100%;max-height:100%;border-radius:.75rem;box-shadow:0 10px 50px rgba(0,0,0,.5)}
    #visor button{position:absolute;top:1rem;right:1.25rem;background:none;border:none;color:#fff;font-size:2rem;line-height:1;cursor:pointer;padding:.25rem .6rem}
    .back{display:inline-flex;align-items:center;gap:.4rem;color:#78716C;font-size:.875rem;text-decoration:none;margin-top:2rem}
    .back:hover{color:#FB923C}
    footer{text-align:center;padding:2rem 1rem;font-size:.8rem;color:#A8A29E;border-top:1px solid #F5E6D3;margin-top:2rem}
  </style>
  <script src="/m.js" defer></script>
</head>
<body>
  <nav>
    <a href="/" class="logo">tres<span>y</span>cuarto</a>
    <span style="display:flex;gap:1rem;align-items:center">
      <a href="/cerca/" class="back" style="margin:0">📍 Cerca de mí</a>
      <a href="${ciudadUrl}" class="back" style="margin:0">← ${esc(local.ciudad)}</a>
    </span>
  </nav>

  <div class="container">
    ${heroFoto ? `<div class="hero"><img src="${esc(img(heroFoto, 640))}" data-full="${esc(img(heroFoto, 1200))}" alt="${esc(local.nombre)}" class="photo" loading="eager"/>${insignia ? `<img src="${esc(img(insignia, 160))}" class="insignia" alt=""/>` : ""}</div>`
      : soloLogo ? `<img src="${esc(img(soloLogo, 640))}" data-full="${esc(img(soloLogo, 1200))}" alt="${esc(local.nombre)}" class="photo solo-logo" loading="eager"/>` : ""}

    ${galeriaRestante.length ? `<div class="galeria">${galeriaRestante.slice(0, 8).map((f, i) =>
      `<img src="${esc(img(f, 320))}" data-full="${esc(img(f, 1200))}" alt="${esc(local.nombre)} — foto ${i + 1}" loading="lazy"/>`
    ).join("")}</div>` : ""}

    <div class="tipo-badge">${esc(tipoLabel(local.tipo))}</div>
    <h1>${esc(local.nombre)}</h1>
    <div class="ciudad-line">📍 ${esc(local.ciudad)}</div>

    ${(local.rating && local.rating > 0) || local.price_level ? `
    <div class="rating-row">
      ${(local.rating && local.rating > 0) ? `
        <span class="stars">${"★".repeat(Math.min(5,Math.round(local.rating)))}${"☆".repeat(Math.max(0,5-Math.round(local.rating)))}</span>
        <span class="rating-num">${local.rating.toFixed(1)}</span>
        ${local.rating_count ? `<span class="rating-count">(${Number(local.rating_count).toLocaleString("es-ES")} reseñas en Google)</span>` : ""}
      ` : ""}
      ${local.price_level ? `<span class="price">${esc(local.price_level)}</span>` : ""}
    </div>` : ""}

    ${featureBadges ? `<div class="feature-badges">${featureBadges}</div>` : ""}
    ${(local.descripcion_google || local.descripcion) ? `<p class="descripcion">${esc(local.descripcion_google || local.descripcion)}</p>` : ""}

    <div class="card">
      ${local.direccion ? `<div class="row"><span class="icon">🗺️</span><div><div class="label">Dirección</div><div class="value">${esc(local.direccion)}${local.codigo_postal?`, ${esc(local.codigo_postal)}`:""}</div></div></div>` : ""}

      ${(local.horario || local.horario_google) ? `
      <div class="row"><span class="icon">🕒</span><div>
        <div class="label">Horario</div>
        ${local.horario_google
          ? `<div class="horario-list">${local.horario_google.split(" | ").map(d=>`<div>${esc(d)}</div>`).join("")}</div>`
          : `<div class="value">${esc(local.horario)}</div>`}
      </div></div>` : ""}

      ${local.telefono ? `<div class="row"><span class="icon">📞</span><div><div class="label">Teléfono</div><a class="value" href="tel:${esc(local.telefono)}">${esc(local.telefono)}</a></div></div>` : ""}
      ${urlSegura(local.web) ? `<div class="row"><span class="icon">🌐</span><div><div class="label">Web</div><a class="value" href="${esc(urlSegura(local.web))}" target="_blank" rel="noopener">${esc(local.web.replace(/^https?:\/\//,""))}</a></div></div>` : ""}
      ${local.instagram ? `<div class="row"><span class="icon">📸</span><div><div class="label">Instagram</div><a class="value" href="https://instagram.com/${esc(local.instagram)}" target="_blank" rel="noopener">@${esc(local.instagram)}</a></div></div>` : ""}
      ${local.menu_url ? `<div class="row"><span class="icon">📖</span><div><div class="label">Carta</div><a class="value" href="${esc(local.menu_url)}" target="_blank" rel="noopener">Ver la carta</a></div></div>` : ""}
      ${(local.lat && local.lon) ? `<div class="row"><span class="icon">🧭</span><div><div class="label">Cómo llegar</div><a class="value" href="https://maps.google.com/maps?daddr=${local.lat},${local.lon}" target="_blank" rel="noopener">Abrir navegación</a></div></div>` : ""}
      ${bioSlug ? `<div class="row"><span class="icon">☀️</span><div><div class="label">Su página en tresycuarto</div><a class="value" href="/${esc(bioSlug)}">tresycuarto.com/${esc(bioSlug)}</a></div></div>` : ""}
    </div>

    ${eventos.length ? `
    <div class="eventos">
      <h2>📅 Próximos planes en ${esc(local.nombre)}</h2>
      ${eventos.map(ev => {
        const [a, m, d] = String(ev.fecha).split("-");
        const MES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"][Number(m) - 1] || "";
        const meta = [
          ev.hora_inicio ? `🕒 ${esc(ev.hora_inicio)}${ev.hora_fin ? `–${esc(ev.hora_fin)}` : ""}` : null,
          ev.precio ? `💶 ${esc(ev.precio)}` : null,
        ].filter(Boolean).join(" · ");
        return `<div class="evento">
          <div class="fecha"><div class="dia">${esc(d || "")}</div><div class="mes">${MES}</div></div>
          <div>
            <div class="tit">${urlSegura(ev.enlace) ? `<a href="${esc(urlSegura(ev.enlace))}" target="_blank" rel="noopener" style="color:inherit">${esc(ev.titulo)}</a>` : esc(ev.titulo)}</div>
            ${ev.descripcion ? `<div class="meta">${esc(ev.descripcion)}</div>` : ""}
            ${meta ? `<div class="meta">${meta}</div>` : ""}
          </div>
        </div>`;
      }).join("")}
    </div>` : ""}

    ${(local.lat && local.lon) ? `
    <div class="map">
      <iframe src="https://www.openstreetmap.org/export/embed.html?bbox=${local.lon-0.005},${local.lat-0.005},${local.lon+0.005},${local.lat+0.005}&layer=mapnik&marker=${local.lat},${local.lon}"
        style="width:100%;height:280px;border:none;display:block" loading="lazy" title="Mapa de ${esc(local.nombre)}"></iframe>
    </div>` : ""}

    ${local.claimed !== 1 ? `
    <div style="background:#fff;border:1.5px dashed #F59E0B;border-radius:14px;padding:1.5rem;margin-top:1.5rem;margin-bottom:2rem">
      <div style="display:flex;gap:1rem;align-items:flex-start">
        <span style="font-size:2rem;line-height:1">🏪</span>
        <div style="flex:1">
          <div style="font-weight:800;font-size:1rem;color:#1C1917;margin-bottom:0.4rem">¿Eres el propietario de ${esc(local.nombre)}?</div>
          <p style="margin:0 0 0.75rem;font-size:0.85rem;color:#78716c;line-height:1.5">Reclama tu ficha gratis y gestiona tu presencia en tresycuarto.</p>
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-bottom:1rem">
            ${["📸 Subir fotos","🕐 Actualizar horarios","📅 Publicar eventos","🎵 Añadir servicios"].map(i=>`<span style="font-size:0.75rem;background:#FEF0DC;color:#FB923C;border-radius:999px;padding:0.2rem 0.7rem;font-weight:600">${i}</span>`).join("")}
          </div>
          <!-- Barra final obligatoria: sin ella cada ficha genera un 308 a /unete/?...
               y Google las contaba como "Página con redirección" (una por ficha).
               rel=nofollow: son ~24.000 URLs distintas que sirven la MISMA página;
               no tiene sentido gastar presupuesto de rastreo en ellas. -->
          <a href="/unete/?local=${encodeURIComponent(local.id)}&nombre=${encodeURIComponent(local.nombre)}&ciudad=${encodeURIComponent(local.ciudad)}" rel="nofollow" style="display:inline-block;background:#F59E0B;color:#fff;border-radius:999px;padding:0.55rem 1.4rem;text-decoration:none;font-weight:700;font-size:0.875rem">Reclamar esta ficha →</a>
        </div>
      </div>
    </div>` : ""}

    <!-- Captación de suscriptores. No se pone el formulario aquí: /api/subscribe exige
         Turnstile y cargar su script en ~24.000 fichas añadiría ~80 KB de JS a las
         páginas que más tráfico reciben (71% de los clics) y que acabamos de aligerar.
         Se enlaza al bloque de la página de ciudad, que sí lo tiene. -->
    <div style="margin:2rem 0 0;padding:1.1rem 1.25rem;background:#FFF8EF;border:1px solid #F5E6D3;border-radius:1rem;text-align:center">
      <p style="margin:0 0 0.6rem;font-size:0.9rem;color:#78716C;line-height:1.5">
        ☀️ Los mejores planes de tardeo en ${esc(local.ciudad)}, cada semana en tu correo.
      </p>
      <a href="${ciudadUrl}#newsletter" style="display:inline-block;background:linear-gradient(135deg,#FB923C,#F59E0B);color:#fff;border-radius:999px;padding:0.5rem 1.3rem;text-decoration:none;font-weight:700;font-size:0.85rem">Apuntarme gratis →</a>
    </div>

    <a href="${ciudadUrl}" class="back">← Ver más locales en ${esc(local.ciudad)}</a>
  </div>

  <footer>© 2025 tresycuarto.com — Los mejores locales de tardeo en España</footer>

  <!-- Visor de fotos: al pinchar cualquier imagen se abre a tamaño completo.
       Sin librerías: ~15 líneas y se cierra con clic o con Escape. Solo se inserta
       si la ficha tiene alguna foto. -->
  ${(heroFoto || soloLogo || galeriaRestante.length) ? `
  <div id="visor" role="dialog" aria-modal="true" aria-label="Foto ampliada">
    <button type="button" aria-label="Cerrar">&times;</button>
    <img alt=""/>
  </div>
  <script>
  (function(){
    var v=document.getElementById('visor'), vi=v.querySelector('img');
    function abrir(src,alt){ vi.src=src; vi.alt=alt||''; v.classList.add('abierto'); document.body.style.overflow='hidden'; }
    function cerrar(){ v.classList.remove('abierto'); vi.src=''; document.body.style.overflow=''; }
    document.querySelectorAll('.galeria img, img.photo').forEach(function(im){
      im.addEventListener('click', function(){ abrir(im.dataset.full || im.src, im.alt); });
    });
    v.addEventListener('click', cerrar);
    document.addEventListener('keydown', function(e){ if(e.key==='Escape') cerrar(); });
  })();
  </script>` : ""}
</body>
</html>`;
}

export async function onRequestGet(context) {
  const { env, params } = context;
  const rawCiudad  = params.ciudad;
  const slug       = params.slug;

  // Normalizar: decodificar %20 y reemplazar espacios por guiones
  const ciudadSlug = decodeURIComponent(rawCiudad).replace(/\s+/g, "-");
  if (ciudadSlug !== rawCiudad) {
    return Response.redirect(`https://tresycuarto.com/locales/${ciudadSlug}/${slug}`, 301);
  }

  // Caso especial: /locales/-/[id] — enlace interno por ID (emails, admin, claims)
  if (ciudadSlug === "-") {
    const { results: byId } = await env.DB.prepare(
      "SELECT id, nombre, tipo, ciudad, lat, lon, direccion, codigo_postal, telefono, web, instagram, horario, terraza, musica, fuente, creado_en, descripcion, foto_perfil, fotos, claimed, slug, menu_url, redes, CASE WHEN (google_place_id IS NOT NULL AND google_place_id <> '' AND rating_count <= 5000) THEN rating END AS rating, CASE WHEN (google_place_id IS NOT NULL AND google_place_id <> '' AND rating_count <= 5000) THEN rating_count END AS rating_count, rating_count AS rating_count_bruto, google_place_id, photo_url, price_level, horario_google, descripcion_google, live_music, outdoor_seating, good_for_groups, allows_dogs, photo_source FROM locales WHERE id = ? AND (fuente IS NULL OR fuente NOT IN ('spam','b2b_pendiente')) LIMIT 1"
    ).bind(slug).all();
    if (!byId || !byId.length) {
      return new Response("Local no encontrado", { status: 404 });
    }
    const localById = byId[0];
    const cs = Object.entries(CIUDAD_MAP).find(([, v]) => v === localById.ciudad)?.[0] || "-";
    return new Response(renderLocal(localById, cs), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60" },
    });
  }

  const ciudad = CIUDAD_MAP[ciudadSlug];
  if (!ciudad) {
    return new Response("Ciudad no encontrada", { status: 404 });
  }

  const { results } = await env.DB.prepare(
    "SELECT id, nombre, tipo, ciudad, lat, lon, direccion, codigo_postal, telefono, web, instagram, horario, terraza, musica, fuente, creado_en, descripcion, foto_perfil, fotos, claimed, slug, menu_url, redes, CASE WHEN (google_place_id IS NOT NULL AND google_place_id <> '' AND rating_count <= 5000) THEN rating END AS rating, CASE WHEN (google_place_id IS NOT NULL AND google_place_id <> '' AND rating_count <= 5000) THEN rating_count END AS rating_count, rating_count AS rating_count_bruto, google_place_id, photo_url, price_level, horario_google, descripcion_google, live_music, outdoor_seating, good_for_groups, allows_dogs, photo_source FROM locales WHERE slug = ? AND ciudad = ? AND (fuente IS NULL OR fuente NOT IN ('spam','b2b_pendiente')) LIMIT 1"
  ).bind(slug, ciudad).all();

  if (!results || results.length === 0) {
    const ciudadNombre = ciudad || ciudadSlug;
    const ciudadUrl = `https://tresycuarto.com/locales/${ciudadSlug}`;
    return new Response(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  <title>Local no encontrado | tresycuarto</title>
  <meta name="robots" content="noindex"/>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;900&display=swap" rel="stylesheet"/>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Inter',-apple-system,sans-serif;background:#FFF8EF;color:#1C1917;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2rem}
    nav{position:fixed;top:0;left:0;right:0;display:flex;align-items:center;padding:1rem 1.5rem;border-bottom:1px solid #F5E6D3;background:rgba(255,248,239,0.95);backdrop-filter:blur(8px)}
    .logo{font-weight:900;font-size:1.1rem;color:#1C1917;text-decoration:none}
    .logo span{color:#FB923C}
    .container{max-width:480px;text-align:center;margin-top:4rem}
    .emoji{font-size:4rem;margin-bottom:1rem}
    h1{font-size:1.8rem;font-weight:900;margin-bottom:.75rem}
    p{color:#78716C;line-height:1.6;margin-bottom:1.75rem}
    .btn{display:inline-block;background:#FB923C;color:#fff;border-radius:999px;padding:.65rem 1.5rem;text-decoration:none;font-weight:700;font-size:.9rem}
    .btn:hover{background:#EA7C22}
  </style>
</head>
<body>
  <nav><a href="/" class="logo">tres<span>y</span>cuarto</a></nav>
  <div class="container">
    <div class="emoji">🔍</div>
    <h1>Local no encontrado</h1>
    <p>Este local ya no está disponible o ha cambiado de dirección. Descubre otros locales de tardeo en ${esc(ciudadNombre)}.</p>
    <a href="${ciudadUrl}" class="btn">Ver locales en ${esc(ciudadNombre)} →</a>
  </div>
</body>
</html>`, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  // Si el local tiene dueño registrado, su página de bio (/<slug>) es contenido
  // propio y merece un enlace desde la ficha: es adonde apunta el QR que genera
  // en su panel. Solo se consulta cuando claimed=1 (hoy 5 locales), así que no
  // añade una lectura extra a las ~24.000 fichas normales.
  // Los eventos que publica el dueño salían sólo en su página de bio, no aquí.
  // Son contenido fresco y propio: lo mejor que puede tener una ficha.
  let bioSlug = null;
  let eventos = [];
  if (results[0].claimed === 1) {
    const hoy = new Date().toISOString().slice(0, 10);
    const [ul, ev] = await Promise.all([
      env.DB.prepare("SELECT slug FROM usuario_locales WHERE local_id = ? AND (plan IS NULL OR plan <> 'pendiente') LIMIT 1").bind(results[0].id).all(),
      env.DB.prepare(
        "SELECT titulo, descripcion, fecha, hora_inicio, hora_fin, precio, enlace FROM eventos WHERE local_id = ? AND fecha >= ? ORDER BY fecha ASC LIMIT 5"
      ).bind(results[0].id, hoy).all(),
    ]);
    if (ul.results && ul.results.length) bioSlug = ul.results[0].slug;
    eventos = ev.results || [];
  }

  return new Response(renderLocal(results[0], ciudadSlug, bioSlug, eventos), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

// HEAD devolvía 404 porque sólo se exportaba onRequestGet. Lo usan verificadores de
// enlaces, monitores de disponibilidad y algunos rastreadores: veían la página como
// rota aunque con GET respondiera 200. Se responde con las mismas cabeceras y sin cuerpo.
export async function onRequestHead(context) {
  const r = await onRequestGet(context);
  return new Response(null, { status: r.status, headers: r.headers });
}
