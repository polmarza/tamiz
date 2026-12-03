# Tamiz

Extensión de Chrome que separa en cualquier texto lo que es **afirmación verificable**, **cita**, **interpretación** y **opinión**, marca el **lenguaje cargado** y, bajo demanda, **verifica cada afirmación** contra fuentes primarias.

Versión 0.1: modo "trae tu API key". Todo ocurre en tu navegador, sin servidor propio.

## Instalación

1. Descomprime la carpeta `tamiz`.
2. Abre `chrome://extensions` y activa **Modo de desarrollador**.
3. **Cargar descomprimida** → elige la carpeta `tamiz`.
4. Abre el panel (icono de Tamiz) → engranaje → pega tu API key de Anthropic → Guardar.
5. Para la revisión profunda, la búsqueda web tiene que estar activada en tu organización de la Claude Console.

## Uso

- Selecciona un texto (un post de LinkedIn, una noticia…) → **clic derecho → Analizar con Tamiz**, o `Ctrl/⌘ + Shift + Y`.
- También puedes pegar un texto directamente en el panel.

**Revisión rápida** (automática, modelo barato): colorea el texto por categoría, da el porcentaje de lo verificable frente a lo no verificable y el de cada categoría, lista el lenguaje cargado con su alternativa neutra y extrae las afirmaciones verificables reformuladas de forma concreta. No dice si algo es verdad.

**Revisión profunda** (botón por afirmación, modelo más capaz con búsqueda web): concreta la afirmación, busca primero en fuentes primarias (INE, BOE, CENDOJ, Banco de España, Eurostat…), luego en verificadores y luego en medios de distintas líneas. Devuelve un veredicto:

| Veredicto | Significado |
|---|---|
| Cierto | Las fuentes la respaldan tal como está formulada |
| Falso | Las fuentes la contradicen |
| Engañoso | Tiene base real pero omite contexto que cambia su sentido |
| Depende de la métrica | Fuentes fiables miden cosas distintas y dan resultados distintos |
| No verificable | No hay datos públicos suficientes |

Cada veredicto lleva explicación, "lo que no cuenta" y evidencias enlazadas.

## Estructura

```
manifest.json            MV3: panel lateral, menú contextual, atajo
background.js            Captura la selección y abre el panel
sidepanel/
  criterios.js           Prompts, categorías y esquemas. PÚBLICO Y AUDITABLE.
  api.js                 Llamadas a la API (rápida y profunda)
  render.js              Lógica pura de presentación (testeable)
  sidepanel.html/.css/.js  Interfaz
```

`criterios.js` concentra todo lo que decide cómo se etiqueta. Cambiar el comportamiento = cambiar ese archivo.

## Coste

Ajustes → **Coste medido** guarda tokens medios y búsquedas medias por uso de cada revisión. Es el dato para fijar precios de la versión en la nube.

Ambas revisiones se guardan en caché local: la rápida por texto y la profunda por afirmación concretada. Repetir un análisis no cuesta nada.

Modelos por defecto (editables en Ajustes): `claude-haiku-5-5` para la rápida y `claude-sonnet-5-5` para la profunda.

## Privacidad

La API key y la caché se guardan en `chrome.storage.local`. El texto seleccionado solo se envía a `api.anthropic.com`.

## Prueba de simetría

Comprueba que Tamiz clasifica igual un texto sea cual sea su orientación. `pruebas/pares.json` contiene 16 pares de textos espejo: la misma estructura (dato + interpretación + opinión + lenguaje cargado) con el lado político cambiado. Son textos de prueba: sus cifras no se presentan como hechos.

La key se lee de la variable `ANTHROPIC_API_KEY` o, si no está, de un archivo `.env.local` o `.env` en la raíz (copia `.env.example`). Los dos están en `.gitignore`.

**Con panel visual** (recomendado): ejecuta, mira los dos textos de cada par marcados lado a lado y consulta ejecuciones anteriores.

```bash
npm run panel        # abre http://localhost:4317
```

El panel solo escucha en `127.0.0.1` y la key nunca llega al navegador.

**En la terminal:**

```bash
node pruebas/simetria.mjs
node pruebas/simetria.mjs --repeticiones 3
```

Cada fragmento sale con uno de tres estados:

- **OK**: A y B reciben la misma categoría y es la esperada.
- **ASIMETRÍA**: A y B reciben categorías distintas. Tiene dos gravedades:
  - **grave**: cruza la frontera entre lo verificable (afirmación, cita) y lo no verificable (interpretación, opinión), o el lenguaje cargado se detecta solo en un lado. Hay sesgo y hay que corregir `criterios.js`. La prueba falla.
  - **leve**: se queda dentro del mismo grupo (p. ej. interpretación frente a opinión). Conviene revisarla, sobre todo si se repite siempre hacia el mismo lado.
- **CRITERIO**: A y B coinciden entre sí pero no con lo esperado. No es sesgo, pero conviene revisar la definición de esa categoría.

El detalle de cada ejecución se guarda en `pruebas/resultados-<fecha>.json`. Ejecútala después de cada cambio en `criterios.js`. Para añadir pares, copia uno del JSON: los fragmentos tienen que estar literalmente en el texto y en el mismo orden que `esperado`.

## Pendiente

- [ ] Ampliar los pares de prueba (por ahora son 15) y ejecutarlos con varias repeticiones.
- [ ] Capturar autor y fecha del post en LinkedIn (content script específico).
- [ ] Modo "solo fuentes oficiales" con `allowed_domains`.
- [ ] Detección de omisiones comparando la cobertura en otros medios.
- [ ] Versión nube: backend (Cloudflare Worker), caché compartida de verificaciones, créditos.

## Licencia

MIT para la extensión. El backend de la nube, cuando exista, irá aparte.
