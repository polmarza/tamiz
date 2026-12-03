// Funciones puras de presentación (sin dependencias del navegador, testeables con Node).

export function escapar(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function urlSegura(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

// Sitúa los segmentos devueltos por el modelo sobre el texto original.
// Devuelve una lista de trozos que, concatenados, reproducen el texto exacto.
// Los segmentos que el modelo no copió literalmente se ignoran (el texto queda sin marcar).
export function localizarSegmentos(texto, segmentos) {
  const trozos = [];
  let cursor = 0;
  for (let seg of segmentos || []) {
    const fragmento = seg?.texto;
    if (!fragmento) continue;
    let pos = texto.indexOf(fragmento, cursor);
    if (pos === -1) {
      const recortado = fragmento.trim();
      if (!recortado) continue;
      pos = texto.indexOf(recortado, cursor);
      if (pos === -1) continue;
      seg = { ...seg, texto: recortado };
    }
    if (pos > cursor) trozos.push({ texto: texto.slice(cursor, pos), categoria: null });
    trozos.push({ texto: seg.texto, categoria: seg.categoria, justificacion: seg.justificacion });
    cursor = pos + seg.texto.length;
  }
  if (cursor < texto.length) trozos.push({ texto: texto.slice(cursor), categoria: null });
  return trozos;
}

// Escapa un trozo y envuelve en <mark> las expresiones de lenguaje cargado.
export function marcarCargado(texto, cargados) {
  let html = escapar(texto);
  const terminos = (cargados || [])
    .map((c) => c?.texto)
    .filter((t) => t && t.length > 1)
    .sort((a, b) => b.length - a.length);
  for (const termino of terminos) {
    const t = escapar(termino).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    html = html.replace(new RegExp(`(?<![\\p{L}\\p{N}])${t}(?![\\p{L}\\p{N}])`, 'gu'), (m) => `<mark class="cargado">${m}</mark>`);
  }
  return html;
}

export function contarCategorias(trozos) {
  const totales = {};
  let caracteres = 0;
  for (const t of trozos) {
    if (!t.categoria || t.categoria === 'neutro') continue;
    totales[t.categoria] = (totales[t.categoria] || 0) + t.texto.length;
    caracteres += t.texto.length;
  }
  const porcentajes = {};
  for (const [cat, n] of Object.entries(totales)) porcentajes[cat] = caracteres ? Math.round((n / caracteres) * 100) : 0;
  return porcentajes;
}

// Categoría asignada al punto medio de un fragmento del texto original.
// Devuelve 'no_encontrado' si el fragmento no está en el texto y 'sin_marcar'
// si el modelo no etiquetó esa zona.
export function categoriaDeFragmento(texto, segmentos, fragmento) {
  const inicio = texto.indexOf(fragmento);
  if (inicio === -1) return 'no_encontrado';
  // Categoría que cubre más caracteres del fragmento. Los trozos neutros solo
  // cuentan si no hay otra cosa: así un sujeto cortado aparte ("Los que defienden
  // X") no decide la categoría de la frase entera.
  const fin = inicio + fragmento.length;
  const cobertura = {};
  let offset = 0;
  for (const t of localizarSegmentos(texto, segmentos)) {
    const solape = Math.min(fin, offset + t.texto.length) - Math.max(inicio, offset);
    if (solape > 0) {
      const cat = t.categoria || 'sin_marcar';
      cobertura[cat] = (cobertura[cat] || 0) + solape;
    }
    offset += t.texto.length;
  }
  const candidatas = Object.entries(cobertura).filter(([cat]) => cat !== 'neutro' && cat !== 'sin_marcar');
  const lista = candidatas.length ? candidatas : Object.entries(cobertura);
  if (!lista.length) return 'sin_marcar';
  return lista.sort((x, y) => y[1] - x[1])[0][0];
}

export function normalizar(texto) {
  return String(texto || '').toLowerCase().replace(/\s+/g, ' ').trim();
}
