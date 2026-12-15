import React from "react";
import { Composition } from "remotion";
import { T } from "./comun";
import { EstiloA } from "./EstiloA";
import { EstiloB } from "./EstiloB";
import { EstiloC } from "./EstiloC";

const comun = { width: 1080, height: 1920, fps: T.fps, durationInFrames: T.frames };
export const Root: React.FC = () => (
  <>
    {/* A: sin voz (solo subtítulos y música): la música sube porque no compite con la voz */}
    <Composition id="EstiloA" component={EstiloA} {...comun} defaultProps={{ voz: null, musica: "musica_a.wav", volMusica: 0.85 }} />
    {/* B: con voz (Kokoro, ef_dora) */}
    <Composition id="EstiloB" component={EstiloB} {...comun} defaultProps={{ voz: "voz_dora.wav", musica: "musica_b.wav", volMusica: 0.16 }} />
    {/* C: con voz (Kokoro, ef_dora); mapa y cronología */}
    <Composition id="EstiloC" component={EstiloC} {...comun} defaultProps={{ voz: "voz_dora.wav", musica: "musica_c.wav", volMusica: 0.16 }} />
  </>
);
