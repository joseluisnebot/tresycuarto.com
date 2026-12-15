#!/usr/bin/env python3
"""Descarga imágenes de dominio público de Commons (ver buscar_imagenes_commons.py) a public/img/ y
anota la atribución en public/img/atribuciones.json. Uso: python3 tools/descargar_imagenes.py "consulta" prefijo n"""
import sys, os, json, time, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from buscar_imagenes_commons import buscar, UA
def descargar(consulta, prefijo, n):
    for intento in range(6):
        try:
            res = buscar(consulta, n); break
        except Exception as e:
            print("  Commons ocupado, reintento…", str(e)[:60]); time.sleep(8 * (intento + 1)); res = []
    ruta = "public/img/atribuciones.json"
    fichas = json.load(open(ruta)) if os.path.exists(ruta) else []
    for i, r in enumerate(res, 1):
        nombre = f"{prefijo}{i}.jpg"
        req = urllib.request.Request(r["url"], headers=UA)
        open(f"public/img/{nombre}", "wb").write(urllib.request.urlopen(req, timeout=60).read())
        fichas = [f for f in fichas if f["archivo"] != nombre] + [{"archivo": nombre, **{k: r[k] for k in ("titulo", "autor", "licencia", "pagina")}}]
        print(f"  ✓ {nombre}: {r['titulo'][:60]} | {r['licencia']} | {r['autor'][:30]}")
    json.dump(fichas, open(ruta, "w"), ensure_ascii=False, indent=1)
if __name__ == "__main__":
    descargar(sys.argv[1], sys.argv[2], int(sys.argv[3]))
