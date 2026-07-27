// ===========================================================================
// reactionDiffusion.frag — un paso de la simulación Gray-Scott con VIDA FINITA.
//
// Estado (RGBA del RenderTarget):
//   R = A (sustancia A)         G = B (sustancia B = "tinta")
//   B = índice de color         A = energía/edad de la tinta (1 reciente → 0)
//
// Gray-Scott estándar:
//   A' = A + (dA·∇²A − A·B² + f·(1−A))·dt
//   B' = B + (dB·∇²B + A·B² − (k+f)·B)·dt
//
// PROBLEMA del Gray-Scott puro: el preset coral forma patrones ESTÁTICOS que
// saturan la pantalla y agotan A (la tinta nueva ya no reacciona). SOLUCIÓN:
// cada tinta lleva una "energía" que decae con el tiempo y limita B; al agotarse
// la tinta se desvanece (se dispersa y desaparece), la pantalla vuelve a negro y
// A recupera fertilidad para que la tinta nueva SIEMPRE reaccione. El color y la
// energía se "arrastran" con el frente de tinta (vecino directo con mayor B).
// ===========================================================================

precision highp float;

uniform sampler2D uPrevState;
uniform vec2 uResolution;
uniform float uDA;
uniform float uDB;
uniform float uFeed;
uniform float uKill;
uniform float uDt;
uniform float uDissipation; // recuperación de A (fertilidad)
uniform float uInkDecay; // decaimiento de la energía de la tinta (vida finita)

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 texel = 1.0 / uResolution;

  vec4 c = texture2D(uPrevState, uv);
  vec4 l = texture2D(uPrevState, uv - vec2(texel.x, 0.0));
  vec4 r = texture2D(uPrevState, uv + vec2(texel.x, 0.0));
  vec4 d = texture2D(uPrevState, uv - vec2(0.0, texel.y));
  vec4 u = texture2D(uPrevState, uv + vec2(0.0, texel.y));
  vec4 dl = texture2D(uPrevState, uv + vec2(-texel.x, -texel.y));
  vec4 dr = texture2D(uPrevState, uv + vec2(texel.x, -texel.y));
  vec4 ul = texture2D(uPrevState, uv + vec2(-texel.x, texel.y));
  vec4 ur = texture2D(uPrevState, uv + vec2(texel.x, texel.y));

  float A = c.r;
  float B = c.g;

  float lapA = -A + 0.2 * (l.r + r.r + d.r + u.r) + 0.05 * (dl.r + dr.r + ul.r + ur.r);
  float lapB = -B + 0.2 * (l.g + r.g + d.g + u.g) + 0.05 * (dl.g + dr.g + ul.g + ur.g);

  float reaction = A * B * B;
  float newA = A + (uDA * lapA - reaction + uFeed * (1.0 - A)) * uDt;
  float newB = B + (uDB * lapB + reaction - (uKill + uFeed) * B) * uDt;

  // Energía: hereda del frente (vecino directo con mayor B, incl. el centro),
  // así la edad de la tinta avanza con ella.
  float maxB = B;
  float en = c.a;
  if (l.g > maxB) { maxB = l.g; en = l.a; }
  if (r.g > maxB) { maxB = r.g; en = r.a; }
  if (d.g > maxB) { maxB = d.g; en = d.a; }
  if (u.g > maxB) { maxB = u.g; en = u.a; }

  // Color: promedio ponderado por B, pero con el CENTRO muy pesado (cw). Así el
  // color es "pegajoso" y casi no difunde: la mezcla entre dos tintas queda
  // acotada a la delgada zona de contacto (gradiente limpio) en vez de lavarse y
  // emborronarse al promediarse 6 veces por frame. El frente que avanza (B bajo
  // en el centro) sí hereda el color del vecino dominante → coloreado suave.
  float cw = 5.0;
  float wsum = cw * B + l.g + r.g + d.g + u.g;
  float col = wsum > 0.0001
    ? (cw * B * c.b + l.g * l.b + r.g * r.b + d.g * d.b + u.g * u.b) / wsum
    : c.b;

  // La energía decae → la tinta tiene vida finita.
  float energy = en * uInkDecay;
  // B limitado por la energía: al agotarse, la tinta se desvanece aunque la
  // reacción quisiera sostenerla (evita el estado lleno y estático).
  newB *= smoothstep(0.0, 0.2, energy);

  // Donde la tinta se fue, A recupera fertilidad (para que la nueva reaccione).
  newA += (1.0 - newA) * uDissipation;

  newA = clamp(newA, 0.0, 1.0);
  newB = clamp(newB, 0.0, 1.0);

  gl_FragColor = vec4(newA, newB, col, energy);
}
