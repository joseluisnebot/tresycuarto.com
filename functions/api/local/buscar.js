export async function onRequestGet(context) {
  const { env, request } = context;
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() || "";
  const ciudad = url.searchParams.get("ciudad")?.trim() || "";
  const id = url.searchParams.get("id")?.trim() || "";

  // Búsqueda por ID (para prellenar registro desde enlace de aprobación)
  if (id) {
    const { results } = await env.DB.prepare(
      "SELECT id, nombre, tipo, ciudad, direccion, claimed FROM locales WHERE id = ? AND (fuente IS NULL OR fuente NOT IN ('spam','b2b_pendiente')) LIMIT 1"
    ).bind(id).all();
    return Response.json({ results }, { headers: { "Access-Control-Allow-Origin": "*" } });
  }

  // LIKE '%q%' recorre toda la tabla (~43.000 filas): mínimo 3 letras y como mucho 60
  if (q.length < 3 || q.length > 60) return Response.json({ results: [] });

  const like = `%${q}%`;
  let stmt;
  if (ciudad) {
    stmt = env.DB.prepare(
      "SELECT id, nombre, tipo, ciudad, direccion, claimed FROM locales WHERE nombre LIKE ? AND ciudad = ? AND (fuente IS NULL OR fuente NOT IN ('spam','b2b_pendiente')) ORDER BY nombre LIMIT 15"
    ).bind(like, ciudad);
  } else {
    stmt = env.DB.prepare(
      "SELECT id, nombre, tipo, ciudad, direccion, claimed FROM locales WHERE nombre LIKE ? AND (fuente IS NULL OR fuente NOT IN ('spam','b2b_pendiente')) ORDER BY nombre LIMIT 15"
    ).bind(like);
  }

  const { results } = await stmt.all();
  return Response.json({ results }, { headers: { "Access-Control-Allow-Origin": "*" } });
}
