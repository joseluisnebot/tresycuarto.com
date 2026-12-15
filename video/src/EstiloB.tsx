// ESTILO B · Collage de archivo: cartas de papel con material de dominio público (Wikimedia Commons) e
// ilustraciones propias, cámara que se acerca y se desplaza, y subtítulos en tarjeta.
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, Cierre, FUENTE, FuenteTag, Grano, ImgPublica, Marca, Sonido, Subtitulos, T, fraseActiva, finFrase, inicioFrase } from "./comun";

const Carta: React.FC<{ src: string; w: number; h: number; x: number; y: number; rot: number; retraso?: number; fondo?: boolean; cinta?: boolean }> = ({ src, w, h, x, y, rot, retraso = 0, fondo = false, cinta = true }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const s = spring({ frame: frame - retraso * fps, fps, config: { damping: 14, stiffness: 110 } });
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, transform: `rotate(${rot + (1 - s) * 7}deg) translateY(${(1 - s) * 140}px) scale(${0.9 + 0.1 * s})`, opacity: fondo ? 0.2 * s : s,
      background: "#fff", padding: 14, boxSizing: "border-box", boxShadow: "0 24px 60px rgba(60,40,20,.32)" }}>
      <ImgPublica src={src} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "sepia(.28) saturate(1.1) contrast(1.04)" }} />
      {cinta && !fondo ? <div style={{ position: "absolute", top: -26, left: w / 2 - 90, width: 180, height: 54, background: "rgba(251,146,60,.62)", transform: "rotate(-3deg)" }} /> : null}
    </div>
  );
};
const Etiqueta: React.FC<{ texto: string; x: number; y: number; rot: number; fondo?: string; color?: string; size?: number; retraso?: number }> = ({ texto, x, y, rot, fondo = C.tinta, color = C.crema, size = 74, retraso = 0.15 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const s = spring({ frame: frame - retraso * fps, fps, config: { damping: 10, stiffness: 200 } });
  return <div style={{ position: "absolute", left: x, top: y, transform: `rotate(${rot}deg) scale(${s})`, background: fondo, color, fontFamily: FUENTE, fontWeight: 900, fontSize: size, letterSpacing: "-0.04em", padding: "10px 34px 14px", boxShadow: "0 14px 30px rgba(0,0,0,.25)", whiteSpace: "nowrap" }}>{texto}</div>;
};
const Sello: React.FC<{ texto: string; sub: string; x: number; y: number }> = ({ texto, sub, x, y }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const s = spring({ frame: frame - 0.3 * fps, fps, config: { damping: 9, stiffness: 160 } });
  return (
    <div style={{ position: "absolute", left: x, top: y, width: 330, height: 330, borderRadius: "50%", border: `10px double ${C.durazno}`, background: "rgba(255,248,239,.9)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", transform: `rotate(-11deg) scale(${2.2 - 1.2 * s})`, opacity: s, fontFamily: FUENTE, color: C.durazno }}>
      <div style={{ fontSize: 118, fontWeight: 900, letterSpacing: "-0.05em", lineHeight: 1 }}>{texto}</div>
      <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: "0.16em", marginTop: 8 }}>{sub}</div>
    </div>
  );
};
const Fabrica: React.FC<{ x: number; y: number }> = ({ x, y }) => {
  const frame = useCurrentFrame(); const humo = (k: number) => ((frame * 1.2 + k * 40) % 120);
  return (
    <svg width={860} height={600} viewBox="0 0 860 600" style={{ position: "absolute", left: x, top: y, filter: "drop-shadow(0 20px 30px rgba(60,40,20,.3))" }}>
      <rect x="20" y="20" width="820" height="560" fill={C.crema} stroke="#fff" strokeWidth="14" />
      <rect x="40" y="40" width="780" height="360" fill="#F6C99B" />
      {[150, 330, 510].map((cx, k) => <g key={k}><rect x={cx} y={150} width={46} height={250} fill={C.tinta} /><circle cx={cx + 23} cy={130 - humo(k) * 0.9} r={26 + humo(k) * 0.35} fill="#fff" opacity={0.7 - humo(k) / 190} /></g>)}
      <rect x="90" y="300" width="680" height="190" fill={C.durazno} /><rect x="90" y="300" width="680" height="26" fill={C.tinta} />
      {[0, 1, 2, 3, 4, 5].map(k => <path key={k} d={`M${135 + k * 105} 470 V380 a28 28 0 0 1 56 0 V470 Z`} fill={C.tinta} />)}
      <rect x="40" y="490" width="780" height="70" fill={C.tinta} />
      <text x="430" y="540" textAnchor="middle" fontFamily={FUENTE} fontWeight="900" fontSize="46" fill={C.crema} letterSpacing="8">FÁBRICA DE VERMUT</text>
    </svg>
  );
};
const RelojGrande: React.FC<{ x: number; y: number; ini: number }> = ({ x, y, ini }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const p = interpolate(frame / fps, [ini + 0.2, ini + 2.6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const horaria = interpolate(p * p * (3 - 2 * p), [0, 1], [0, 30]);
  return (
    <svg width={620} height={620} viewBox="-110 -110 220 220" style={{ position: "absolute", left: x, top: y, filter: "drop-shadow(0 24px 34px rgba(60,40,20,.35))" }}>
      <circle r="104" fill={C.tinta} /><circle r="96" fill={C.crema} />
      {Array.from({ length: 60 }).map((_, k) => <line key={k} x1="0" y1={k % 5 === 0 ? -90 : -92} x2="0" y2="-84" stroke={C.tinta} strokeWidth={k % 5 === 0 ? 3.2 : 1} transform={`rotate(${k * 6})`} />)}
      <line x1="0" y1="10" x2="0" y2="-80" stroke={C.durazno} strokeWidth="3" strokeLinecap="round" />
      <line x1="0" y1="8" x2="0" y2="-54" stroke={C.tinta} strokeWidth="7.5" strokeLinecap="round" transform={`rotate(${horaria})`} />
      <circle r="6" fill={C.durazno} />
    </svg>
  );
};

export const EstiloB: React.FC<{ voz: string | null; musica: string; volMusica: number }> = ({ voz, musica, volMusica }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  const i = fraseActiva(t); const f = T.frases[i]; const ini = Math.max(0, inicioFrase(i)); const fin = finFrase(i) + 0.3;
  const prog = interpolate(t, [ini, fin], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const sale = interpolate(t, [finFrase(i) + 0.05, finFrase(i) + 0.3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const n = f.palabras.length;
  const dir = i % 2 ? -1 : 1;
  const cam = { transform: `translate(${dir * -34 * prog}px, ${-26 * prog}px) scale(${1 + 0.11 * prog}) rotate(${dir * 0.4 * prog}deg)` };
  const escena = [
    <><Carta src="cinzano1.jpg" w={640} h={918} x={250} y={250} rot={-3} /><Etiqueta texto="Wermut" x={90} y={470} rot={-5} fondo={C.durazno} color={C.tinta} size={150} /><Etiqueta texto="¿alemán?" x={420} y={1010} rot={4} size={96} retraso={0.4} /></>,
    <><Carta src="ajenjoK4.jpg" w={930} h={640} x={75} y={300} rot={2} /><Carta src="ajenjo2.jpg" w={330} h={430} x={680} y={790} rot={-6} retraso={0.3} /><Etiqueta texto="ajenjo" x={90} y={880} rot={-4} fondo={C.durazno} color={C.tinta} size={140} /></>,
    <><Carta src="cinzano2.jpg" w={620} h={880} x={90} y={250} rot={-3} /><Sello texto="1786" sub="TURÍN" x={600} y={540} /><Etiqueta texto="Carpano" x={430} y={1030} rot={3} size={90} retraso={0.5} /></>,
    <><Carta src="cinzano3.jpg" w={600} h={860} x={400} y={260} rot={4} /><svg width={420} height={330} viewBox="0 0 120 95" style={{ position: "absolute", left: 90, top: 330, transform: "rotate(-9deg)", filter: "drop-shadow(0 18px 24px rgba(60,40,20,.35))" }}><path d="M8 80 L2 22 L32 52 L60 8 L88 52 L118 22 L112 80 Z" fill={C.dorado} stroke={C.tinta} strokeWidth="4" strokeLinejoin="round" /><rect x="8" y="80" width="104" height="10" fill={C.tinta} />{[2, 60, 118].map((cx, k) => <circle key={k} cx={cx} cy={k === 1 ? 8 : 22} r="7" fill={C.durazno} stroke={C.tinta} strokeWidth="3" />)}</svg><Etiqueta texto="Vittorio Amedeo III" x={60} y={780} rot={-3} size={70} retraso={0.5} /></>,
    <><Carta src="cinzano1.jpg" w={620} h={890} x={420} y={260} rot={5} fondo /><Fabrica x={110} y={330} /><Etiqueta texto="REUS" x={560} y={880} rot={-4} fondo={C.durazno} color={C.tinta} size={150} /><Etiqueta texto="siglos XIX–XX" x={150} y={1030} rot={3} size={72} retraso={0.5} /></>,
    <><Carta src="cinzano2.jpg" w={600} h={860} x={420} y={240} rot={5} fondo /><RelojGrande x={230} y={300} ini={f.inicio} /><Etiqueta texto="13:00" x={330} y={960} rot={-3} fondo={C.durazno} color={C.tinta} size={170} retraso={0.6} /></>,
  ][i];
  return (
    <AbsoluteFill style={{ background: C.papel, fontFamily: FUENTE, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 40%, rgba(255,248,239,.9) 0%, rgba(241,228,203,1) 55%, rgba(214,190,150,1) 100%)" }} />
      <Grano opacidad={0.09} />
      <AbsoluteFill style={{ ...cam, opacity: 1 - sale * 0.9 }}>{escena}</AbsoluteFill>
      <div style={{ position: "absolute", top: 110, left: 0, right: 0, display: "flex", justifyContent: "center" }}><Marca size={58} /></div>
      <Subtitulos top={n >= 12 ? 1185 : n >= 9 ? 1235 : 1285} tarjeta ancho={960} />
      <FuenteTag top={1648} color={C.gris} />
      <Cierre fondo={C.papel} texto={C.tinta} marca={C.tinta} />
      <Sonido voz={voz} musica={musica} volMusica={volMusica} />
    </AbsoluteFill>
  );
};
