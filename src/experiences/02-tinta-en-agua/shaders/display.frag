// ===========================================================================
// display.frag — mapea el estado de la simulación a una imagen visible.
//
// Donde hay tinta (B alto): color de la paleta según el índice guardado, con
// brillo proporcional a B. Donde solo hay agua (B bajo): fondo oscuro. La
// transición es suave (smoothstep). Un highlight basado en el laplaciano de B
// da sensación de volumen (los "picos" de tinta brillan un poco más).
// ===========================================================================

precision highp float;

#define PALETTE_SIZE 16

uniform sampler2D uState;
uniform vec2 uSimResolution; // tamaño de la simulación
uniform vec3 uBackground;
uniform vec3 uColors[PALETTE_SIZE];

// Logo central que se revela cuando la tinta pasa por su área.
uniform sampler2D uLogoMask; // logo sobre transparente (se usa el alpha)
uniform float uLogoSize; // alto del logo / alto de pantalla
uniform float uLogoAspect; // ancho/alto del logo (proporción nativa)
uniform float uAspect; // ancho/alto del canvas
uniform vec3 uLogoColor;
uniform float uLogoHint; // visibilidad tenue sin tinta encima

varying vec2 vUv;

// Color de la paleta por índice entero (selección portable, sin indexado
// dinámico de uniforms).
vec3 paletteAt(int idx) {
  vec3 c = uColors[0];
  for (int i = 0; i < PALETTE_SIZE; i++) {
    if (i == idx) c = uColors[i];
  }
  return c;
}

// Color INTERPOLADO: el índice (0..1 → 0..N-1) se mezcla entre los dos colores
// adyacentes de la paleta → gradientes y mezclas suaves, sin bandas duras.
vec3 pickColor(float colIdx) {
  float f = clamp(colIdx, 0.0, 1.0) * float(PALETTE_SIZE - 1);
  int i0 = int(floor(f));
  int i1 = i0 + 1;
  if (i1 > PALETTE_SIZE - 1) i1 = PALETTE_SIZE - 1;
  return mix(paletteAt(i0), paletteAt(i1), f - float(i0));
}

void main() {
  vec4 s = texture2D(uState, vUv);
  float B = s.g;
  vec3 ink = pickColor(s.b);

  // Perfiles suaves de la tinta en el agua.
  float mask = smoothstep(0.05, 0.20, B); // borde líquido (transición orgánica)
  float density = smoothstep(0.10, 0.55, B); // densidad de la tinta
  float core = smoothstep(0.55, 0.95, B); // núcleo más concentrado

  // Tinta translúcida sobre agua profunda: a poca densidad es un velo tenue del
  // color (se ve el agua a través); al concentrarse, el color se asienta y se
  // "profundiza" un poco, como tinta densa vista a través del agua. Sin blancos.
  vec3 col = mix(uBackground, ink, mask);
  col += ink * density * 0.5; // realce de color por densidad
  col = mix(col, ink * 0.8, core * 0.45); // el núcleo denso gana profundidad

  // --- Logo central (proporción nativa), se revela bajo la tinta ---
  vec2 p = vUv - 0.5;
  p.x *= uAspect; // a unidades de altura de pantalla
  vec2 luv;
  luv.x = p.x / (uLogoSize * uLogoAspect) + 0.5;
  luv.y = p.y / uLogoSize + 0.5;
  float logo = 0.0;
  if (luv.x >= 0.0 && luv.x <= 1.0 && luv.y >= 0.0 && luv.y <= 1.0) {
    logo = texture2D(uLogoMask, luv).a;
  }
  float reveal = logo * smoothstep(0.06, 0.22, B); // se revela donde hay tinta
  col = mix(col, uLogoColor, reveal * 0.9);
  col += uLogoColor * logo * uLogoHint; // hint (0 por defecto)

  gl_FragColor = vec4(col, 1.0);
}
