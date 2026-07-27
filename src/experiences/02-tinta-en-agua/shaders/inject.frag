// ===========================================================================
// inject.frag — inyecta gotas de tinta en el estado de la simulación.
//
// Lee el estado anterior y, para cada punto de inyección activo, sube B hacia 1
// dentro de un círculo (en UV, corregido por aspecto para que sea redondo) y
// graba el índice de color de esa gota. Se usa también para SEMBRAR: con
// uBlank=1 ignora el estado previo y parte de agua limpia (A=1, B=0).
//
// Los puntos llegan en arrays uniform (tope MAX_POINTS por pasada):
//   uPoints[i] = vec3(u, v, radio)   uColorIdx[i] = índice 0..1
// ===========================================================================

precision highp float;

#define MAX_POINTS 16

uniform sampler2D uPrevState;
uniform vec2 uResolution; // tamaño de la simulación (px) → para el aspecto
uniform float uBlank; // 1.0 = partir de agua limpia (sembrar); 0.0 = leer previo
uniform int uCount;
uniform vec3 uPoints[MAX_POINTS]; // (u, v, radio)
uniform float uColorIdx[MAX_POINTS];

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float aspect = uResolution.x / uResolution.y;

  vec4 s = uBlank > 0.5 ? vec4(1.0, 0.0, 0.0, 0.0) : texture2D(uPrevState, uv);

  float addB = 0.0;
  float col = s.b;
  for (int i = 0; i < MAX_POINTS; i++) {
    if (i >= uCount) break;
    vec3 p = uPoints[i];
    vec2 diff = uv - p.xy;
    diff.x *= aspect; // círculo redondo en pantalla
    float infl = smoothstep(p.z, 0.0, length(diff)); // 1 centro → 0 borde
    if (infl > addB) {
      addB = infl;
      col = uColorIdx[i];
    }
  }

  float newB = max(s.g, addB);
  float newCol = addB > 0.01 ? col : s.b;
  float newInk = max(s.a, addB);

  gl_FragColor = vec4(s.r, newB, newCol, newInk);
}
