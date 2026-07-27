// splat.frag — inyecta una gota gaussiana de velocidad o tinte en el target.
//
// Modos (vía uniforms):
//   - uStretch: corrección de aspecto (gota redonda). 0 → FRANJA a todo el ancho.
//   - uRadial: > 0 → velocidad RADIAL saliente (toque estático: onda expansiva).
//   - uThread: > 0.5 → modula la franja en "hilos" verticales de intensidad
//     variable (chorros de la cascada), con value-noise sobre x animado en t.
precision highp float;

varying vec2 vUv;

uniform sampler2D uTarget;
uniform vec2 uPoint;
uniform vec3 uColor;
uniform float uRadius;
uniform float uStretch;
uniform float uRadial;
uniform float uThread;
uniform float uTime;

float hash(float n) { return fract(sin(n) * 43758.5453123); }
float vnoise(float x) {
  float i = floor(x);
  float f = fract(x);
  return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
}
// Hilos: columnas irregulares (dos frecuencias) que se desplazan lentamente.
float threads(float x, float t) {
  float n = vnoise(x * 9.0 + t * 0.35);
  n = mix(n, vnoise(x * 22.0 - t * 0.22), 0.5);
  return n;
}

void main() {
  vec2 p = vUv - uPoint;
  p.x *= uStretch;
  float s = exp(-dot(p, p) / uRadius);

  if (uThread > 0.5) {
    s *= 0.25 + 1.5 * threads(vUv.x, uTime); // intensidad por columna
  }

  vec3 base = texture2D(uTarget, vUv).xyz;
  vec3 add = uColor * s;

  if (uRadial > 0.5) {
    vec2 dir = normalize(vUv - uPoint + vec2(1e-5));
    add = vec3(dir * uRadial * s, 0.0);
  }

  gl_FragColor = vec4(base + add, 1.0);
}
