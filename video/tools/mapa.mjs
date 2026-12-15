// Proyecta el mapa de países (Natural Earth, dominio público) a trazados SVG para el estilo C.
// Uso: node tools/mapa.mjs  → escribe src/mapa.json (países en un recuadro de 1080×1000 y puntos de las ciudades)
import fs from "node:fs";
import { geoMercator, geoPath } from "d3-geo";
const geo = JSON.parse(fs.readFileSync("assets/descargas/countries.geo.json", "utf8"));
const W = 1080, H = 1500;
const marco = { type: "MultiPoint", coordinates: [[-9.8, 35.4], [16.5, 54.6]] };   // esquinas del recuadro (un polígono con el sentido invertido encajaba el globo entero)
const proy = geoMercator().fitExtent([[0, 0], [W, H]], marco);
const path = geoPath(proy);
const pais = geo.features.filter(f => ["ESP", "FRA", "ITA", "PRT", "AND", "CHE", "DEU", "AUT", "MAR", "DZA", "TUN", "SVN", "HRV", "BEL", "NLD", "LUX", "CZE", "POL", "DNK", "GBR", "IRL", "HUN", "BIH", "SRB", "MCO"].includes(f.id)).map(f => ({ id: f.id, d: path(f) }));
const pt = (lon, lat) => proy([lon, lat]).map(v => Math.round(v));
fs.writeFileSync("src/mapa.json", JSON.stringify({ W, H, paises: pais, turin: pt(7.686, 45.070), reus: pt(1.107, 41.156), madrid: pt(-3.703, 40.417), alemania: pt(10.3, 51.1) }));
console.log("países:", pais.map(p => p.id).join(","), "| turín", pt(7.686, 45.07), "reus", pt(1.107, 41.156));
