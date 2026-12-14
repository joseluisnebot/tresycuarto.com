"use client";

import cities from "../../data/cities.json";

export const CIUDADES: string[] = (cities as { slug: string; nombre: string }[])
  .map(c => c.nombre)
  .sort((a, b) => a.localeCompare(b, "es"));

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// «soria» → «Soria». Si no coincide con ninguna ciudad conocida, se deja lo escrito: el alta
// admite ciudades que todavía no tenemos (queda pendiente de aprobar, como todo alta nueva).
export function ciudadCanonica(texto: string): string {
  const t = texto.trim();
  const k = sinAcentos(t);
  return CIUDADES.find(c => sinAcentos(c) === k) || t;
}

// Campo de ciudad con autocompletado: sugiere las ciudades reales (datalist nativo, funciona
// bien en móvil) pero deja escribir una que no esté en la lista.
export function CiudadInput({ value, onChange, style, id = "ciudades-tyc" }: {
  value: string;
  onChange: (v: string) => void;
  style: React.CSSProperties;
  id?: string;
}) {
  return (
    <>
      <input
        required
        list={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        onBlur={e => onChange(ciudadCanonica(e.target.value))}
        placeholder="Escribe tu ciudad (Soria, Segovia, Madrid…)"
        autoComplete="off"
        maxLength={60}
        style={style}
      />
      <datalist id={id}>
        {CIUDADES.map(c => <option key={c} value={c} />)}
      </datalist>
      <p style={{ fontSize: "0.72rem", color: "#A8A29E", margin: "0.3rem 0 0" }}>
        Si tu ciudad no aparece, escríbela igualmente: la revisamos y la añadimos.
      </p>
    </>
  );
}
