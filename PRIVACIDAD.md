# Política de privacidad de Tamiz

Última actualización: 3 de diciembre de 2026

Tamiz es una extensión de Chrome que analiza el texto que seleccionas en una página web: lo separa en afirmaciones verificables, citas, interpretaciones y opiniones, y verifica las afirmaciones que elijas. Esta política explica qué datos maneja la extensión y adónde van.

## Resumen

- Tamiz no tiene servidores propios. No recogemos, guardamos ni vemos ningún dato tuyo.
- Lo que analizas se envía directamente desde tu navegador a la API de Anthropic, usando tu propia API key.
- No hay cuentas, publicidad, analítica ni rastreo.

## Qué datos maneja la extensión

**Solo cuando tú lo pides** (clic derecho → "Analizar con Tamiz", el atajo de teclado o pegando un texto en el panel), Tamiz lee:

- El texto que has seleccionado o pegado.
- La dirección (URL) y el título de la página donde lo has seleccionado, para dar contexto al análisis (por ejemplo, la fecha y el tipo de publicación).

Tamiz no lee nada más de la página, no lee páginas en segundo plano y no guarda tu historial de navegación.

## Adónde se envían

El texto, la URL y el título se envían a la API de Anthropic (api.anthropic.com), que hace el análisis con sus modelos Claude. Cuando pides una verificación, Anthropic hace búsquedas web sobre esa afirmación para encontrar fuentes.

El envío lo hace tu navegador directamente, autenticado con tu API key. Ese tratamiento se rige por la política de privacidad y las condiciones de Anthropic: https://www.anthropic.com/legal/privacy

Tamiz no envía datos a ningún otro sitio.

## Qué se guarda en tu navegador

En el almacenamiento local de Chrome, y solo en tu equipo:

- Tu API key de Anthropic y los ajustes de la extensión.
- Una caché de los resultados de análisis y verificaciones, para no pagar dos veces por el mismo texto.
- Métricas de uso de tokens (cuántos tokens consume cada análisis), para que puedas ver el coste medio.

Puedes vaciar la caché y las métricas desde Ajustes, y todo se borra al desinstalar la extensión.

## Venta y cesión de datos

No vendemos ni cedemos datos a nadie. El único destinatario es Anthropic, y solo para hacer el análisis que has pedido.

## Cambios

Si esta política cambia, la nueva versión se publicará en esta misma dirección con su fecha.

## Contacto

Para cualquier duda sobre esta política: polmarza@gmail.com

También puedes abrir una incidencia en https://github.com/polmarza/tamiz/issues
