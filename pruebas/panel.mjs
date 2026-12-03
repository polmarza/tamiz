// Panel visual de la prueba de simetría.
//
// Uso:
//   node pruebas/panel.mjs            (y abre http://localhost:4317)
//
// La API key se lee de ANTHROPIC_API_KEY o de un archivo .env en la raíz del
// proyecto. Nunca se envía al navegador: las llamadas a la API las hace este
// servidor. Solo escucha en 127.0.0.1.

import http from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ejecutarPrueba, leerApiKey, leerPares } from './simetria.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const PUERTO = Number(process.env.PUERTO) || 4317;
const HOSTS = new Set([`127.0.0.1:${PUERTO}`, `localhost:${PUERTO}`]);

const ESTATICOS = {
  '/': { archivo: path.join(DIR, 'panel.html'), tipo: 'text/html; charset=utf-8' },
  '/lib/render.js': { archivo: path.join(RAIZ, 'sidepanel', 'render.js'), tipo: 'text/javascript; charset=utf-8' },
  '/lib/criterios.js': { archivo: path.join(RAIZ, 'sidepanel', 'criterios.js'), tipo: 'text/javascript; charset=utf-8' },
  '/lib/sidepanel.css': { archivo: path.join(RAIZ, 'sidepanel', 'sidepanel.css'), tipo: 'text/css; charset=utf-8' },
};

let ejecucion = null; // { parar: boolean }

function json(res, codigo, datos) {
  res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(datos));
}

async function leerCuerpo(req) {
  let cuerpo = '';
  for await (const trozo of req) {
    cuerpo += trozo;
    if (cuerpo.length > 10_000) throw new Error('Cuerpo demasiado grande');
  }
  return cuerpo ? JSON.parse(cuerpo) : {};
}

async function listarResultados() {
  const archivos = await readdir(DIR);
  return archivos.filter((a) => /^resultados-[\w-]+\.json$/.test(a)).sort().reverse();
}

async function ejecutar(req, res) {
  // Solo peticiones del propio panel: una web ajena no puede poner esta cabecera
  // sin preflight CORS, y el servidor no responde a preflights.
  if (req.headers['x-tamiz'] !== '1') return json(res, 403, { error: 'Prohibido' });
  if (ejecucion) return json(res, 409, { error: 'Ya hay una prueba en marcha.' });
  const apiKey = await leerApiKey();
  if (!apiKey) return json(res, 400, { error: 'Falta ANTHROPIC_API_KEY (en el entorno o en .env).' });

  let opciones;
  try {
    opciones = await leerCuerpo(req);
  } catch (e) {
    return json(res, 400, { error: e.message });
  }
  const modelo = String(opciones.modelo || 'claude-haiku-5-5').trim();
  if (!/^[\w.-]{3,80}$/.test(modelo)) return json(res, 400, { error: 'Modelo no válido.' });
  const repeticiones = Math.min(5, Math.max(1, Number(opciones.repeticiones) || 1));

  const estado = (ejecucion = { parar: false });
  res.on('close', () => {
    if (!res.writableFinished) estado.parar = true;
  });
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
  const enviar = (msg) => {
    if (!res.writableEnded && !res.destroyed) res.write(JSON.stringify(msg) + '\n');
  };

  try {
    const r = await ejecutarPrueba({
      apiKey,
      modelo,
      repeticiones,
      debeParar: () => estado.parar,
      alProgresar: (entrada, progreso) => enviar({ tipo: 'progreso', entrada, ...progreso }),
    });
    enviar({ tipo: 'fin', archivo: r.archivo, cancelada: r.cancelada, totales: r.totales, uso: r.uso });
  } catch (e) {
    enviar({ tipo: 'error', error: e.message });
  } finally {
    ejecucion = null;
    res.end();
  }
}

const servidor = http.createServer(async (req, res) => {
  try {
    // Protección frente a DNS rebinding: solo se atiende al propio host local.
    if (!HOSTS.has(req.headers.host)) return json(res, 403, { error: 'Host no permitido' });
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === 'GET' && ESTATICOS[url.pathname]) {
      const { archivo, tipo } = ESTATICOS[url.pathname];
      res.writeHead(200, { 'content-type': tipo, 'cache-control': 'no-store' });
      return res.end(await readFile(archivo));
    }
    if (req.method === 'GET' && url.pathname === '/api/estado') {
      return json(res, 200, {
        hayKey: Boolean(await leerApiKey()),
        ejecutando: Boolean(ejecucion),
        pares: await leerPares(),
        resultados: await listarResultados(),
      });
    }
    const m = url.pathname.match(/^\/api\/resultados\/(resultados-[\w-]+\.json)$/);
    if (req.method === 'GET' && m) {
      try {
        return json(res, 200, JSON.parse(await readFile(path.join(DIR, m[1]), 'utf8')));
      } catch {
        return json(res, 404, { error: 'No existe' });
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/ejecutar') return ejecutar(req, res);
    json(res, 404, { error: 'No encontrado' });
  } catch (e) {
    if (!res.headersSent) json(res, 500, { error: e.message });
    else res.end();
  }
});

servidor.listen(PUERTO, '127.0.0.1', async () => {
  const hayKey = Boolean(await leerApiKey());
  console.log(`Panel de simetría en http://localhost:${PUERTO}`);
  if (!hayKey) console.log('Aviso: no hay ANTHROPIC_API_KEY (ni en el entorno ni en .env). Podrás ver resultados anteriores, pero no ejecutar.');
});
