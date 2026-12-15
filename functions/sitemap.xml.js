// Sitemap — solo páginas reales con contenido indexable.
// - Páginas estáticas + ciudades (siempre)
// - Páginas de intención (alto CTR): /tardeo, /terrazas, /rutas
// - Fichas de locales enriquecidos: slug + rating > 0 + photo_url (URLs limpias)
// NUNCA incluir: osm_node_* directos
import { conCache } from "./_seguridad.js";
import { ciudadesConEdicion } from "./_plan_finde.js";
import CITIES from "../data/cities.json";
import RUTAS from "../data/rutas.json";
import TERRAZAS from "../data/terrazas-por-ciudad.json";
import { RANKING } from "./_ranking_whitelist.js";

// Mismos tipos que genera app/tardeo/[query]/generateStaticParams
const TIPOS_TARDEO = ["bares", "pubs", "cafeterias", "terrazas", "tardeo", "planes-tarde", "terraza-tarde"];

const CIUDAD_SLUGS = [
  "albacete","alcala-de-henares","algeciras","almeria","altea","arona","avila",
  "badajoz","barakaldo","barcelona","benidorm","bilbao","burgos","caceres","cadiz",
  "cartagena","ciudad-real","cordoba","cuenca","cullera","denia","getafe","girona",
  "granada","guadalajara","huelva","huesca","jaen","jerez-de-la-frontera","la-coruna",
  "las-palmas","leganes","leon","lleida","logrono","lorca","lugo","madrid","malaga",
  "mostoles","murcia","oviedo","palencia","palma","pamplona","pontevedra","salamanca",
  "san-sebastian","santa-cruz-de-tenerife","santa-pola","santander","segovia","sevilla",
  "soria","tarragona","teruel","toledo","torrevieja","valencia","valladolid","vinaros",
  "vitoria","zamora","zaragoza",
  "alicante","vigo","gijon","hospitalet-de-llobregat","badalona","elche",
  "sabadell","terrassa","alcorcon","fuenlabrada","mataro","reus","manresa","castello-de-la-plana",
  "gandia","torrent","orihuela","alcoy","merida","molina-de-segura","velez-malaga","linares"
];

const CIUDAD_TO_SLUG = {
  "Albacete":"albacete","Alcalá de Henares":"alcala-de-henares","Algeciras":"algeciras",
  "Almería":"almeria","Altea":"altea","Arona":"arona","Ávila":"avila",
  "Badajoz":"badajoz","Barakaldo":"barakaldo","Barcelona":"barcelona","Benidorm":"benidorm",
  "Bilbao":"bilbao","Burgos":"burgos","Cáceres":"caceres","Cádiz":"cadiz",
  "Cartagena":"cartagena","Ciudad Real":"ciudad-real","Córdoba":"cordoba","Cuenca":"cuenca",
  "Cullera":"cullera","Dénia":"denia","Getafe":"getafe","Girona":"girona",
  "Granada":"granada","Guadalajara":"guadalajara","Huelva":"huelva","Huesca":"huesca",
  "Jaén":"jaen","Jerez de la Frontera":"jerez-de-la-frontera","La Coruña":"la-coruna",
  "Las Palmas":"las-palmas","Leganés":"leganes","León":"leon","Lleida":"lleida",
  "Logroño":"logrono","Lorca":"lorca","Lugo":"lugo","Madrid":"madrid","Málaga":"malaga",
  "Móstoles":"mostoles","Murcia":"murcia","Oviedo":"oviedo","Palencia":"palencia",
  "Palma":"palma","Pamplona":"pamplona","Pontevedra":"pontevedra","Salamanca":"salamanca",
  "San Sebastián":"san-sebastian","Santa Cruz de Tenerife":"santa-cruz-de-tenerife",
  "Santa Pola":"santa-pola","Santander":"santander","Segovia":"segovia","Sevilla":"sevilla",
  "Soria":"soria","Tarragona":"tarragona","Teruel":"teruel","Toledo":"toledo",
  "Torrevieja":"torrevieja","Valencia":"valencia","Valladolid":"valladolid",
  "Vinaròs":"vinaros","Vitoria":"vitoria","Zamora":"zamora","Zaragoza":"zaragoza",
  "Alicante":"alicante","Vigo":"vigo","Gijón":"gijon",
  "Hospitalet de Llobregat":"hospitalet-de-llobregat","Badalona":"badalona","Elche":"elche",
  "Sabadell":"sabadell","Terrassa":"terrassa","Alcorcón":"alcorcon","Fuenlabrada":"fuenlabrada",
  "Mataró":"mataro","Reus":"reus","Manresa":"manresa","Castelló de la Plana":"castello-de-la-plana",
  "Gandia":"gandia","Torrent":"torrent","Orihuela":"orihuela","Alcoy":"alcoy",
  "Mérida":"merida","Molina de Segura":"molina-de-segura","Vélez-Málaga":"velez-malaga","Linares":"linares",
};

async function generar(context) {
  const { env } = context;
  const hoy = new Date().toISOString().split("T")[0];

  // Fichas de locales enriquecidos con URL limpia
  const { results: locales } = await env.DB.prepare(
    `SELECT ciudad, slug FROM locales
     WHERE slug IS NOT NULL AND slug != ''
       AND fuente NOT IN ('demo','spam','b2b_pendiente')
       AND rating_count >= 20
     ORDER BY ciudad, slug`
  ).all();

  // Fichas de locales con DUEÑO REGISTRADO que además tienen descripción propia y
  // foto. Mismas tres condiciones que usa la ficha para no ponerse `noindex`
  // (ver functions/locales/[ciudad]/[slug].js): si no coincidieran, el sitemap
  // estaría ofreciendo a Google páginas que luego le dicen que no las indexe.
  const { results: deDuenos } = await env.DB.prepare(
    `SELECT l.ciudad, l.slug FROM locales l
       JOIN usuario_locales ul ON ul.local_id = l.id AND (ul.plan IS NULL OR ul.plan <> 'pendiente')
      WHERE l.slug IS NOT NULL AND l.slug != ''
        AND l.fuente NOT IN ('demo','spam','b2b_pendiente')
        AND l.descripcion IS NOT NULL AND l.descripcion != ''
        AND (l.foto_perfil IS NOT NULL OR l.photo_url IS NOT NULL)`
  ).all();

  // Fichas con >=20 reseñas + las que reciben tráfico (lista blanca) + las de
  // propietarios, sin duplicar
  const pathsFichas = new Set(
    locales
      .filter(l => CIUDAD_TO_SLUG[l.ciudad])
      .map(l => `/locales/${CIUDAD_TO_SLUG[l.ciudad]}/${l.slug}`)
  );
  for (const p of RANKING) pathsFichas.add(p);
  for (const l of deDuenos) {
    if (CIUDAD_TO_SLUG[l.ciudad]) pathsFichas.add(`/locales/${CIUDAD_TO_SLUG[l.ciudad]}/${l.slug}`);
  }

  const urlsLocales = [...pathsFichas].map(p =>
    `<url><loc>https://tresycuarto.com${p}</loc><changefreq>monthly</changefreq><priority>0.6</priority><lastmod>${hoy}</lastmod></url>`
  );

  // Páginas de intención (las que mejor convierten en Search Console)
  const urlsTardeo = CITIES.flatMap(c =>
    TIPOS_TARDEO.map(t =>
      `<url><loc>https://tresycuarto.com/tardeo/${t}-en-${c.slug}/</loc><changefreq>weekly</changefreq><priority>0.7</priority><lastmod>${hoy}</lastmod></url>`
    )
  );
  const urlsTerrazas = Object.keys(TERRAZAS).map(slug =>
    `<url><loc>https://tresycuarto.com/terrazas/${slug}/</loc><changefreq>weekly</changefreq><priority>0.7</priority><lastmod>${hoy}</lastmod></url>`
  );
  const urlsRutas = RUTAS.map(r =>
    `<url><loc>https://tresycuarto.com/rutas/${r.slug}/</loc><changefreq>monthly</changefreq><priority>0.7</priority><lastmod>${hoy}</lastmod></url>`
  );

  // Plan del finde: solo las ciudades que ESTA semana tienen edición real (≥2 eventos). Cambia cada
  // semana; una ciudad sin edición sale del sitemap y su página pasa a noindex.
  let urlsPlan = [];
  try {
    const { ciudades } = await ciudadesConEdicion(env);
    if (ciudades.length) {
      urlsPlan = [`<url><loc>https://tresycuarto.com/plan-del-finde</loc><changefreq>daily</changefreq><priority>0.6</priority><lastmod>${hoy}</lastmod></url>`,
        ...ciudades.map(c => `<url><loc>https://tresycuarto.com/plan-del-finde/${c.slug}</loc><changefreq>daily</changefreq><priority>0.6</priority><lastmod>${hoy}</lastmod></url>`)];
    }
  } catch { /* si falla la consulta, el sitemap sale sin ellas */ }

  const urls = [
    `<url><loc>https://tresycuarto.com/</loc><changefreq>weekly</changefreq><priority>1.0</priority><lastmod>${hoy}</lastmod></url>`,
    `<url><loc>https://tresycuarto.com/eventos</loc><changefreq>daily</changefreq><priority>0.7</priority><lastmod>${hoy}</lastmod></url>`,
    `<url><loc>https://tresycuarto.com/faq</loc><changefreq>monthly</changefreq><priority>0.5</priority><lastmod>${hoy}</lastmod></url>`,
    `<url><loc>https://tresycuarto.com/privacidad</loc><changefreq>monthly</changefreq><priority>0.3</priority><lastmod>${hoy}</lastmod></url>`,
    ...CIUDAD_SLUGS.map(slug =>
      `<url><loc>https://tresycuarto.com/locales/${slug}</loc><changefreq>daily</changefreq><priority>0.8</priority><lastmod>${hoy}</lastmod></url>`
    ),
    ...urlsPlan,
    ...urlsTardeo,
    ...urlsTerrazas,
    ...urlsRutas,
    ...urlsLocales,
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${urls.join("\n  ")}
</urlset>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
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

export async function onRequestGet(context) {
  return conCache(context, 3600, generar, "2");
}
