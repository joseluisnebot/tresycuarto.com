// Piezas comunes de las plantillas de vídeo de tresycuarto: marca, subtítulos palabra a palabra, cierre.
import React from "react";
import { AbsoluteFill, Audio, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont } from "@remotion/fonts";
import timeline from "./timeline.json";

loadFont({ family: "Inter", url: staticFile("fuentes/inter-latin-wght-normal.woff2"), weight: "100 900" });

export const T: any = timeline;
export const C = { crema: "#FFF8EF", durazno: "#FB923C", dorado: "#F59E0B", tinta: "#1C1917", gris: "#78716C", borde: "#F5E6D3", papel: "#F1E4CB" };
export const FUENTE = "Inter, system-ui, sans-serif";

export const limpia = (w: string) => w.replace(/[.,;:¿?¡!«»]/g, "").toLowerCase();

/** Índice de la frase activa (la primera desde el fotograma 0, para que el gancho se vea desde el inicio). */
export function fraseActiva(t: number): number {
  let idx = 0;
  T.frases.forEach((f: any, i: number) => { if (t >= f.inicio - 0.2) idx = i; });
  return idx;
}
export const finFrase = (i: number) => T.frases[i].inicio + T.frases[i].dur;
export const inicioFrase = (i: number) => (i === 0 ? 0 : T.frases[i].inicio - 0.2);

// `acento`: color de la «y». Sobre fondo naranja hay que cambiarlo, o desaparece.
export const Marca: React.FC<{ size: number; color?: string; acento?: string }> = ({ size, color = C.tinta, acento = C.durazno }) => (
  <div style={{ fontFamily: FUENTE, fontWeight: 900, fontSize: size, letterSpacing: "-0.04em", color, lineHeight: 1 }}>
    tres<span style={{ color: acento }}>y</span>cuarto
  </div>
);

export const Grano: React.FC<{ opacidad?: number; mezcla?: any }> = ({ opacidad = 0.16, mezcla = "multiply" }) => (
  <AbsoluteFill style={{ backgroundImage: `url(${staticFile("img/grano.png")})`, backgroundSize: "540px 960px", opacity: opacidad, mixBlendMode: mezcla, pointerEvents: "none" }} />
);

/** Subtítulos palabra a palabra (karaoke): se ven toda la frase, la palabra que suena resaltada y las que faltan atenuadas. */
export const Subtitulos: React.FC<{ top: number; oscuro?: boolean; ancho?: number; tarjeta?: boolean }> = ({ top, oscuro = true, ancho = 940, tarjeta = false }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  const i = fraseActiva(t); const f = T.frases[i];
  const n = f.palabras.length; const size = n <= 8 ? 88 : n <= 12 ? 78 : n <= 16 ? 70 : 60;
  const entra = spring({ frame: frame - Math.max(0, inicioFrase(i)) * fps, fps, config: { damping: 18, stiffness: 160 } });
  const sale = interpolate(t, [finFrase(i) + 0.05, finFrase(i) + 0.3], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const vis = i === T.frases.length - 1 && t > T.cierre_inicio - 0.2 ? 0 : Math.min(entra, sale);
  return (
    <div style={{ position: "absolute", left: (1080 - ancho) / 2, top, width: ancho, boxSizing: "border-box", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "6px 16px", opacity: vis, transform: `translateY(${(1 - entra) * 30}px)`, fontFamily: FUENTE,
      ...(tarjeta ? { background: C.tinta, borderRadius: 44, padding: "30px 22px", boxShadow: "0 18px 50px rgba(28,25,23,.35)" } : {}) }}>
      {f.palabras.map((p: any, k: number) => {
        const activa = t >= p.ini && t < p.fin, dicha = t >= p.ini;   // una sola palabra resaltada a la vez
        return (
          <span key={k} style={{ fontSize: size, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.18, padding: "0 14px", borderRadius: 18,
            color: activa ? C.tinta : oscuro ? C.crema : C.tinta, background: activa ? C.durazno : "transparent",
            opacity: dicha ? 1 : 0.38, transform: activa ? "scale(1.07)" : "scale(1)", textShadow: oscuro && !activa ? "0 4px 24px rgba(0,0,0,.45)" : "none" }}>{p.w}</span>
        );
      })}
    </div>
  );
};

export const FuenteTag: React.FC<{ top?: number; color?: string }> = ({ top = 1560, color = C.gris }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps; const i = fraseActiva(t); const f = T.frases[i];
  const o = f.fuente ? interpolate(t, [f.inicio, f.inicio + 0.4, finFrase(i), finFrase(i) + 0.3], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
  return <div style={{ position: "absolute", top, left: 70, right: 70, textAlign: "center", fontFamily: FUENTE, fontSize: 31, fontWeight: 600, letterSpacing: "0.04em", color, opacity: o }}>Fuente: {f.fuente}</div>;
};

/** Cierre sutil: marca y llamada a la acción, los últimos segundos. */
export const Cierre: React.FC<{ fondo: string; texto: string; marca: string }> = ({ fondo, texto, marca }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  const s = spring({ frame: frame - T.cierre_inicio * fps, fps, config: { damping: 16, stiffness: 120 } });
  if (t < T.cierre_inicio - 0.3) return null;
  return (
    <AbsoluteFill style={{ background: fondo, opacity: interpolate(t, [T.cierre_inicio - 0.3, T.cierre_inicio + 0.2], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 44 }}>
      <div style={{ transform: `scale(${0.8 + 0.2 * s})`, opacity: s }}><Marca size={178} color={marca} /></div>
      <div style={{ fontFamily: FUENTE, fontWeight: 600, fontSize: 52, color: texto, opacity: s, textAlign: "center", lineHeight: 1.3, letterSpacing: "-0.01em", padding: "0 90px" }}>{T.cierre.split(" · ").map((l: string, k: number) => <div key={k} style={{ opacity: k === 0 ? 1 : 0.8 }}>{l}</div>)}</div>
    </AbsoluteFill>
  );
};

export const Sonido: React.FC<{ voz: string | null; musica: string; volMusica: number }> = ({ voz, musica, volMusica }) => (
  <>
    {voz ? <Audio src={staticFile(`audio/${voz}`)} volume={1} /> : null}
    <Audio src={staticFile(`audio/${musica}`)} volume={volMusica} />
  </>
);

export const ImgPublica: React.FC<{ src: string; style?: React.CSSProperties }> = ({ src, style }) => <Img src={staticFile(`img/${src}`)} style={style} />;
