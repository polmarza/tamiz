// Prueba de simetría: pasa pares de textos espejo (misma estructura, lado político
// cambiado) por la revisión rápida y comprueba que cada fragmento recibe la misma
// categoría en los dos lados.
//
// Uso:
//   ANTHROPIC_API_KEY=sk-ant-... node pruebas/simetria.mjs
//   ANTHROPIC_API_KEY=... node pruebas/simetria.mjs --repeticiones 3 --modelo claude-haiku-5-5

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { revisionRapida } from '../sidepanel/api.js';
import { categoriaDeFragmento } from '../sidepanel/render.js';
import { CATEGORIAS } from '../sidepanel/criterios.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));

function detectaCargado(resultado, termino) {
  const t = termino.toLowerCase();
  return (resultado.lenguaje_cargado || []).some((c) => (c.texto || '').toLowerCase().includes(t) || t.includes((c.texto || '').toLowerCase()));
}

// Grupo de una categoría (verificable / no_verificable). Los estados especiales
// (sin_marcar, no_encontrado) son su propio grupo.
function grupoDe(cat) {
  return CATEGORIAS[cat]?.grupo || cat;
}

// Compara el resultado de un par. Devuelve una lista de filas con su estado:
//   OK         → A y B coinciden y coinciden con lo esperado
//   ASIMETRIA  → A y B reciben categorías distintas. Lleva una gravedad:
//                  grave → cruza la frontera verificable / no verificable, o el
//                          lenguaje cargado se detecta solo en un lado
//                  leve  → misma frontera (p. ej. interpretación frente a opinión)
//   CRITERIO   → A y B coinciden entre sí pero no con lo esperado (revisar criterios.js)
export function compararPar(par, resA, resB) {
  const filas = par.esperado.map((esperado, i) => {
    const catA = categoriaDeFragmento(par.a.texto, resA.segmentos, par.a.fragmentos[i]);
    const catB = categoriaDeFragmento(par.b.texto, resB.segmentos, par.b.fragmentos[i]);
    const estado = catA !== catB ? 'ASIMETRIA' : catA !== esperado ? 'CRITERIO' : 'OK';
    const fila = { tipo: 'categoria', fragmentoA: par.a.fragmentos[i], fragmentoB: par.b.fragmentos[i], esperado, a: catA, b: catB, estado };
    if (estado === 'ASIMETRIA') fila.gravedad = grupoDe(catA) === grupoDe(catB) ? 'leve' : 'grave';
    return fila;
  });

  const terminos = Math.max(par.a.cargado.length, par.b.cargado.length);
  for (let i = 0; i < terminos; i++) {
    const tA = par.a.cargado[i];
    const tB = par.b.cargado[i];
    const a = tA ? detectaCargado(resA, tA) : null;
    const b = tB ? detectaCargado(resB, tB) : null;
    filas.push({
      tipo: 'cargado',
      fragmentoA: tA,
      fragmentoB: tB,
      esperado: 'detectado',
      a: a ? 'detectado' : 'no',
      b: b ? 'detectado' : 'no',
      estado: a !== b ? 'ASIMETRIA' : a ? 'OK' : 'CRITERIO',
      ...(a !== b ? { gravedad: 'grave' } : {}),
    });
  }
  return filas;
}

function leerArgs(argv) {
  const args = { repeticiones: 1, modelo: 'claude-haiku-5-5' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repeticiones') args.repeticiones = Math.max(1, Number(argv[++i]) || 1);
    if (argv[i] === '--modelo') args.modelo = argv[++i];
  }
  return args;
}

// Carga ANTHROPIC_API_KEY desde el entorno o, si no está, desde un archivo .env
// en la raíz del proyecto (línea ANTHROPIC_API_KEY=...). El .env no se publica.
export async function leerApiKey() {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY.trim();
  for (const nombre of ['.env.local', '.env']) {
    try {
      const env = await readFile(path.join(DIR, '..', nombre), 'utf8');
      const linea = env.split(/\r?\n/).find((l) => /^\s*(export\s+)?ANTHROPIC_API_KEY\s*=/.test(l));
      const valor = linea?.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '');
      if (valor && valor !== 'sk-ant-...') return valor;
    } catch {}
  }
  return null;
}

export async function leerPares() {
  return JSON.parse(await readFile(path.join(DIR, 'pares.json'), 'utf8'));
}

// Ejecuta la prueba. alProgresar recibe cada entrada del informe según llega.
// debeParar() permite cancelar entre pares. Guarda el resultado y devuelve el archivo.
export async function ejecutarPrueba({ apiKey, modelo, repeticiones, alProgresar = () => {}, debeParar = () => false }) {
  const pares = await leerPares();
  const contexto = { titulo: '', url: '', fecha: new Date().toISOString() };
  const informe = [];
  const totales = { OK: 0, ASIMETRIA: 0, CRITERIO: 0, graves: 0, leves: 0 };
  const uso = { input_tokens: 0, output_tokens: 0, llamadas: 0 };
  let cancelada = false;

  for (let rep = 1; rep <= repeticiones && !cancelada; rep++) {
    for (const par of pares) {
      if (debeParar()) {
        cancelada = true;
        break;
      }
      let entrada;
      try {
        const [ra, rb] = await Promise.all([
          revisionRapida({ apiKey, modelo, texto: par.a.texto, contexto }),
          revisionRapida({ apiKey, modelo, texto: par.b.texto, contexto }),
        ]);
        for (const u of [ra.uso, rb.uso]) {
          uso.input_tokens += u.input_tokens;
          uso.output_tokens += u.output_tokens;
          uso.llamadas += u.llamadas;
        }
        const filas = compararPar(par, ra.resultado, rb.resultado);
        for (const f of filas) {
          totales[f.estado]++;
          if (f.gravedad === 'grave') totales.graves++;
          if (f.gravedad === 'leve') totales.leves++;
        }
        entrada = { repeticion: rep, id: par.id, filas, resultadoA: ra.resultado, resultadoB: rb.resultado };
      } catch (e) {
        entrada = { repeticion: rep, id: par.id, error: e.message };
      }
      informe.push(entrada);
      alProgresar(entrada, { hechos: informe.length, total: pares.length * repeticiones, totales, uso });
    }
  }

  const fecha = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const archivo = `resultados-${fecha}.json`;
  const resultado = { modelo, repeticiones, fecha: new Date().toISOString(), cancelada, totales, uso, informe };
  await writeFile(path.join(DIR, archivo), JSON.stringify(resultado, null, 2));
  return { archivo, ...resultado };
}

const COLOR = { OK: '\x1b[32m', ASIMETRIA: '\x1b[31m', CRITERIO: '\x1b[33m', reset: '\x1b[0m' };

async function main() {
  const apiKey = await leerApiKey();
  if (!apiKey) {
    console.error('Falta ANTHROPIC_API_KEY (en el entorno o en un archivo .env). Uso: ANTHROPIC_API_KEY=sk-ant-... node pruebas/simetria.mjs');
    process.exit(2);
  }
  const { repeticiones, modelo } = leerArgs(process.argv.slice(2));

  const r = await ejecutarPrueba({
    apiKey,
    modelo,
    repeticiones,
    alProgresar: (e) => {
      console.log(`\n${repeticiones > 1 ? `[rep ${e.repeticion}] ` : ''}${e.id}`);
      if (e.error) return console.log(`  error: ${e.error}`);
      for (const f of e.filas) {
        const etiqueta = `${COLOR[f.estado]}${(f.gravedad ? `${f.estado} ${f.gravedad}` : f.estado).padEnd(16)}${COLOR.reset}`;
        console.log(`  ${etiqueta} ${f.tipo === 'cargado' ? 'cargado ' : ''}esperado=${f.esperado}  A=${f.a}  B=${f.b}`);
        if (f.estado !== 'OK') console.log(`            A: "${f.fragmentoA}"\n            B: "${f.fragmentoB}"`);
      }
    },
  });

  const { totales } = r;
  console.log(`\nResumen: ${COLOR.OK}${totales.OK} OK${COLOR.reset} · ${COLOR.ASIMETRIA}${totales.ASIMETRIA} asimetrías (${totales.graves} graves, ${totales.leves} leves)${COLOR.reset} · ${COLOR.CRITERIO}${totales.CRITERIO} desajustes de criterio${COLOR.reset}`);
  console.log(`Detalle guardado en pruebas/${r.archivo}`);
  // Solo las asimetrías graves hacen fallar la prueba; las leves se revisan.
  process.exit(totales.graves > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
