// ESTILO A · Tipografía en movimiento: cada frase es una escena de color de marca; las palabras entran
// con ritmo, la palabra clave se resalta y detrás hay una palabra «fantasma» y un reloj que gira.
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, Cierre, FUENTE, FuenteTag, Grano, Marca, Sonido, T, fraseActiva, inicioFrase, limpia } from "./comun";

const ESCENAS = [
  { fondo: C.tinta, texto: C.crema, acento: C.durazno, fantasma: "VERMÚ", claves: ["alemán"] },
  { fondo: C.durazno, texto: C.tinta, acento: C.crema, fantasma: "AJENJO", claves: ["ajenjo", "wermut"] },
  { fondo: C.crema, texto: C.tinta, acento: C.durazno, fantasma: "1786", claves: ["1786", "turín"] },
  { fondo: C.dorado, texto: C.tinta, acento: C.crema, fantasma: "REY", claves: ["rey", "palacio"] },
  { fondo: C.tinta, texto: C.crema, acento: C.dorado, fantasma: "REUS", claves: ["reus", "fábricas"] },
  { fondo: C.durazno, texto: C.tinta, acento: C.crema, fantasma: "13:00", claves: ["una", "vermú", "hora"] },
];

const Reloj: React.FC<{ color: string }> = ({ color }) => {
  const frame = useCurrentFrame();
  return (
    <svg width={1500} height={1500} viewBox="-100 -100 200 200" style={{ position: "absolute", left: -210, top: 210, opacity: 0.1, transform: `rotate(${frame * 0.35}deg)` }}>
      <circle r="92" fill="none" stroke={color} strokeWidth="2.4" />
      {Array.from({ length: 60 }).map((_, k) => <line key={k} x1="0" y1={k % 5 === 0 ? -92 : -88} x2="0" y2="-84" stroke={color} strokeWidth={k % 5 === 0 ? 3 : 1} transform={`rotate(${k * 6})`} />)}
      <line x1="0" y1="0" x2="0" y2="-62" stroke={color} strokeWidth="4" strokeLinecap="round" />
      <line x1="0" y1="0" x2="48" y2="0" stroke={color} strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
};

export const EstiloA: React.FC<{ voz: string | null; musica: string; volMusica: number }> = ({ voz, musica, volMusica }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  const i = fraseActiva(t); const f = T.frases[i]; const e = ESCENAS[i]; const prev = ESCENAS[Math.max(0, i - 1)];
  const ini = inicioFrase(i);
  const off = i === 0 ? 0.25 : 0;   // el gancho arranca en el primer fotograma (también es la portada)
  const onda = i === 0 ? 1 : interpolate(t, [ini, ini + 0.45], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const radio = interpolate(onda, [0, 1], [0, 1900]);
  const n = f.palabras.length; const tam = n <= 8 ? 168 : n <= 12 ? 138 : 118;
  const salida = interpolate(t, [f.inicio + f.dur + 0.04, f.inicio + f.dur + 0.3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: prev.fondo, fontFamily: FUENTE, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: e.fondo, clipPath: `circle(${radio}px at 50% 52%)` }}>
        <Reloj color={e.texto} />
        <div style={{ position: "absolute", left: -40, right: -40, top: 720, textAlign: "center", fontSize: 470, fontWeight: 900, letterSpacing: "-0.06em", color: e.texto, opacity: 0.085, transform: "rotate(-7deg)", whiteSpace: "nowrap", lineHeight: 1 }}>{e.fantasma}</div>
        <div style={{ position: "absolute", left: 70, right: 70, top: 430, height: 900, display: "flex", flexWrap: "wrap", alignContent: "center", justifyContent: "center", gap: "6px 26px", opacity: 1 - salida, transform: `translateY(${-salida * 60}px)` }}>
          {f.palabras.map((p: any, k: number) => {
            const clave = e.claves.includes(limpia(p.w));
            const s = spring({ frame: frame - (p.ini - 0.04 - off) * fps, fps, config: { damping: 11, stiffness: 190, mass: 0.7 } });
            const visible = frame >= (p.ini - 0.04 - off) * fps;
            return (
              <span key={k} style={{ fontSize: clave ? tam * 1.22 : tam, fontWeight: 900, letterSpacing: "-0.055em", lineHeight: 0.98, color: clave ? e.acento : e.texto,
                textShadow: clave && e.acento === C.crema ? `0 7px 0 ${C.tinta}` : undefined, display: "inline-block",
                opacity: visible ? 1 : 0, transform: `translateY(${(1 - s) * 70}px) scale(${0.55 + 0.45 * s}) rotate(${(1 - s) * (k % 2 ? 6 : -6)}deg)` }}>{p.w}</span>
            );
          })}
        </div>
        <FuenteTag top={1530} color={e.texto} />
        <div style={{ position: "absolute", top: 120, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: 0.9 }}><Marca size={58} color={e.texto} acento={e.fondo === C.durazno ? C.crema : e.fondo === C.dorado ? C.tinta : C.durazno} /></div>
        <Grano opacidad={e.fondo === C.crema ? 0.07 : 0.17} />
      </AbsoluteFill>
      <Cierre fondo={C.tinta} texto={C.crema} marca={C.crema} />
      <Sonido voz={voz} musica={musica} volMusica={volMusica} />
    </AbsoluteFill>
  );
};
