// ===========================================================================
// constants.ts — "Constelación CAUCE"
//
// Reconstrucción total de la experiencia inicial. Una nube viva de miles de
// partículas luminosas de agua que se ENSAMBLAN formando el logo CAUCE. Al tocar
// (multitouch) cada dedo dispersa las partículas en remolinos y ondas de choque;
// al soltar, la corriente las devuelve y el logo se REFORMA. Fondo de agua
// profunda con gradiente y cáusticas muy sutiles. Glow con bloom.
//
// Todo el tuning numérico vive acá. Las notas // TUNING marcan lo que conviene
// bajar primero si la GPU integrada del kiosko no llega a 60fps.
// ===========================================================================

// Paleta "agua luminosa": cianes, teales, aguamarinas y blancos azulados.
export const PALETTE = {
  // Fondo (abismo acuático)
  deepCenter: '#0a2e38', // centro apenas más claro
  deepEdge: '#02090d', // bordes casi negros
  caustic: '#0e4b57', // tinte de la luz refractada bajo el agua

  // Partículas del logo — SIEMPRE AZULES, en tonos variados (del azul profundo
  // al celeste luminoso, con algún cian azulado para dar vida). Sin blancos ni
  // verdes: el logo debe leerse claramente como azul.
  logo: [
    '#1e5fd0', // azul profundo
    '#1b6ef5', // azul brillante
    '#2f8fff', // azul cielo
    '#4aa8ff', // celeste
    '#57c9ff', // celeste claro
    '#89e0ff', // azul pálido luminoso
    '#2ad0e6', // cian azulado (acento)
    '#3f7bff', // azul real
  ] as const,

  // Partículas ambientales (plancton tenue que llena el espacio)
  ambient: [
    '#0e4f6b',
    '#12657f',
    '#155f8f',
    '#1a6fa8',
  ] as const,
} as const;

export const CAUCE_CONSTANTS = {
  // --- Recuento de partículas ---
  // TUNING: principal palanca de rendimiento. logo + ambient = total.
  // Más partículas en el logo → contorno más denso y definido.
  logoParticleCount: 14000,
  ambientParticleCount: 2000,

  // --- Tamaño de partículas (px CSS; el shader lo multiplica por el pixelRatio) ---
  // Partículas de logo más pequeñas → bordes más nítidos (más "definido").
  logoSizeMin: 1.3,
  logoSizeMax: 3.0,
  ambientSizeMin: 1.0,
  ambientSizeMax: 2.2,

  // --- Logo (objetivo de ensamblaje) ---
  // El logo es ANCHO (aspecto ~1.81); en pantalla vertical lo limita el ancho.
  // Se escala al mayor tamaño que quepa dentro de logoMaxWidthFrac y logoHeightFrac.
  logoUrl: '/logo/logo%20cauce%20blanco%20completo.png',
  logoHeightFrac: 0.5, // tope de alto del logo / alto de pantalla
  logoMaxWidthFrac: 0.92, // tope de ancho del logo / ancho de pantalla (protagonista)
  logoCenterYFrac: 0.42, // centro vertical del logo (algo por encima del medio)
  logoJitter: 0.9, // px CSS de dispersión alrededor del punto exacto (menos = más nítido)

  // --- Cambio de tono animado (siempre dentro de los azules) ---
  toneSpeed: 0.6, // rad/s del vaivén de tono
  toneAmount: 0.5, // cuánto se desplaza el tono hacia el azul profundo y vuelve

  // --- Física del ensamblaje (resorte hacia "casa" + amortiguación) ---
  springStrength: 46, // aceleración hacia la posición objetivo (1/s^2)
  damping: 3.4, // amortiguación del movimiento (1/s); más alto = frena antes
  maxSpeed: 6000, // tope de velocidad (px/s) para estabilidad numérica

  // --- Respiración en reposo (el logo "vive" aunque nadie toque) ---
  breatheAmp: 5, // px CSS de vaivén
  breatheSpeed: 0.5, // rad/s

  // --- Interacción multitouch ---
  touchRadius: 260, // px CSS: radio de influencia de cada dedo
  touchRepulse: 34000, // fuerza de repulsión (dispersa las partículas)
  touchSwirl: 2.6, // componente tangencial → remolinos alrededor del dedo
  dragFling: 40, // cuánto arrastra el movimiento del dedo a las partículas

  // --- Onda de choque al tocar (pointerdown) ---
  shockDurationMs: 520, // vida de la onda
  shockSpeed: 2600, // px/s a la que se expande el anillo
  shockThickness: 180, // px CSS de grosor del anillo
  shockStrength: 26000, // empuje del anillo

  // --- Brillo dinámico: las partículas lejos de casa brillan más (energía) ---
  energyBrightness: 0.9, // cuánto sube el alfa con la energía
  energyDistanceRef: 220, // px de distancia a casa para "energía máxima"

  // --- Fondo (cáusticas animadas muy tenues) ---
  causticScale: 3.0,
  causticSpeed: 0.06,
  causticOpacity: 0.06,
} as const;

// Bloom (post-procesado). Flag para desactivarlo fácil en el kiosko real.
export const ENABLE_BLOOM = true;
export const BLOOM = {
  strength: 0.7, // glow presente pero sin quemar todo a blanco
  radius: 0.5,
  threshold: 0.2, // las partículas brillantes florecen
  // TUNING: fracción de resolución a la que se calcula el bloom. 0.5 cuida la
  // GPU integrada; subir a 1.0 si sobra rendimiento y se quiere más nitidez.
  resolutionScale: 0.5,
} as const;
