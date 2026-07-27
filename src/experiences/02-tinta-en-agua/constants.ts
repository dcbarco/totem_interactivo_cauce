// ===========================================================================
// constants.ts — constantes de la experiencia "Tinta en Agua"
//
// Simulación de reaction-diffusion (Gray-Scott) en GPU. Cada toque inyecta una
// gota de tinta cálida (paleta CAUCE) en un medio oscuro que se difunde y mezcla
// creando patrones orgánicos (corales, venas, manchas que se dividen).
//
// A diferencia de "Cauce Generativo" (solo azules), esta experiencia SÍ usa los
// colores cálidos y vibrantes de la marca.
// ===========================================================================

// Paleta de tintas: 16 AZULES ordenados como un DEGRADADO de agua (abismo →
// espuma). Como pickColor interpola entre colores adyacentes, este orden hace
// que las mezclas recorran muchos tonos de azul intermedios de forma muy suave.
// El índice (0..N-1) se normaliza a 0..1 y se guarda en un canal del estado.
// IMPORTANTE: si cambia la cantidad, actualizar PALETTE_SIZE en display.frag.
export const INK_PALETTE: readonly string[] = [
  '#06203d', // navy abismo
  '#0a2f52', // azul noche
  '#0e3e63',
  '#114d72', // azul profundo
  '#155f8f',
  '#1670a0', // azul real
  '#1883a6',
  '#1a93ab', // teal
  '#1ca6b4',
  '#22bcc0', // cian
  '#34cfcf',
  '#52ddd6', // aqua
  '#74e7e0',
  '#9cefee', // cian claro
  '#c4f6f8',
  '#e6f9fc', // espuma (casi blanco azulado)
];

// Presets de Gray-Scott. Cada (f,k) produce una familia de patrones distinta.
export const RD_PRESETS = {
  mitosis: { f: 0.0367, k: 0.0649, dA: 1.0, dB: 0.5 }, // manchas que se dividen
  coral: { f: 0.0545, k: 0.062, dA: 1.0, dB: 0.5 }, // venas/coral ramificado
  waves: { f: 0.014, k: 0.054, dA: 1.0, dB: 0.5 }, // ondas que se propagan
  maze: { f: 0.029, k: 0.057, dA: 1.0, dB: 0.5 }, // laberintos
  rings: { f: 0.018, k: 0.051, dA: 1.0, dB: 0.5 }, // anillos concéntricos
} as const;

export type PresetName = keyof typeof RD_PRESETS;

export const TINTA_CONSTANTS = {
  // --- Simulación (resolución BAJA: los patrones RD son de baja frecuencia) ---
  simWidth: 360, // 1/6 de 4K. TUNING: bajar a 270 si el FPS no llega.
  simHeight: 640,
  stepsPerFrame: 6, // pasos de RD por frame. TUNING: bajar a 4 si hace falta.

  // --- Gray-Scott por defecto (coral) ---
  defaultPreset: 'coral' as PresetName,
  dt: 1.0,

  // Recuperación de fertilidad de A: donde la tinta se fue, A vuelve a 1 para
  // que la tinta NUEVA siempre reaccione (si no, queda "tierra quemada" y los
  // toques solo generan puntos que se difunden sin formar tinta).
  dissipation: 0.002,

  // Vida finita de la tinta: la "energía" de cada gota se multiplica por esto en
  // cada paso. Al agotarse, la tinta se dispersa y desaparece → la pantalla
  // vuelve a negro y nunca se queda llena/estática. TUNING: bajar (p.ej. 0.999)
  // para que la tinta dure menos; subir (p.ej. 0.9997) para que dure más.
  inkDecay: 0.9994,

  // --- Inyección (radios en UV de la simulación) ---
  tapRadius: 0.015, // toque simple
  dragRadius: 0.01, // arrastre (deposita continuo)
  holdRadius: 0.025, // toque sostenido (gota grande)
  holdThreshold: 1000, // ms quieto para considerar "sostenido"
  dragMoveThreshold: 4, // px de movimiento para considerar "arrastre"
  maxInjectPoints: 16, // tope de inyecciones por frame (uniform array)
  // Deriva del color durante un trazo (índices de paleta por segundo). Alto →
  // un mismo gesto recorre más azules; el color se ve mucho más variado.
  colorDriftSpeed: 7,

  // --- Reset automático ---
  resetIntervalIdle: 180000, // 3 min en attract
  resetIntervalActive: 240000, // 4 min en activo
  resetFadeDuration: 10000, // 10s de fade (f → 0) antes del reset
  seedCount: 4, // semillas al (re)iniciar
  attractDripInterval: 3500, // ms: en attract gotea una semilla nueva (la
  // disipación limpia, así que el lienzo se mantiene vivo con gotas periódicas)
  // ms desde la última inyección tras los que se considera la pantalla VACÍA
  // (la tinta ya se desvaneció) → se muestra el mensaje para que no quede negra.
  inkLingerMs: 18000,

  // --- Display ---
  backgroundColor: '#0a0a12', // el "agua": casi negro con tinte azul

  // --- Logo central (se revela cuando la tinta pasa por su área) ---
  // Carga el PNG del logo (transparente) si existe; si no, "CAUCE" procedural.
  logoUrl: '/logo/logo%20cauce%20blanco%20completo.png',
  logoSize: 0.42, // ALTO del logo como fracción de la altura de pantalla
  logoColor: '#d6f2fb', // color con que se revela (blanco azulado, espuma)
  logoHintOpacity: 0.0, // 0 = INVISIBLE en negro; solo se revela bajo la tinta

  // --- Bloom (post) ---
  bloomStrength: 0.1,
  bloomRadius: 0.3,
  bloomThreshold: 0.7,
  bloomResolutionScale: 0.5, // fracción de resolución del bloom (perf en 4K)
  ENABLE_BLOOM: true,

  // --- Attract mode ---
  attractTextPulseDuration: 3,
  attractTextColor: '#a0c8d0',

  // Presets disponibles para rotar en cada reset.
  presets: ['coral', 'mitosis', 'waves', 'maze', 'rings'] as PresetName[],
} as const;
