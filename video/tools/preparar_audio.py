#!/usr/bin/env python3
"""Prepara el audio y los tiempos de un vídeo (plantilla reutilizable).

Uso:  /root/tts-venv/bin/python tools/preparar_audio.py guion.json
Hace:
  1. Voz por frases con Kokoro (modelo abierto, en CPU) y la coloca en una pista con los huecos.
  2. Tiempos palabra a palabra para los subtítulos (reparto por nº de letras dentro de cada frase).
  3. Música original sintetizada (numpy): sin derechos de terceros. Tres variantes (a, b, c).
  4. Escribe src/timeline.json, que usan las composiciones de Remotion.
Entorno: /root/tts-venv (kokoro-onnx, soundfile) y modelos en /root/tts-models.
"""
import json, sys, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

FPS = 30
HUECO = 0.35        # s entre frases
INICIO = 0.25       # s antes de la primera frase
CIERRE = 3.0        # s de cierre tras la última frase
VOCES = {"dora": "ef_dora", "alex": "em_alex"}
SR_M = 44100

def recortar(s, umbral=0.012):
    idx = np.where(np.abs(s) > umbral)[0]
    return s[idx[0]: idx[-1] + 1] if len(idx) else s

def voz_y_tiempos(guion):
    k = Kokoro("/root/tts-models/kokoro-v1.0.onnx", "/root/tts-models/voices-v1.0.bin")
    pistas, tiempos = {}, []
    for nombre, voz in VOCES.items():
        frases = [recortar(k.create(f["texto"], voice=voz, speed=1.0, lang="es")[0]) for f in guion["frases"]]
        t, pos = INICIO, []
        for s in frases:
            pos.append(t); t += len(s) / 24000 + HUECO
        total = t - HUECO + CIERRE
        pista = np.zeros(int(total * 24000), dtype=np.float32)
        for s, p in zip(frases, pos):
            pista[int(p * 24000): int(p * 24000) + len(s)] = s
        sf.write(f"public/audio/voz_{nombre}.wav", pista, 24000)
        if nombre == "dora":   # los tiempos salen de esta voz (la otra dura casi lo mismo)
            for f, s, p in zip(guion["frases"], frases, pos):
                d = len(s) / 24000
                palabras = f["texto"].split()
                pesos = np.array([len(w.strip(".,;:¿?¡!")) + 1.5 for w in palabras], dtype=float)
                cortes = np.concatenate([[0], np.cumsum(pesos) / pesos.sum()]) * d
                tiempos.append({"id": f["id"], "texto": f["texto"], "fuente": f.get("fuente"), "inicio": round(p, 3), "dur": round(d, 3),
                                "palabras": [{"w": w, "ini": round(p + cortes[i], 3), "fin": round(p + cortes[i + 1], 3)} for i, w in enumerate(palabras)]})
            dur_total = total
    return tiempos, dur_total

def nota(n): return 440 * 2 ** ((n - 69) / 12)

def musica(bpm, dur, estilo, semilla=7):
    rng = np.random.default_rng(semilla)
    n = int(dur * SR_M); out = np.zeros(n, dtype=np.float32); beat = 60 / bpm
    acordes = [([50, 53, 57, 60, 64], 38), ([55, 59, 62, 65, 53], 43), ([48, 52, 55, 59, 62], 36), ([45, 49, 52, 55, 59], 33)]  # Dm9 G7 Cmaj7 A7 (aperitivo, jazz suave)
    def tono(f, d, tipo="rhodes", amp=0.2):
        t = np.arange(int(d * SR_M)) / SR_M
        if tipo == "bajo":
            s = np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t); env = np.exp(-t * 5.0)
        else:
            s = sum(np.sin(2 * np.pi * f * k * t) / k ** 1.7 for k in range(1, 7)) * (1 + 0.08 * np.sin(2 * np.pi * 5 * t)); env = np.exp(-t * 2.6)
        env[: int(0.006 * SR_M)] *= np.linspace(0, 1, int(0.006 * SR_M))
        return (s * env * amp).astype(np.float32)
    def poner(x, tiempo):
        i = int(tiempo * SR_M)
        if i < n: out[i: i + len(x)] += x[: n - i]
    def golpe(tipo, tiempo, amp=0.5):
        d = 0.25 if tipo == "bombo" else 0.12; t = np.arange(int(d * SR_M)) / SR_M
        if tipo == "bombo":
            x = np.sin(2 * np.pi * (45 + 90 * np.exp(-t * 30)) * t) * np.exp(-t * 14)
        else:
            x = rng.standard_normal(len(t)) * np.exp(-t * (28 if tipo == "caja" else 70)); x = np.diff(x, prepend=0) if tipo == "hat" else x
        poner((x * amp).astype(np.float32), tiempo)
    compases = int(dur / (4 * beat)) + 1
    for c in range(compases):
        notas, raiz = acordes[c % 4]; t0 = c * 4 * beat
        golpes = {"a": [0, 1.5, 2.5, 3.5], "b": [0, 2.5], "c": [0, 1, 2, 3]}[estilo]
        for g, b in enumerate(golpes):
            for j, nn in enumerate(notas):
                if estilo == "c" and j != g % len(notas): continue   # arpegio
                poner(tono(nota(nn), beat * (2.5 if estilo == "b" else 1.2), amp=0.10 if estilo != "c" else 0.16), t0 + b * beat + j * (0.012 if estilo != "c" else 0))
        for b in range(4): poner(tono(nota(raiz), beat * 0.9, "bajo", 0.32), t0 + b * beat)
        for b in range(8):
            sw = 0.16 * beat if b % 2 else 0
            golpe("hat", t0 + b * beat / 2 + sw, 0.10 if estilo != "a" else 0.16)
        if estilo != "b":
            for b in (0, 2): golpe("bombo", t0 + b * beat, 0.5)
            for b in (1, 3): golpe("caja", t0 + b * beat, 0.22)
    ruido = rng.standard_normal(n).astype(np.float32) * 0.004; out += ruido   # crepitar de vinilo
    # paso bajo suave y un eco corto = sala
    k = np.exp(-np.arange(400) / 90.0); k /= k.sum(); out = np.convolve(out, k, mode="same").astype(np.float32)
    eco = np.zeros_like(out); d = int(0.19 * SR_M); eco[d:] = out[:-d] * 0.28; out += eco
    fade = int(0.8 * SR_M); out[:fade] *= np.linspace(0, 1, fade); out[-fade * 2:] *= np.linspace(1, 0, fade * 2)
    return (out / np.max(np.abs(out)) * 0.8).astype(np.float32)

if __name__ == "__main__":
    guion = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "guion.json"))
    tiempos, dur = voz_y_tiempos(guion)
    for est, bpm in (("a", 112), ("b", 84), ("c", 96)):
        sf.write(f"public/audio/musica_{est}.wav", musica(bpm, dur + 0.5, est), SR_M)
    json.dump({"fps": FPS, "duracion": round(dur, 3), "frames": int(round(dur * FPS)), "cierre": guion["cierre"], "tema": guion["tema"],
               "cierre_inicio": round(tiempos[-1]["inicio"] + tiempos[-1]["dur"] + 0.6, 3), "frases": tiempos},
              open("src/timeline.json", "w"), ensure_ascii=False, indent=1)
    print(f"duración total {dur:.1f}s = {int(round(dur*FPS))} fotogramas; frases: {[(t['id'], t['inicio'], t['dur']) for t in tiempos]}")
