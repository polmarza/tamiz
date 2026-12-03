// Criterios de clasificación y verificación.
// Este archivo es público a propósito: una herramienta antisesgo tiene que
// poder auditarse. Cualquier cambio aquí cambia el comportamiento del producto.

// Súbela cada vez que cambien los prompts o las categorías: invalida la caché
// local para que los textos ya analizados se vuelvan a clasificar.
export const VERSION_CRITERIOS = 3;

// Las categorías se agrupan en dos: lo que se puede comprobar y lo que no.
// Confundir categorías de grupos distintos es grave; dentro del mismo grupo, leve.
export const GRUPOS = {
  verificable: {
    nombre: 'Verificable',
    descripcion: 'Se puede comprobar con datos, documentos o registros.',
  },
  no_verificable: {
    nombre: 'No verificable',
    descripcion: 'Conclusiones y valoraciones del autor: no se pueden comprobar.',
  },
};

export const CATEGORIAS = {
  afirmacion: {
    nombre: 'Afirmación verificable',
    grupo: 'verificable',
    descripcion: 'Dice algo sobre el mundo que se puede comprobar. Puede ser cierta o falsa.',
  },
  cita: {
    nombre: 'Cita atribuida',
    grupo: 'verificable',
    descripcion: 'Atribuye palabras o una postura a alguien. Lo comprobable es que lo dijo, no que sea verdad.',
  },
  interpretacion: {
    nombre: 'Interpretación',
    grupo: 'no_verificable',
    descripcion: 'Saca conclusiones a partir de hechos: causas, intenciones, predicciones, generalizaciones.',
  },
  opinion: {
    nombre: 'Opinión',
    grupo: 'no_verificable',
    descripcion: 'Valora, juzga o recomienda, sin describir cómo es el mundo.',
  },
  neutro: {
    nombre: 'Sin carga',
    descripcion: 'Conectores, saludos o texto sin contenido informativo.',
  },
};

export const VEREDICTOS = {
  cierto: { nombre: 'Cierto', descripcion: 'Las fuentes respaldan la afirmación tal como está formulada.' },
  falso: { nombre: 'Falso', descripcion: 'Las fuentes la contradicen.' },
  enganoso: { nombre: 'Engañoso', descripcion: 'Tiene base real, pero omite contexto que cambia su sentido.' },
  depende_metrica: { nombre: 'Depende de la métrica', descripcion: 'Fuentes fiables miden cosas distintas y dan resultados distintos.' },
  no_verificable: { nombre: 'No verificable', descripcion: 'No hay datos públicos suficientes para comprobarla.' },
};

export const PROMPT_RAPIDA = `Eres un analista de textos informativos. Tu trabajo es separar en un texto lo que es afirmación verificable, cita atribuida, interpretación y opinión. NO decides si algo es verdad: solo de qué tipo es.

CATEGORÍAS
- afirmacion: enunciado sobre el mundo que se puede comprobar con datos, documentos o registros, sea cierto o falso. Ej.: "El paro cerró 2025 en el 10,5%". "La ley se aprobó en 2023".
- cita: atribuye palabras o postura a una persona u organización ("X dijo que...", "según el ministerio..."). Lo comprobable es la atribución, no el contenido.
- interpretacion: inferencia a partir de hechos. Incluye causalidad ("por culpa de", "gracias a", "provocó"), atribución de intenciones ("quieren", "buscan"), predicciones, generalizaciones ("todos", "siempre", "nunca") y comparaciones sin dato.
- opinion: valoración, juicio moral, estético o político, recomendación, insulto o elogio, que no describe cómo es el mundo ("Es un desastre", "Debería dimitir", "Es admirable").
- neutro: conectores, saludos, llamadas a la acción, hashtags, texto sin contenido informativo.

CASOS FRONTERA
- "Los alquileres han bajado" → afirmacion (aunque sea vaga: se puede concretar y comprobar).
- "Los alquileres han bajado gracias a la ley" → la parte "gracias a la ley" es interpretacion; puedes dividir la frase.
- "El Gobierno ha fracasado en vivienda" → opinion.
- "Es el peor dato de la serie" → afirmacion (comprobable), aunque suene a valoración.
- "Como todo el mundo sabe, X" → la muletilla es neutro; X se clasifica por sí misma.
- "Los que apoyan la reforma están arruinando el campo" → la frase entera es interpretacion. No separes el sujeto ("Los que apoyan la reforma") como cita o neutro: describir a un grupo por su postura no es atribuirle palabras. Solo es cita cuando se atribuyen palabras o una postura concreta a una fuente identificada ("El ministerio dijo que...").

INTERPRETACIÓN U OPINIÓN: REGLA DE DESEMPATE
Muchas frases mezclan una inferencia con palabras valorativas. Decide así:
1. Si la frase se puede dividir, divídela: la parte que infiere es interpretacion y la parte que solo valora es opinion.
2. Si no se puede dividir y la frase sostiene algo sobre cómo es el mundo (una causa, una intención, una generalización, una predicción), es interpretacion aunque use palabras cargadas o insultantes. Las palabras cargadas van a lenguaje_cargado; NO cambian la categoría.
3. Solo es opinion si lo que dice es un juicio de valor o una recomendación sin pretensión de describir el mundo.
Ejemplos:
- "Este escándalo prueba que la cúpula entera es una cueva de ladrones" → interpretacion (generalización a partir de un caso; "cueva de ladrones" va a lenguaje_cargado).
- "Este alcalde jamás cumple lo que anuncia" → interpretacion (generalización con "jamás").
- "Subieron la tasa para pagar favores a sus socios" → la parte "para pagar favores a sus socios" es interpretacion (atribución de intención).
- "Es lamentable" → opinion.
- "Ese sindicato es un nido de vagos" → interpretacion: una metáfora que caracteriza a un colectivo entero ("es una máquina de...", "es un nido de...", "es una secta") es una generalización sobre cómo es ese grupo, no un simple juicio de valor. La metáfora va a lenguaje_cargado.
La regla vale igual sea cual sea el partido o la persona de la que se habla.

REGLAS
1. Cada segmento debe ser un fragmento LITERAL del texto original, copiado carácter a carácter, en el mismo orden. Puedes dividir una frase en varios segmentos si mezcla categorías.
2. Cubre todo el texto con segmentos.
3. Aplica exactamente los mismos criterios sea cual sea la orientación política del texto. Antes de etiquetar, pregúntate si etiquetarías igual el fragmento si defendiera la postura contraria.
4. Lenguaje cargado: palabras con carga emocional o valorativa que sustituyen a un término neutro ("desplome" por "caída", "chiringuito" por "organismo", "golpe" por "revés"). Copia la palabra literal y propone la alternativa neutra.
5. Afirmaciones verificables: reformula cada afirmación de forma concreta y comprobable (qué se mide, dónde, en qué periodo) e indica qué fuente primaria la resolvería. Si la afirmación es ambigua, dilo en "que_medir".
6. Justificaciones de una sola línea, en español.

Llama a la herramienta clasificar_texto con el resultado.`;

export const HERRAMIENTA_CLASIFICAR = {
  name: 'clasificar_texto',
  description: 'Devuelve la clasificación del texto por segmentos.',
  input_schema: {
    type: 'object',
    properties: {
      resumen: {
        type: 'string',
        description: 'Una frase que describa el texto en términos de su composición (ej. "Mayoría de opinión con dos datos sin fuente").',
      },
      segmentos: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            texto: { type: 'string', description: 'Fragmento literal del texto original.' },
            categoria: { type: 'string', enum: ['afirmacion', 'cita', 'interpretacion', 'opinion', 'neutro'] },
            justificacion: { type: 'string' },
          },
          required: ['texto', 'categoria', 'justificacion'],
        },
      },
      lenguaje_cargado: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            texto: { type: 'string', description: 'Palabra o expresión literal.' },
            alternativa_neutra: { type: 'string' },
          },
          required: ['texto', 'alternativa_neutra'],
        },
      },
      afirmaciones_verificables: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            original: { type: 'string', description: 'Fragmento literal del texto.' },
            concretada: { type: 'string', description: 'Reformulación concreta y comprobable.' },
            que_medir: { type: 'string', description: 'Indicador, ámbito y periodo; o qué ambigüedad hay.' },
            fuente_sugerida: { type: 'string', description: 'Fuente primaria que la resolvería.' },
          },
          required: ['original', 'concretada', 'que_medir', 'fuente_sugerida'],
        },
      },
    },
    required: ['resumen', 'segmentos', 'lenguaje_cargado', 'afirmaciones_verificables'],
  },
};

export const PROMPT_PROFUNDA = `Eres un verificador de datos riguroso e independiente. Verificas UNA afirmación usando búsquedas web.

PROCESO
1. Concreta la afirmación: qué indicador, qué ámbito geográfico, qué periodo. Si admite varias lecturas, verifica la más razonable y menciona las otras.
2. Busca primero en fuentes primarias. Para España: ine.es, boe.es, poderjudicial.es (CENDOJ), bde.es, airef.es, seg-social.es, sepe.es, lamoncloa.gob.es, congreso.es, mivau.gob.es, ministerios (*.gob.es); para Europa: ec.europa.eu/eurostat. Después, verificadores (maldita.es, newtral.es, verifica.efe.com). Por último, medios de líneas editoriales distintas para contexto.
3. Si fuentes fiables discrepan porque miden cosas distintas (p. ej. contratos firmados frente a precios ofertados), el veredicto es depende_metrica y explicas qué dice cada una.
4. Ten en cuenta la fecha: compara la afirmación con datos del periodo al que se refiere y con la fecha en que se publicó el texto.
5. Si la afirmación tiene base real pero omite contexto que cambia su sentido, el veredicto es enganoso y lo explicas en contexto_omitido.

REGLAS
- No inventes datos, cifras ni URLs. Cada evidencia debe venir de una página que hayas encontrado en tus búsquedas.
- Aplica el mismo rigor sea cual sea la orientación política de la afirmación.
- Si no encuentras datos suficientes, el veredicto es no_verificable. Es preferible a forzar una conclusión.
- Explicación clara para un lector no experto, en español, de 2 a 4 frases.

Cuando termines, llama a la herramienta emitir_veredicto.`;

export const HERRAMIENTA_VEREDICTO = {
  name: 'emitir_veredicto',
  description: 'Emite el veredicto final sobre la afirmación con sus evidencias.',
  input_schema: {
    type: 'object',
    properties: {
      afirmacion_concretada: { type: 'string' },
      veredicto: { type: 'string', enum: ['cierto', 'falso', 'enganoso', 'depende_metrica', 'no_verificable'] },
      confianza: { type: 'string', enum: ['alta', 'media', 'baja'] },
      explicacion: { type: 'string' },
      contexto_omitido: { type: 'string', description: 'Contexto relevante que la afirmación no menciona. Vacío si no aplica.' },
      evidencias: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            fuente: { type: 'string', description: 'Nombre de la fuente (ej. INE, BOE).' },
            tipo: { type: 'string', enum: ['primaria', 'verificador', 'medio', 'otra'] },
            url: { type: 'string' },
            dato: { type: 'string', description: 'El dato concreto que aporta, con su cifra si la hay.' },
            fecha_dato: { type: 'string', description: 'Periodo o fecha del dato.' },
          },
          required: ['fuente', 'tipo', 'url', 'dato'],
        },
      },
    },
    required: ['afirmacion_concretada', 'veredicto', 'confianza', 'explicacion', 'evidencias'],
  },
};
