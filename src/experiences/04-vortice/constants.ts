// ===========================================================================
// constants.ts — "Vórtice"
//
// Interacción inspirada en un vórtice de partículas: miles de destellos
// dispuestos en anillos espirales que giran formando un túnel con un agujero
// oscuro al centro. La energía succiona las partículas hacia adentro y luego las
// hace ESTALLAR en estelas radiales (efecto warp), para después reformarse.
//
// Clave visual: cada partícula se dibuja como un pequeño TRAZO (LineSegments)
// orientado según su velocidad → dash corto en calma, estela larga al estallar.
// Adaptado a los azules de CAUCE y a multitouch.
// ===========================================================================

export const PALETTE = {
  // Fondo (abismo)
  bgCenter: '#07202a',
  bgEdge: '#01060a',

  // Trazos: azules variados, del profundo al celeste luminoso.
  colors: [
    '#1e6fe0', // azul
    '#2f9bff', // azul cielo
    '#4ab8ff', // celeste
    '#7ad4ff', // celeste claro
    '#a9e9ff', // azul pálido luminoso
    '#2ad0e6', // cian azulado (acento)
  ] as const,
  // Realce cerca del centro (blanco azulado, como el núcleo del vórtice).
  coreHighlight: '#e6f8ff',
} as const;

export const VORTICE = {
  // --- Geometría del vórtice ---
  rings: 64, // anillos concéntricos (más separados → se distinguen)
  perRing: 155, // trazos por anillo (total ≈ rings * perRing)
  rInnerFrac: 0.27, // radio del agujero central / radio exterior (hueco para el logo)
  rOuterFrac: 0.46, // radio exterior / min(ancho, alto) de pantalla
  radiusPow: 0.9, // distribución radial (denso hacia el centro)
  ringTwist: 0.13, // rad de giro añadido por anillo → brazos espirales (suave)
  innerSwirl: 0.55, // giro extra hacia el centro (sensación de túnel/log-espiral)
  jitterAngle: 0.008,
  jitterRadius: 0.0015,

  // --- Rotación ---
  baseOmega: 0.24, // rad/s de rotación rígida
  spinBoost: 2.4, // rotación extra mientras está cargado
  flingDamp: 1.6, // amortiguación del impulso de giro por arrastre (1/s)
  flingGain: 1.4, // cuánto giro aporta arrastrar el dedo alrededor del centro

  // --- Dinámica radial (resorte a "casa" + succión + estallido) ---
  radialSpring: 9, // fuerza de retorno al radio base (1/s^2)
  radialDamp: 2.6, // amortiguación radial (1/s)
  chargePull: 0.42, // fracción que la carga succiona hacia el centro
  chargeEase: 2.2, // velocidad de subida/bajada de la carga
  burstImpulse: 1000, // impulso hacia afuera al estallar (px CSS/s)
  burstInnerBoost: 1.8, // el centro estalla con más fuerza

  // --- Trazos (dash → estela) ---
  streakScale: 0.028, // velocidad(px/s) → longitud del trazo (px)
  streakMin: 2.5, // px CSS: longitud mínima (dash en calma, casi punto)
  streakMax: 80, // px CSS: longitud máxima (estela warp)
  headAlpha: 0.7, // opacidad de la cabeza del trazo
  tailAlpha: 0.05, // opacidad de la cola (comet)
  energyBright: 0.6, // brillo extra por energía (movimiento)
  energyRef: 500, // px/s de velocidad radial para "energía máxima"

  // --- Interacción táctil ---
  centerEase: 3.5, // el vórtice sigue el centroide de los toques
  tapMaxMs: 260, // un toque más corto que esto es "tap" → estallido directo
  releaseBurstCharge: 0.35, // carga mínima al soltar para disparar estallido

  // --- Ciclo automático en attract (reproduce el video solo) ---
  autoCycleMs: 9000, // periodo del ciclo carga→estallido→calma
  autoChargeMs: 3400, // tiempo cargando (succión)
  autoHoldMs: 600, // pausa en el pico antes de estallar

  // --- Logo central (el "ojo" del vórtice; reacciona a la energía) ---
  logoUrl: '/logo/logo%20cauce%20blanco%20completo.png',
  logoHeightFrac: 0.4, // alto del logo / min(ancho, alto) de pantalla
  logoBaseOpacity: 0.32, // opacidad en calma (bajo: additivo + bloom lo aclaran)
  logoChargeGlow: 0.22, // brillo extra con la carga
  logoChargeScale: 0.18, // cuánto crece con la carga (energizado)
  logoFlashDecay: 3.6, // decaimiento del destello del estallido (1/s)
  logoColor: '#dff4ff', // tinte (blanco azulado, agua luminosa)

  // --- Fondo: cáusticas de agua girando con el vórtice (relación con el agua) ---
  bgCausticIntensity: 0.16,
  bgCausticSpeed: 0.05,

  // --- Bloom ---
  ENABLE_BLOOM: true,
  bloomStrength: 0.85,
  bloomRadius: 0.5,
  bloomThreshold: 0.15,
  bloomResolutionScale: 0.5,
} as const;
