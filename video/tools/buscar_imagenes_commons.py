#!/usr/bin/env python3
"""Busca imágenes en Wikimedia Commons y se queda SOLO con las de dominio público / CC0 (filtro por la
licencia que declara Commons). Guarda la ficha de cada una (autor, licencia, URL de la página) para la
atribución. Uso: python3 tools/buscar_imagenes_commons.py "consulta" [n]"""
import sys, json, re, urllib.parse, urllib.request
UA = {"User-Agent": "tresycuarto-video/0.1 (hola@tresycuarto.com) prototipos de vídeo"}
LIC_OK = re.compile(r"^(public domain|pd[- ]|cc0|cc[- ]zero)", re.I)
def api(**p):
    p.update(format="json"); r = urllib.request.Request("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(p), headers=UA)
    d = json.load(urllib.request.urlopen(r, timeout=30))
    if "error" in d:   # p. ej. cirrussearch-too-busy-error: Commons satura a ratos; el llamador reintenta
        raise RuntimeError(d["error"].get("code", "error de la API"))
    return d
def buscar(q, n=6):
    d = api(action="query", generator="search", gsrsearch=q, gsrnamespace=6, gsrlimit=30, prop="imageinfo",
            iiprop="url|size|mime|extmetadata", iiurlwidth=1600)
    out = []
    for pg in sorted((d.get("query", {}).get("pages", {})).values(), key=lambda x: x.get("index", 0)):
        ii = (pg.get("imageinfo") or [{}])[0]; md = ii.get("extmetadata", {})
        lic = md.get("LicenseShortName", {}).get("value", "")
        if not LIC_OK.match(lic) or ii.get("mime") not in ("image/jpeg", "image/png") or ii.get("width", 0) < 900: continue
        out.append({"titulo": pg["title"], "licencia": lic, "autor": re.sub("<[^>]+>", "", md.get("Artist", {}).get("value", ""))[:90],
                    "pagina": ii.get("descriptionurl"), "url": ii.get("thumburl") or ii.get("url"), "ancho": ii.get("width"), "alto": ii.get("height")})
        if len(out) >= n: break
    return out
if __name__ == "__main__":
    for r in buscar(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 6):
        print(json.dumps(r, ensure_ascii=False))
