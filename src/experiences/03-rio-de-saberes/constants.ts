// ===========================================================================
// constants.ts — "Río de Saberes" — dirección "Agua Bioluminiscente".
//
// Agua azul cobalto profunda y saturada, con cáusticas cian brillantes, un
// vórtice central iridiscente (hipnótico, llama a la acción) y palabras
// flotando en halos de luz (sin recuadros). El fluido Navier-Stokes de base no
// cambia; cambian el display (color/cáusticas/contraste/vórtice) y las palabras.
// ===========================================================================

// Paleta del tinte de los toques (estelas luminosas sobre el azul profundo).
export const FLUID_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [0.13, 0.83, 0.93], // cian brillante
  [0.36, 0.88, 0.85], // aqua
  [0.1, 0.55, 0.95], // azul eléctrico
  [0.4, 0.27, 0.94], // púrpura
  [0.44, 0.95, 0.55], // verde
  [0.55, 0.9, 0.95], // espuma clara
  [0.08, 0.4, 0.9], // azul real
  [0.2, 0.7, 1.0], // celeste
];

// Tinte base del río (sutil, oscuro) inyectado desde arriba.
export const RIVER_DYE_COLOR: readonly [number, number, number] = [0.02, 0.1, 0.22];

// Palabras de conocimiento: UNA sola palabra cada una (título + descripción).
// Cada concepto lleva TAGS temáticos: dos palabras se relacionan (y se conectan
// visualmente) cuando comparten uno o más tags; la fuerza de la relación es la
// cantidad de tags compartidos. Así emerge un mapa de conceptos con sentido.
export const KNOWLEDGE_CARDS: ReadonlyArray<{ title: string; desc: string; tags: readonly string[] }> = [
  { title: 'Biodiversidad', desc: 'Ecosistemas de la región cafetera colombiana', tags: ['naturaleza', 'vida', 'territorio'] },
  { title: 'Tecnología', desc: 'Aprendizaje automático para problemas locales', tags: ['tecnologia', 'conocimiento', 'futuro'] },
  { title: 'Patrimonio', desc: 'Preservación digital del patrimonio de Caldas', tags: ['cultura', 'memoria', 'territorio'] },
  { title: 'Agua', desc: 'Gestión sostenible de cuencas hidrográficas', tags: ['naturaleza', 'agua', 'territorio', 'vida'] },
  { title: 'Salud', desc: 'Epidemiología y prevención en lo rural', tags: ['salud', 'vida', 'social'] },
  { title: 'Arte', desc: 'Creación contemporánea desde el Eje Cafetero', tags: ['cultura', 'creacion'] },
  { title: 'Ingeniería', desc: 'Tecnologías limpias para el desarrollo regional', tags: ['tecnologia', 'futuro', 'territorio'] },
  { title: 'Educación', desc: 'Innovación pedagógica en la diversidad', tags: ['social', 'conocimiento', 'futuro'] },
  { title: 'Biotecnología', desc: 'Aplicaciones en agricultura y salud', tags: ['tecnologia', 'vida', 'salud', 'ciencia'] },
  { title: 'Territorio', desc: 'Ordenamiento territorial y comunidad', tags: ['territorio', 'social', 'naturaleza'] },
  { title: 'Clima', desc: 'Adaptación en ecosistemas andinos', tags: ['naturaleza', 'agua', 'futuro', 'ciencia'] },
  { title: 'Lenguas', desc: 'Revitalización de lenguas indígenas', tags: ['cultura', 'memoria', 'social'] },
  { title: 'Alimentación', desc: 'Producción agrícola y soberanía alimentaria', tags: ['naturaleza', 'salud', 'social', 'vida'] },
  { title: 'Vulcanología', desc: 'Monitoreo del Nevado del Ruiz', tags: ['naturaleza', 'ciencia', 'territorio'] },
  { title: 'Diseño', desc: 'Diseño participativo para la transformación', tags: ['creacion', 'futuro', 'social'] },
];

// Color por tema (para teñir los nodos y las corrientes de relación). Todo
// dentro de la gama agua/bioluminiscente para no romper la estética.
export const TAG_COLORS: Readonly<Record<string, readonly [number, number, number]>> = {
  naturaleza: [90, 230, 170],
  vida: [120, 240, 200],
  territorio: [90, 200, 255],
  agua: [70, 210, 255],
  tecnologia: [140, 180, 255],
  futuro: [170, 160, 255],
  conocimiento: [120, 220, 255],
  cultura: [255, 200, 130],
  memoria: [240, 180, 150],
  creacion: [255, 170, 200],
  social: [150, 235, 240],
  salud: [130, 245, 180],
  ciencia: [120, 210, 255],
};

// Frase que expresa la relación según el tag compartido. Cuando dos palabras se
// unen, su texto pasa a describir ESE vínculo con el término al que se unieron.
export const REL_PHRASES: Readonly<Record<string, string>> = {
  agua: 'beben del mismo río',
  vida: 'laten con la misma vida',
  naturaleza: 'raíces en la misma tierra',
  territorio: 'habitan el mismo territorio',
  tecnologia: 'tejidas por la misma técnica',
  futuro: 'miran el mismo horizonte',
  conocimiento: 'comparten el saber',
  ciencia: 'preguntan con el mismo método',
  cultura: 'guardan la misma memoria',
  memoria: 'custodian lo vivido',
  creacion: 'nacen del mismo gesto',
  social: 'se encuentran en lo común',
  salud: 'cuidan la misma vida',
};

// Orden de prioridad: si dos palabras comparten varios tags, el más específico
// (arriba) define la frase de su relación.
export const TAG_PRIORITY: readonly string[] = [
  'agua', 'creacion', 'memoria', 'ciencia', 'tecnologia', 'salud',
  'cultura', 'conocimiento', 'vida', 'naturaleza', 'territorio', 'futuro', 'social',
];

// Corrientes de relación: filamentos ondulantes con pulsos de luz que viajan.
export const CONNECTIONS = {
  undulateSpeed: 1.1, // rad/s del ondular del filamento (como un alga)
  undulateMaxAmp: 46, // px CSS: amplitud máxima del ondular
  undulateAmpFrac: 0.16, // fracción de la longitud usada como amplitud
  lineWidthBase: 1.6, // px CSS por unidad de fuerza (tags compartidos)
  pulseSpeed: 0.32, // vueltas/s de los pulsos que viajan por el filamento
  pulsesPerStrength: 1.4, // pulsos por unidad de fuerza
  pulseRadius: 3.2, // px CSS del pulso
  formationMs: 900, // duración del "barrido" luminoso al nacer una relación
  maxOpacity: 0.85,
  // Tinte en el agua: al nacer una relación, un pulso ilumina el río a lo largo
  // del filamento (el saber fluye literalmente por el agua). MUY sutil: con
  // varias relaciones a la vez, mucho tinte satura el agua a blanco.
  injectIntoFluid: true,
  injectIntensity: 0.13,
  injectMaxPerFrame: 3, // tope de destellos inyectados por frame
} as const;

export const RIO_CONSTANTS = {
  // --- Simulación ---
  simWidth: 256,
  simHeight: 456,

  // --- Física del fluido (sin cambios) ---
  pressureIterations: 25,
  curlStrength: 30,
  pressureDecay: 0.8,
  velocityDissipation: 0.985,
  dyeDissipation: 0.966, // la tinta se disipa algo más rápido (evita saturar a blanco)
  simDt: 0.016,

  // --- Río (flujo base hacia abajo, en hilos) ---
  riverVelocity: 140,
  riverDyeIntensity: 0.05,
  riverBandY: 0.96,
  riverBandRadius: 0.0035,

  // --- Turbulencia ambiental (vida del agua sin toques) ---
  // Reducida: el look del agua ya lo da el fondo procedural; el fluido sólo lleva
  // la tinta. Menos turbulencia = corriente más serena, menos errática.
  ambientTurbInterval: 750,
  ambientTurbCount: 2,
  ambientTurbForce: 150,
  ambientTurbRadius: 0.02,
  turbCardPush: 2, // empuje suave a las palabras
  turbCardLifeMs: 320,

  // --- Splat (interacción) ---
  splatRadius: 0.0035,
  splatForce: 6000, // estelas con más punch
  splatDyeAmount: 0.85, // tinte vibrante y luminoso
  dragMinDelta: 1.5,
  staticTouchForce: 800,
  staticTouchRadius: 0.006,

  // --- Agua (display) — azul profundo y SATURADO, oscuro como la referencia ---
  waterColorTop: [0.018, 0.07, 0.26] as [number, number, number], // azul profundo arriba
  waterColorBottom: [0.006, 0.03, 0.13] as [number, number, number], // casi negro abajo
  causticColor: [0.13, 0.83, 0.93] as [number, number, number], // cian brillante
  causticIntensity: 0.32, // líneas finas brillantes sobre agua oscura
  speedHighlightMax: 220,

  // --- Vórtice central ---
  vortexCenterX: 0.5,
  vortexCenterY: 0.5,
  vortexTouchRadiusUV: 0.18, // un toque más cerca que esto intensifica el vórtice
  vortexEnergyDecay: 0.94, // cómo decae la energía extra por frame

  // --- Palabras (halos de luz) ---
  // Ahora las CREA el usuario al tocar el agua (no caen desde arriba). Cada
  // toque hace emerger una palabra que flota, se ilumina un momento y se
  // desvanece tras su tiempo de vida.
  maxOnScreen: 12, // tope de palabras simultáneas (se recicla la más vieja)
  wordLifeMs: 22000, // vida máxima (normalmente caen fuera antes)
  wordFadeInMs: 600,
  wordFadeOutMs: 2200,
  maxVisibleWords: 6,
  wordFontSize: 26,
  // Margen horizontal (fracción del ancho) que las palabras NO cruzan → el texto
  // nunca se pierde por los bordes.
  wordMarginFrac: 0.15,
  // Duración de la animación de "tipeo" del texto al enlazarse.
  wordTextAnimMs: 650,

  // --- Cascada: las palabras CAEN siguiendo la corriente del río (hacia abajo) ---
  // Muy lenta y contemplativa (para poder leer). Las palabras que muestran texto
  // (relación o toque) caen todavía más lento (wordFallSlow).
  wordFallSpeed: 0.18, // px/frame inicial hacia abajo
  wordFallAccel: 0.02, // aceleración (px/frame^2 escalado) → cascada muy suave
  wordMaxFall: 0.8, // velocidad terminal de caída (px/frame)
  wordFallSlow: 0.3, // caída de las palabras con texto visible (legibles)
  // Deriva lateral: la corriente serpentea y "arrastra" las palabras al caer.
  wordCurrentAmp: 0.85, // amplitud del serpenteo (px/frame)
  wordCurrentFreqY: 0.005, // cuánto varía la corriente con la profundidad
  wordCurrentFreqT: 0.0004, // cuánto varía la corriente con el tiempo
  wordColor: '#eaf6ff',
  wordDriftSpeed: 0.32, // px/frame: deslizamiento sereno pero perceptible
  wordFriction: 0.93,
  wordPointerInfluence: 210, // px CSS
  wordPushStrength: 0.1,
  wordSwayAmp: 6, // balanceo casi imperceptible
  wordSwayRot: 2,
  wordVortexRadius: 320, // px CSS: radio de atracción en espiral del vórtice
  wordVortexAttraction: 0.35,
  wordExpandDuration: 5000,
  wordRecycleMargin: 160,

  // --- Logo (integrado al agua, centrado) ---
  logoUrl: '/logo/logo%20cauce%20blanco%20completo.png',
  logoSize: 0.42, // alto del logo / alto de pantalla (más grande y presente)
  logoOpacityAttract: 0.42,
  logoOpacityActive: 0.26,

  // --- Ícono táctil (indica que la pantalla es de toque) ---
  touchIconUrl: '/icon/TACTIL.png',

  // --- Ondas de toque (anillos de luz) ---
  maxRipples: 8,
  rippleDurationSec: 1.1,

  // --- Bloom (punch solo en lo MÁS brillante: estelas, toques; no el fondo) ---
  bloomStrength: 0.3,
  bloomRadius: 0.4,
  bloomThreshold: 0.78,
  bloomResolutionScale: 0.5,
  ENABLE_BLOOM: true,

  // --- Attract ---
  attractTextPulseDuration: 3,
  attractTextColor: '#cdeefb',
} as const;
