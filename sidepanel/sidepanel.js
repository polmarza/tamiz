import { CATEGORIAS, GRUPOS, VEREDICTOS, VERSION_CRITERIOS } from './criterios.js';
import { revisionRapida, revisionProfunda } from './api.js';
import { escapar, urlSegura, localizarSegmentos, marcarCargado, contarCategorias, normalizar } from './render.js';

const CONFIG_POR_DEFECTO = {
  apiKey: '',
  modeloRapido: 'claude-haiku-5-5',
  modeloProfundo: 'claude-sonnet-5-5',
  maxBusquedas: 5,
};

const $ = (id) => document.getElementById(id);

const estado = {
  config: { ...CONFIG_POR_DEFECTO },
  seleccion: null,
  rapida: null,
  idAnalisis: null,
};

// ---------- almacenamiento ----------

async function cargarConfig() {
  const { config } = await chrome.storage.local.get('config');
  estado.config = { ...CONFIG_POR_DEFECTO, ...(config || {}) };
}

async function guardarConfig(nueva) {
  estado.config = { ...estado.config, ...nueva };
  await chrome.storage.local.set({ config: estado.config });
}

async function claveCache(tipo, modelo, texto) {
  const datos = new TextEncoder().encode(`v${VERSION_CRITERIOS}|${tipo}|${modelo}|${normalizar(texto)}`);
  const hash = await crypto.subtle.digest('SHA-256', datos);
  return 'cache:' + [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function leerCache(clave) {
  const r = await chrome.storage.local.get(clave);
  return r[clave] || null;
}

async function escribirCache(clave, valor) {
  await chrome.storage.local.set({ [clave]: { ...valor, guardado: Date.now() } });
}

async function registrarMetrica(tipo, uso) {
  const { metricas = {} } = await chrome.storage.local.get('metricas');
  const m = metricas[tipo] || { n: 0, input_tokens: 0, output_tokens: 0, busquedas: 0 };
  m.n += 1;
  m.input_tokens += uso.input_tokens;
  m.output_tokens += uso.output_tokens;
  m.busquedas += uso.busquedas;
  metricas[tipo] = m;
  await chrome.storage.local.set({ metricas });
}

// ---------- vistas ----------

function mostrarVista(nombre) {
  $('vista-principal').hidden = nombre !== 'principal';
  $('vista-ajustes').hidden = nombre !== 'ajustes';
  if (nombre === 'ajustes') pintarAjustes();
}

function mostrarVacio() {
  estado.seleccion = null;
  estado.rapida = null;
  $('vacio').hidden = false;
  $('resultado').hidden = true;
}

function textoUso(uso, desdeCache) {
  if (desdeCache) return 'Resultado desde caché (sin coste).';
  const partes = [`${uso.input_tokens.toLocaleString('es')} tokens de entrada`, `${uso.output_tokens.toLocaleString('es')} de salida`];
  if (uso.busquedas) partes.push(`${uso.busquedas} búsquedas`);
  return partes.join(' · ');
}

function htmlError(mensaje) {
  return `<div class="error">${escapar(mensaje)}</div>`;
}

// ---------- revisión rápida ----------

async function analizar(seleccion) {
  estado.seleccion = seleccion;
  estado.rapida = null;
  const id = (estado.idAnalisis = seleccion.id || crypto.randomUUID());

  $('vacio').hidden = true;
  $('resultado').hidden = false;
  mostrarVista('principal');

  const url = urlSegura(seleccion.url);
  $('origen').innerHTML = url
    ? `De: <a href="${escapar(url)}" target="_blank" rel="noopener">${escapar(seleccion.titulo || url)}</a>`
    : 'Texto pegado';
  $('resumen').textContent = '';
  $('leyenda').innerHTML = '';
  $('texto-marcado').textContent = seleccion.texto;
  $('bloque-cargado').innerHTML = '';
  $('bloque-afirmaciones').innerHTML = '';
  $('uso-rapida').textContent = '';

  if (!estado.config.apiKey) {
    $('estado-rapida').innerHTML = htmlError('Falta tu API key de Anthropic. Añádela en Ajustes (icono de engranaje).');
    mostrarVista('ajustes');
    return;
  }

  $('estado-rapida').innerHTML = '<div class="cargando">Clasificando el texto…</div>';

  try {
    const modelo = estado.config.modeloRapido;
    const clave = await claveCache('rapida', modelo, seleccion.texto);
    let entrada = await leerCache(clave);
    const desdeCache = Boolean(entrada);
    if (!entrada) {
      entrada = await revisionRapida({ apiKey: estado.config.apiKey, modelo, texto: seleccion.texto, contexto: seleccion });
      await escribirCache(clave, entrada);
      await registrarMetrica('rapida', entrada.uso);
    }
    if (estado.idAnalisis !== id) return; // llegó otra selección mientras tanto
    estado.rapida = entrada.resultado;
    $('estado-rapida').innerHTML = '';
    pintarRapida(entrada.resultado);
    $('uso-rapida').textContent = textoUso(entrada.uso, desdeCache);
  } catch (e) {
    if (estado.idAnalisis !== id) return;
    $('estado-rapida').innerHTML = htmlError(e.message);
  }
}

function pintarRapida(r) {
  const texto = estado.seleccion.texto;
  const trozos = localizarSegmentos(texto, r.segmentos);
  const porcentajes = contarCategorias(trozos);

  $('resumen').textContent = r.resumen || '';

  // Dos niveles: primero verificable / no verificable, luego el detalle por categoría.
  const chip = (cat) =>
    `<span class="chip" title="${escapar(CATEGORIAS[cat].descripcion)}"><span class="punto" style="background:var(--b-${cat})"></span>${escapar(CATEGORIAS[cat].nombre)} · ${porcentajes[cat] || 0}%</span>`;
  const grupos = Object.entries(GRUPOS).map(([clave, g]) => {
    const cats = Object.keys(CATEGORIAS).filter((c) => CATEGORIAS[c].grupo === clave);
    return { clave, ...g, cats, pct: cats.reduce((s, c) => s + (porcentajes[c] || 0), 0) };
  });
  const total = grupos.reduce((s, g) => s + g.pct, 0) || 1;
  $('leyenda').innerHTML =
    `<div class="grupos-barra">${grupos.map((g) => `<div class="g-${g.clave}" style="flex:${g.pct}"></div>`).join('')}</div>` +
    grupos
      .map(
        (g) => `<div class="grupo">
          <div class="grupo-cab" title="${escapar(g.descripcion)}"><strong>${escapar(g.nombre)}</strong> ${Math.round((g.pct / total) * 100)}%</div>
          <div class="grupo-chips">${g.cats.map(chip).join('')}</div>
        </div>`,
      )
      .join('') +
    (r.lenguaje_cargado?.length
      ? `<div class="grupo-chips"><span class="chip"><span class="punto" style="background:var(--cargado)"></span>Lenguaje cargado · ${r.lenguaje_cargado.length}</span></div>`
      : '');

  $('texto-marcado').innerHTML = trozos
    .map((t) => {
      const contenido = marcarCargado(t.texto, r.lenguaje_cargado);
      if (!t.categoria || t.categoria === 'neutro' || !CATEGORIAS[t.categoria]) return contenido;
      const titulo = `${CATEGORIAS[t.categoria].nombre}: ${t.justificacion || ''}`;
      return `<span class="seg cat-${t.categoria}" title="${escapar(titulo)}">${contenido}</span>`;
    })
    .join('');

  if (r.lenguaje_cargado?.length) {
    $('bloque-cargado').innerHTML =
      '<h3>Lenguaje cargado</h3><ul class="lista">' +
      r.lenguaje_cargado
        .map(
          (c) =>
            `<li class="tarjeta cargado-item"><mark class="cargado">${escapar(c.texto)}</mark><span class="flecha">→</span><span>${escapar(c.alternativa_neutra)}</span></li>`,
        )
        .join('') +
      '</ul>';
  }

  const afirmaciones = r.afirmaciones_verificables || [];
  if (afirmaciones.length) {
    $('bloque-afirmaciones').innerHTML =
      `<h3>Afirmaciones verificables (${afirmaciones.length})</h3><ul class="lista">` +
      afirmaciones
        .map(
          (a, i) => `
          <li class="tarjeta" data-i="${i}">
            <div class="cita-original">“${escapar(a.original)}”</div>
            <div><strong>${escapar(a.concretada)}</strong></div>
            <div class="meta">Qué medir: ${escapar(a.que_medir)}<br>Fuente sugerida: ${escapar(a.fuente_sugerida)}</div>
            <button class="primario btn-verificar" data-i="${i}">Verificar (revisión profunda)</button>
            <div class="slot-veredicto" id="veredicto-${i}"></div>
          </li>`,
        )
        .join('') +
      '</ul>';
  } else {
    $('bloque-afirmaciones').innerHTML = '<h3>Afirmaciones verificables</h3><p class="secundario">No hay afirmaciones comprobables en este texto.</p>';
  }
}

// ---------- revisión profunda ----------

async function verificar(i, boton) {
  const afirmacion = estado.rapida?.afirmaciones_verificables?.[i];
  if (!afirmacion) return;
  const slot = $(`veredicto-${i}`);
  const id = estado.idAnalisis;

  boton.disabled = true;
  slot.innerHTML = '<div class="cargando">Buscando en fuentes primarias, verificadores y medios…</div>';

  try {
    const modelo = estado.config.modeloProfundo;
    const clave = await claveCache('profunda', modelo, afirmacion.concretada);
    let entrada = await leerCache(clave);
    const desdeCache = Boolean(entrada);
    if (!entrada) {
      entrada = await revisionProfunda({
        apiKey: estado.config.apiKey,
        modelo,
        maxBusquedas: Number(estado.config.maxBusquedas) || CONFIG_POR_DEFECTO.maxBusquedas,
        afirmacion,
        contexto: estado.seleccion,
      });
      await escribirCache(clave, entrada);
      await registrarMetrica('profunda', entrada.uso);
    }
    if (estado.idAnalisis !== id) return;
    slot.innerHTML = htmlVeredicto(entrada.resultado, entrada.uso, desdeCache);
    boton.hidden = true;
  } catch (e) {
    if (estado.idAnalisis !== id) return;
    slot.innerHTML = htmlError(e.message);
    boton.disabled = false;
  }
}

function htmlVeredicto(v, uso, desdeCache) {
  const info = VEREDICTOS[v.veredicto] || VEREDICTOS.no_verificable;
  const evidencias = (v.evidencias || [])
    .map((ev) => {
      const url = urlSegura(ev.url);
      const enlace = url
        ? `<a href="${escapar(url)}" target="_blank" rel="noopener">${escapar(ev.fuente)}</a>`
        : escapar(ev.fuente);
      return `<li><span class="tipo-fuente">${escapar(ev.tipo)}</span> ${enlace}${ev.fecha_dato ? ` (${escapar(ev.fecha_dato)})` : ''}<br>${escapar(ev.dato)}</li>`;
    })
    .join('');
  return `
    <div class="veredicto">
      <span class="etiqueta-veredicto v-${escapar(v.veredicto)}" title="${escapar(info.descripcion)}">${escapar(info.nombre)}</span>
      <span class="confianza">Confianza ${escapar(v.confianza)}</span>
      <p><em>${escapar(v.afirmacion_concretada)}</em></p>
      <p>${escapar(v.explicacion)}</p>
      ${v.contexto_omitido ? `<div class="omitido"><strong>Lo que no cuenta:</strong> ${escapar(v.contexto_omitido)}</div>` : ''}
      ${evidencias ? `<ul class="evidencias">${evidencias}</ul>` : '<p class="secundario">Sin evidencias citadas.</p>'}
      <div class="uso">${escapar(textoUso(uso, desdeCache))}</div>
    </div>`;
}

// ---------- ajustes ----------

async function pintarAjustes() {
  $('cfg-key').value = estado.config.apiKey;
  $('bienvenida').hidden = Boolean(estado.config.apiKey);
  $('cfg-modelo-rapido').value = estado.config.modeloRapido;
  $('cfg-modelo-profundo').value = estado.config.modeloProfundo;
  $('cfg-busquedas').value = estado.config.maxBusquedas;
  $('guardado').hidden = true;

  const { metricas = {} } = await chrome.storage.local.get('metricas');
  const filas = [
    ['Revisión rápida', metricas.rapida],
    ['Revisión profunda', metricas.profunda],
  ]
    .map(([nombre, m]) => {
      if (!m?.n) return `<tr><td>${nombre}</td><td colspan="4">Sin datos</td></tr>`;
      const media = (x) => Math.round(x / m.n).toLocaleString('es');
      return `<tr><td>${nombre}</td><td>${m.n}</td><td>${media(m.input_tokens)}</td><td>${media(m.output_tokens)}</td><td>${(m.busquedas / m.n).toFixed(1)}</td></tr>`;
    })
    .join('');
  $('metricas').innerHTML = `
    <table class="metricas">
      <tr><th></th><th>Usos</th><th>Entrada media</th><th>Salida media</th><th>Búsquedas media</th></tr>
      ${filas}
    </table>
    <p class="ayuda">Medias por uso, sin contar resultados servidos desde caché. Multiplica por el precio por token de cada modelo para calcular el coste real.</p>`;
}

// ---------- eventos ----------

$('btn-ajustes').addEventListener('click', () => mostrarVista($('vista-ajustes').hidden ? 'ajustes' : 'principal'));
$('btn-volver').addEventListener('click', () => mostrarVista('principal'));

$('btn-guardar').addEventListener('click', async () => {
  const primeraVez = !estado.config.apiKey;
  await guardarConfig({
    apiKey: $('cfg-key').value.trim(),
    modeloRapido: $('cfg-modelo-rapido').value.trim() || CONFIG_POR_DEFECTO.modeloRapido,
    modeloProfundo: $('cfg-modelo-profundo').value.trim() || CONFIG_POR_DEFECTO.modeloProfundo,
    maxBusquedas: Math.min(15, Math.max(1, Number($('cfg-busquedas').value) || CONFIG_POR_DEFECTO.maxBusquedas)),
  });
  $('guardado').hidden = false;
  // La primera vez que se guarda una key, vuelve a la vista principal.
  if (primeraVez && estado.config.apiKey) mostrarVista('principal');
  if (estado.seleccion && !estado.rapida) analizar(estado.seleccion);
});

$('btn-borrar-metricas').addEventListener('click', async () => {
  await chrome.storage.local.remove('metricas');
  pintarAjustes();
});

$('btn-borrar-cache').addEventListener('click', async () => {
  const todo = await chrome.storage.local.get(null);
  await chrome.storage.local.remove(Object.keys(todo).filter((k) => k.startsWith('cache:')));
});

$('btn-analizar-manual').addEventListener('click', () => {
  const texto = $('texto-manual').value.trim();
  if (!texto) return;
  analizar({ id: crypto.randomUUID(), texto, url: '', titulo: '', fecha: new Date().toISOString() });
});

$('btn-nuevo').addEventListener('click', async () => {
  await chrome.storage.session.remove('seleccion');
  $('texto-manual').value = '';
  mostrarVacio();
});

$('bloque-afirmaciones').addEventListener('click', (e) => {
  const boton = e.target.closest('.btn-verificar');
  if (boton) verificar(Number(boton.dataset.i), boton);
});

// Al abrir el panel, la selección puede llegar a la vez por onChanged y por la
// lectura inicial: se analiza una sola vez por id.
let idRecibida = null;
function recibirSeleccion(seleccion) {
  if (seleccion.id && seleccion.id === idRecibida) return;
  idRecibida = seleccion.id;
  analizar(seleccion);
}

chrome.storage.onChanged.addListener((cambios, area) => {
  if (area === 'session' && cambios.seleccion?.newValue) recibirSeleccion(cambios.seleccion.newValue);
  if (area === 'local' && cambios.config?.newValue) estado.config = { ...CONFIG_POR_DEFECTO, ...cambios.config.newValue };
});

// ---------- arranque ----------

(async () => {
  await cargarConfig();
  // Sin API key, el panel se abre directamente en Ajustes.
  if (!estado.config.apiKey) mostrarVista('ajustes');
  const { seleccion } = await chrome.storage.session.get('seleccion');
  if (seleccion) recibirSeleccion(seleccion);
  else if (!idRecibida) mostrarVacio();
})();
