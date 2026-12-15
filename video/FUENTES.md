# Prototipos «¿De dónde viene la hora del vermú?» — fuentes y licencias (15/12/2026)

## Datos del guion (cada uno comprobado en su página; nada de leyendas contadas como hechos)
| Frase | Dato | Fuente (leída el 15/12/2026) | Cómo se cuenta |
|---|---|---|---|
| 2 | «vermú»: del alemán *Wermut*, «ajenjo»; licor de vino, ajenjo y otras sustancias amargas, aperitivo | RAE, Diccionario de la lengua española, entrada «vermú» — https://dle.rae.es/vermú | Hecho (diccionario) |
| 3 | En 1786 Antonio Benedetto Carpano «inventó la fórmula» en Turín: hierbas, especias y moscatel | Casa Carpano — https://carpano.com/en/the-history/ | «Según la casa Carpano»: es el relato de la propia marca, no lo contrasta una fuente independiente |
| 4 | Envió una caja al rey Vittorio Amedeo III, que lo adoptó para la casa real | Casa Carpano (misma página) | Mismo caso: relato de la marca |
| 5 | En Reus las empresas de vermut se multiplicaron en el XIX y gran parte del XX | Diari de Tarragona, 23/06/2020 (texto turístico) — https://www.diaridetarragona.com/tarragona/el-origen-del-famoso-vermut-de-reus-20200623-0048-JHdt202006230048 | Se dice sin cifras |
| 6 | Reservar la hora previa a comer para el vermut se volvió costumbre; hoy la una del mediodía se conoce como «hora del vermut» | El Independiente, 24/03/2024 — https://www.elindependiente.com/sociedad/2024/03/24/historia-y-tradicion-se-entrelazan-en-el-dia-internacional-del-vermut/amp/ | Explicación del redactor, sin cita de experto: se atribuye al medio |

**Descartado a propósito** (los resúmenes de búsqueda lo decían, pero las páginas NO lo respaldan o es leyenda): la tienda Marendazzo en 1786 (en la web de Carpano es de 1820), «una treintena de fábricas y 50 marcas» en Reus, la misa de las 12 del domingo, «vino de ajenjo desde 1680», «Capital del Vermut desde 1892» y que lo inventara Hipócrates (leyenda sin documentar).

## Imágenes (Wikimedia Commons, filtradas por licencia: solo dominio público / CC0; ficha en `public/img/atribuciones.json`)
- Lámina botánica *Artemisia absinthium*, Köhler's Medizinal-Pflanzen (dominio público) y grabado de Nordisk familjebok (dominio público).
- Carteles de Leonetto Cappiello para Cinzano (dominio público).
- Los dibujos (fábrica de Reus, corona, relojes) son propios. El mapa sale de Natural Earth (dominio público) vía `johan/world.geo.json`.

## Sonido y herramientas
- **Voz:** Kokoro 82M (`kokoro-onnx`), voces `ef_dora` (mujer) y `em_alex` (hombre), en CPU (8 s por vídeo), sin tocar la GPU ni Ollama. Licencia del modelo: Apache-2.0 según su ficha pública (confirmar antes de publicar). No se probaron MeloTTS ni StyleTTS2: **la naturalidad la tiene que valorar un oído humano** (muestras en `output/prototipos/muestra_voz_*.wav`).
- **Música:** pista original sintetizada con numpy (`tools/preparar_audio.py`): sin derechos de terceros. **No se usó Pixabay**: bajar música exige cuenta y su API no sirve música. Para producir en serio hay que descargar a mano pistas SIN el escudo de Content ID y anotar el enlace de la licencia; para Instagram, la Sound Collection de Meta.
- **Tipografía:** Inter (SIL OFL 1.1) vía `@fontsource-variable/inter`.
- **Vídeo:** Remotion 4.0.550. Licencia gratuita: individuos y organizaciones de hasta 3 personas en total (uso comercial incluido). Si la organización pasara de 3 personas: Creators 25 $/mes por puesto o Automators desde 100 $/mes (renderizar por CLI cuenta como Automator). https://www.remotion.dev/docs/license
