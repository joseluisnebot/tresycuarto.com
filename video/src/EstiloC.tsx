// ESTILO C · Mapa y cronología animados: la cámara viaja por Europa (Alemania → Turín → Reus), una línea de
// tiempo marca 1786 · siglos XIX–XX · 13:00, y al final un reloj da la hora del vermú.
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, Cierre, FUENTE, FuenteTag, Grano, Marca, Sonido, Subtitulos, T, fraseActiva, inicioFrase } from "./comun";
import mapa from "./mapa.json";

const P: any = mapa;
const resaltado: Record<number, string[]> = { 0: ["DEU"], 1: ["DEU"], 2: ["ITA"], 3: ["ITA"], 4: ["ESP"], 5: ["ESP"] };
// Cámara por escena: punto del mapa (en coordenadas del mapa) y zoom
const CAMARA = [
  { c: P.alemania, z: 1.45 }, { c: P.alemania, z: 1.7 }, { c: P.turin, z: 2.2 }, { c: P.turin, z: 2.8 },
  { c: [(P.turin[0] + P.reus[0]) / 2, (P.turin[1] + P.reus[1]) / 2], z: 2.05 }, { c: [P.madrid[0] + 120, P.madrid[1] - 40], z: 1.25 },
];
const AREA = { w: 1080, h: 1000, top: 215 };
const ease = (x: number) => x * x * (3 - 2 * x);

export const EstiloC: React.FC<{ voz: string | null; musica: string; volMusica: number }> = ({ voz, musica, volMusica }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  const i = fraseActiva(t); const f = T.frases[i]; const ini = Math.max(0, inicioFrase(i));
  // cámara: interpolación suave entre la escena anterior y la actual (0,9 s)
  const k = i === 0 ? 1 : ease(interpolate(t, [ini, ini + 0.9], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const a = CAMARA[Math.max(0, i - 1)], b = CAMARA[i];
  const cx = a.c[0] + (b.c[0] - a.c[0]) * k, cy = a.c[1] + (b.c[1] - a.c[1]) * k, z = a.z + (b.z - a.z) * k;
  const tx = AREA.w / 2 - cx * z, ty = 400 - cy * z;   // el punto de mira queda en la parte alta: abajo van los subtítulos
  const pulso = 1 + 0.25 * Math.sin(frame / 5);
  const rutaP = interpolate(t, [T.frases[4].inicio + 0.3, T.frases[4].inicio + 2.4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const arco = `M ${P.turin[0]} ${P.turin[1]} Q ${(P.turin[0] + P.reus[0]) / 2 + 30} ${Math.min(P.turin[1], P.reus[1]) - 70} ${P.reus[0]} ${P.reus[1]}`;
  const etiqueta = (x: number, y: number, txt: string, sub?: string) => (
    <g transform={`translate(${x} ${y})`}><text x="0" y={-26 / z} fontFamily={FUENTE} fontWeight="900" fontSize={58 / z} fill={C.crema} textAnchor="middle" stroke={C.tinta} strokeWidth={9 / z} paintOrder="stroke">{txt}</text>
      {sub ? <text x="0" y={22 / z} fontFamily={FUENTE} fontWeight="700" fontSize={34 / z} fill={C.durazno} textAnchor="middle" stroke={C.tinta} strokeWidth={7 / z} paintOrder="stroke">{sub}</text> : null}</g>);
  // línea de tiempo (abajo): 1786 · XIX–XX · 13:00
  const hitos = [{ x: 190, txt: "1786", sub: "Turín" }, { x: 540, txt: "XIX–XX", sub: "Reus" }, { x: 890, txt: "13:00", sub: "la hora" }];
  const marca = i < 2 ? 90 : i < 4 ? 190 : i === 4 ? 540 : 890;
  const dot = marca; // posición objetivo; se desliza con k
  const dotPrev = i < 2 ? 90 : i < 4 ? (i === 2 ? 90 : 190) : i === 4 ? 190 : 540;
  const dotX = dotPrev + (dot - dotPrev) * k;
  const reloj = i === 5;
  const horaria = interpolate(ease(interpolate(t, [T.frases[5].inicio + 2.4, T.frases[5].inicio + 4.6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })), [0, 1], [0, 30]);
  return (
    <AbsoluteFill style={{ background: C.tinta, fontFamily: FUENTE, overflow: "hidden" }}>
      <div style={{ position: "absolute", top: 110, left: 0, right: 0, display: "flex", justifyContent: "center" }}><Marca size={58} color={C.crema} /></div>
      <div style={{ position: "absolute", left: 0, top: AREA.top, width: AREA.w, height: AREA.h, overflow: "hidden", background: "radial-gradient(circle at 50% 50%, #2A2420 0%, #1C1917 70%)" }}>
        <svg width={AREA.w} height={AREA.h} style={{ position: "absolute", left: 0, top: 0, opacity: reloj ? 0.4 : 1, transition: "none" }}>
          <g transform={`translate(${tx} ${ty}) scale(${z})`}>
            {P.paises.map((p: any) => {
              const on = resaltado[i].includes(p.id);
              return <path key={p.id} d={p.d} fill={on ? C.durazno : "#2D2723"} fillOpacity={on ? 0.9 : 1} stroke={on ? C.crema : "#51473F"} strokeWidth={(on ? 2.2 : 1.2) / z} strokeLinejoin="round" />;
            })}
            {i >= 4 && (
              <path d={arco} pathLength={1} fill="none" stroke={C.dorado} strokeWidth={5 / z} strokeDasharray="1" strokeDashoffset={1 - rutaP} strokeLinecap="round" />
            )}
            {(i === 2 || i === 3 || i >= 4) && (<g><circle cx={P.turin[0]} cy={P.turin[1]} r={(26 * pulso) / z} fill={C.durazno} opacity={0.35} /><circle cx={P.turin[0]} cy={P.turin[1]} r={11 / z} fill={C.crema} stroke={C.tinta} strokeWidth={4 / z} /></g>)}
            {i >= 4 && (<g><circle cx={P.reus[0]} cy={P.reus[1]} r={(26 * pulso * rutaP) / z} fill={C.durazno} opacity={0.35} /><circle cx={P.reus[0]} cy={P.reus[1]} r={(11 * rutaP) / z} fill={C.crema} stroke={C.tinta} strokeWidth={4 / z} /></g>)}
            {i <= 1 && etiqueta(P.alemania[0], P.alemania[1], i === 0 ? "Wermut" : "= ajenjo", i === 0 ? "palabra alemana" : "planta amarga")}
            {(i === 2 || i === 3) && etiqueta(P.turin[0] + 6 / z, P.turin[1] - 20 / z, i === 2 ? "TURÍN · 1786" : "Casa real", i === 2 ? "Carpano" : "Vittorio Amedeo III")}
            {i === 4 && rutaP > 0.6 && etiqueta(P.reus[0] - 10 / z, P.reus[1] + 90 / z, "REUS", "siglos XIX–XX")}
          </g>
        </svg>
        {reloj && (
          <svg width={560} height={560} viewBox="-110 -110 220 220" style={{ position: "absolute", left: 260, top: 60, opacity: interpolate(t, [T.frases[5].inicio, T.frases[5].inicio + 0.6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), filter: "drop-shadow(0 20px 40px rgba(0,0,0,.5))" }}>
            <circle r="104" fill={C.durazno} /><circle r="96" fill={C.crema} />
            {Array.from({ length: 60 }).map((_, n) => <line key={n} x1="0" y1={n % 5 === 0 ? -90 : -92} x2="0" y2="-84" stroke={C.tinta} strokeWidth={n % 5 === 0 ? 3.2 : 1} transform={`rotate(${n * 6})`} />)}
            <line x1="0" y1="10" x2="0" y2="-80" stroke={C.durazno} strokeWidth="3" strokeLinecap="round" />
            <line x1="0" y1="8" x2="0" y2="-54" stroke={C.tinta} strokeWidth="7.5" strokeLinecap="round" transform={`rotate(${horaria})`} />
            <circle r="6" fill={C.durazno} />
          </svg>
        )}
        {reloj && <div style={{ position: "absolute", left: 0, right: 0, top: 620, textAlign: "center", fontSize: 150, fontWeight: 900, letterSpacing: "-0.05em", color: C.crema, opacity: interpolate(t, [T.frases[5].inicio + 3.4, T.frases[5].inicio + 4.2], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>13:00</div>}
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 360, background: "linear-gradient(to top, rgba(28,25,23,.96) 10%, rgba(28,25,23,0))" }} />
      </div>
      <Subtitulos top={1085} ancho={980} />
      <div style={{ position: "absolute", left: 90, right: 90, top: 1520, height: 6, borderRadius: 3, background: "#3A332D" }}>
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.max(0, dotX - 0), background: C.durazno, borderRadius: 3 }} />
        {hitos.map((h, n) => (
          <div key={n} style={{ position: "absolute", left: h.x - 90, top: -58, width: 180, textAlign: "center" }}>
            <div style={{ fontSize: 42, fontWeight: 900, color: dotX >= h.x - 6 ? C.crema : "#7A6F66", letterSpacing: "-0.03em" }}>{h.txt}</div>
            <div style={{ width: 22, height: 22, borderRadius: 11, background: dotX >= h.x - 6 ? C.durazno : "#3A332D", border: `4px solid ${C.tinta}`, margin: "4px auto 0", transform: "translateY(7px)" }} />
            <div style={{ fontSize: 28, fontWeight: 600, color: "#9C8F85", marginTop: 20 }}>{h.sub}</div>
          </div>
        ))}
      </div>
      <FuenteTag top={1700} color="#9C8F85" />
      <Grano opacidad={0.08} mezcla="screen" />
      <Cierre fondo={C.tinta} texto={C.crema} marca={C.crema} />
      <Sonido voz={voz} musica={musica} volMusica={volMusica} />
    </AbsoluteFill>
  );
};
