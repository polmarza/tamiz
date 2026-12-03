// Llamadas a la API de Claude directamente desde el navegador (modo "trae tu key").
// La key se guarda solo en chrome.storage.local de este navegador.

import {
  PROMPT_RAPIDA,
  HERRAMIENTA_CLASIFICAR,
  PROMPT_PROFUNDA,
  HERRAMIENTA_VEREDICTO,
} from './criterios.js';

const API_URL = 'https://api.anthropic.com/v1/messages';

async function llamarClaude(apiKey, body) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let mensaje = `Error ${res.status}`;
    try {
      const e = await res.json();
      mensaje = e?.error?.message || mensaje;
    } catch {}
    if (res.status === 401) mensaje = 'API key no válida. Revísala en Ajustes.';
    throw new Error(mensaje);
  }
  return res.json();
}

// Modelos que rechazan tool_choice forzado ("tool"/"any") con un 400.
// Con ellos se usa tool_choice "auto" y el prompt pide la herramienta.
function admiteToolChoiceForzado(modelo) {
  return !/claude-(opus-5-5|sonnet-5-5|fable-5-[12]|mythos-5-[12])/.test(modelo);
}

// web_search_20260209 (filtrado dinámico) solo existe en los modelos grandes
// recientes; el resto usa la variante básica.
function tipoBusquedaWeb(modelo) {
  return /claude-(fable|mythos|opus-(5|4-[678])|sonnet-(5|4-6))/.test(modelo) ? 'web_search_20260209' : 'web_search_20250305';
}

function comprobarRechazo(r) {
  if (r?.stop_reason === 'refusal') {
    const cat = r.stop_details?.category;
    throw new Error(`El modelo ha rechazado la petición${cat ? ` (categoría: ${cat})` : ''}. Prueba con otro texto.`);
  }
}

function contextoComoTexto(contexto) {
  const partes = [];
  if (contexto?.titulo) partes.push(`Título de la página: ${contexto.titulo}`);
  if (contexto?.url) partes.push(`URL: ${contexto.url}`);
  partes.push(`Fecha de lectura: ${(contexto?.fecha || new Date().toISOString()).slice(0, 10)}`);
  return partes.join('\n');
}

function nuevoUso() {
  return { input_tokens: 0, output_tokens: 0, busquedas: 0, llamadas: 0 };
}

function sumarUso(total, usage) {
  if (!usage) return;
  total.input_tokens += (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  total.output_tokens += usage.output_tokens || 0;
  total.busquedas += usage.server_tool_use?.web_search_requests || 0;
  total.llamadas += 1;
}

export async function revisionRapida({ apiKey, modelo, texto, contexto }) {
  const uso = nuevoUso();
  const r = await llamarClaude(apiKey, {
    model: modelo,
    max_tokens: 16000,
    system: PROMPT_RAPIDA,
    tools: [HERRAMIENTA_CLASIFICAR],
    tool_choice: admiteToolChoiceForzado(modelo) ? { type: 'tool', name: HERRAMIENTA_CLASIFICAR.name } : { type: 'auto' },
    messages: [
      {
        role: 'user',
        content: `${contextoComoTexto(contexto)}\n\nTEXTO A ANALIZAR:\n<<<\n${texto}\n>>>`,
      },
    ],
  });
  sumarUso(uso, r.usage);
  comprobarRechazo(r);
  const bloque = r.content?.find((b) => b.type === 'tool_use' && b.name === HERRAMIENTA_CLASIFICAR.name);
  if (!bloque) {
    if (r.stop_reason === 'max_tokens') throw new Error('El texto es demasiado largo para analizarlo de una vez. Prueba con un fragmento más corto.');
    throw new Error('El modelo no devolvió una clasificación.');
  }
  return { resultado: bloque.input, uso };
}

export async function revisionProfunda({ apiKey, modelo, maxBusquedas, afirmacion, contexto }) {
  const uso = nuevoUso();
  const herramientas = [
    {
      type: tipoBusquedaWeb(modelo),
      name: 'web_search',
      max_uses: maxBusquedas,
      user_location: { type: 'approximate', country: 'ES', timezone: 'Europe/Madrid' },
    },
    HERRAMIENTA_VEREDICTO,
  ];

  let mensajes = [
    {
      role: 'user',
      content:
        `${contextoComoTexto(contexto)}\n\n` +
        `AFIRMACIÓN ORIGINAL: ${afirmacion.original}\n` +
        `REFORMULACIÓN PROPUESTA: ${afirmacion.concretada}\n` +
        `QUÉ MEDIR: ${afirmacion.que_medir}\n` +
        `FUENTE SUGERIDA: ${afirmacion.fuente_sugerida}`,
    },
  ];

  // El historial solo crece (nunca se edita): los bloques de thinking que se
  // reenvían siguen siendo válidos en Sonnet 5.5.
  let ultimaFuePausa = false;
  for (let intento = 0; intento < 6; intento++) {
    // Forzar el veredicto solo donde el modelo lo admite y nunca a mitad de una
    // búsqueda pausada (hay un server_tool_use pendiente).
    const forzar = intento >= 3 && !ultimaFuePausa && admiteToolChoiceForzado(modelo);
    const r = await llamarClaude(apiKey, {
      model: modelo,
      max_tokens: 16000,
      system: PROMPT_PROFUNDA,
      tools: herramientas,
      ...(forzar ? { tool_choice: { type: 'tool', name: HERRAMIENTA_VEREDICTO.name } } : {}),
      messages: mensajes,
    });
    sumarUso(uso, r.usage);
    comprobarRechazo(r);

    const veredicto = r.content?.find((b) => b.type === 'tool_use' && b.name === HERRAMIENTA_VEREDICTO.name);
    if (veredicto) return { resultado: veredicto.input, uso };

    mensajes = [...mensajes, { role: 'assistant', content: r.content }];
    // pause_turn: la búsqueda sigue en curso; se reenvía sin añadir nada para que continúe.
    ultimaFuePausa = r.stop_reason === 'pause_turn';
    if (!ultimaFuePausa) {
      mensajes.push({
        role: 'user',
        content: 'Emite ahora el veredicto con la herramienta emitir_veredicto usando lo que has encontrado.',
      });
    }
  }
  throw new Error('No se pudo obtener un veredicto. Inténtalo de nuevo.');
}
