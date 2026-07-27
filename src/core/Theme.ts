// ===========================================================================
// Theme.ts — paleta y tokens de marca CAUCE
// Extraído del manual de marca. Es la única fuente de verdad para colores,
// tipografías, tiempos y zonas seguras del kiosko.
// ===========================================================================

export const THEME = {
  colors: {
    // Paleta principal
    orange: '#ea580c',
    brown: '#6d432d',
    darkRed: '#6d432d',
    yellow: '#f2c744',
    teal: '#2b8190',
    cream: '#faf6db',
    darkTeal: '#0d3d3d',

    // Acentos para gradientes / estaciones
    lightGreen: '#e0f379',
    green: '#70f34f',
    lightBlue: '#92bbd4',
    purple: '#6646f0',
    lightPurple: '#c786e5',
    oliveGreen: '#759b0a',
    chartreuse: '#daee2e',
    peach: '#fff96a',
    mintGreen: '#c1f28b',
  },
  fonts: {
    display: '"Special Gothic Expanded One", system-ui, sans-serif',
    heading: '"Space Grotesk", system-ui, sans-serif',
    body: '"Plus Jakarta Sans", system-ui, sans-serif',
  },
  // Margen interno donde el IR touch puede tener zona muerta
  safeArea: {
    top: 40,
    right: 40,
    bottom: 40,
    left: 40,
  },
  // Tiempos en milisegundos
  timing: {
    inactivityThreshold: 30000, // 30s sin tocar → attract mode
    transitionDuration: 800, // fade entre experiencias
  },
} as const;

export type ThemeTokens = typeof THEME;

// Lista plana de colores de la paleta, útil para elegir uno al azar.
export const PALETTE: readonly string[] = Object.values(THEME.colors);

// Devuelve un color aleatorio de la paleta CAUCE.
export function randomPaletteColor(): string {
  const i = Math.floor(Math.random() * PALETTE.length);
  return PALETTE[i] ?? THEME.colors.cream;
}
