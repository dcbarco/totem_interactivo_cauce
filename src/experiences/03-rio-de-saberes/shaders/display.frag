// display.frag — "Agua Bioluminiscente".
//
// Agua azul cobalto saturada (gradiente vertical) + cáusticas cian brillantes
// (filamentos finos, alto contraste) + tinte de los toques + VÓRTICE central
// iridiscente que gira y pulsa + logo integrado + ondas de luz de los toques.
precision highp float;

varying vec2 vUv;

uniform sampler2D uDye;
uniform sampler2D uVelocity;
uniform sampler2D uLogo;
uniform float uTime;
uniform float uAspect; // ancho/alto del canvas

uniform vec3 uWaterTop;
uniform vec3 uWaterBottom;
uniform vec3 uCaustic;
uniform float uCausticIntensity;
uniform float uSpeedMax;

uniform vec2 uVortex; // centro del logo (UV)

uniform float uLogoAspect;
uniform float uLogoSize;
uniform float uLogoOpacity;

#define MAX_RIPPLES 8
uniform int uRippleCount;
uniform vec3 uRipples[MAX_RIPPLES]; // x, y (UV), edad normalizada 0..1

// --- Simplex noise 2D (Ashima / Gustavson, dominio público) ---
vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 Cc = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, Cc.yy));
  vec2 x0 = v - i + dot(i, Cc.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + Cc.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * Cc.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// FBM de 2 octavas a partir del simplex (para deformar el dominio y las vetas).
float fbm2(vec2 p) {
  return snoise(p) * 0.65 + snoise(p * 2.1 + 4.3) * 0.35;
}

void main() {
  float t = uTime;
  // Coordenadas corregidas por aspecto (features redondos, no estirados).
  vec2 auv = vec2(vUv.x * uAspect, vUv.y);
  float depthT = vUv.y; // 1 = superficie (arriba), 0 = profundo (abajo)

  // ===================================================================
  //  CORRIENTE — FBM con WARP DE DOMINIO que fluye hacia abajo.
  //  La deformación del dominio crea remolinos suaves y coherentes (no caos),
  //  y el desplazamiento en +y hace que TODO baje como la corriente de un río.
  // ===================================================================
  float scroll = t * 0.05;                       // velocidad de la corriente
  vec2 baseP = auv * 2.2 + vec2(0.0, scroll);
  // Warp de dominio: desplaza las coordenadas con noise de baja frecuencia.
  vec2 warp = vec2(snoise(baseP), snoise(baseP + 21.7));   // 2 snoise
  // Coordenadas warpeadas, ESTIRADAS en Y → vetas verticales de flujo.
  vec2 quv = auv * vec2(2.3, 1.1) + warp * 0.6 + vec2(0.0, scroll * 1.35);
  float current = fbm2(quv);                     // 2 snoise (vetas principales)
  float current2 = snoise(quv * 1.9 + vec2(0.0, scroll * 2.1) + 9.0); // 1 snoise

  // --- Color base: profundidad + volumen dado por la corriente ---
  vec3 col = mix(uWaterBottom, uWaterTop, depthT);
  col += (uWaterTop - uWaterBottom) * current * 0.55;         // crestas/valles
  col += uWaterTop * 0.10 * smoothstep(0.6, 1.0, depthT);     // luz de superficie

  // --- Cáusticas: filamentos brillantes que FLUYEN con la corriente ---
  // Líneas finas en los cruces por cero (ridged), entrelazando dos familias.
  float caustic = pow(1.0 - abs(current), 7.0)
                + 0.55 * pow(1.0 - abs(current2), 9.0);
  vec3 causticCol = mix(uCaustic, vec3(0.85, 0.97, 1.0), smoothstep(0.7, 1.2, caustic) * 0.6);
  col += causticCol * caustic * uCausticIntensity;
  // Realce especular sutil en las crestas (superficie del agua en movimiento).
  col += uCaustic * smoothstep(0.55, 0.95, current) * 0.10;

  // --- Tinte de los toques (fluido) sobre el agua ---
  vec3 dye = texture2D(uDye, vUv).rgb;
  float dyeL = max(dye.r, max(dye.g, dye.b));
  col += dye * 1.2;
  col += vec3(0.82, 0.95, 1.0) * smoothstep(0.7, 1.5, dyeL) * 0.12;
  // Brillo por velocidad SÓLO en las estelas de tinta (sin jitter global).
  float speed = length(texture2D(uVelocity, vUv).xy);
  col += uCaustic * smoothstep(0.5 * uSpeedMax, uSpeedMax, speed) * dyeL * 0.5;

  // --- Logo integrado (sutil, teñido cian; usa su alfa). ---
  vec2 luv = vUv - uVortex;
  luv.x *= uAspect;
  luv.x /= (uLogoSize * uLogoAspect);
  luv.y /= uLogoSize;
  luv += 0.5;
  if (luv.x >= 0.0 && luv.x <= 1.0 && luv.y >= 0.0 && luv.y <= 1.0) {
    float lm = texture2D(uLogo, luv).a;
    col += uCaustic * lm * uLogoOpacity;
  }

  // --- Ondas de toque: anillos de luz que se expanden y desvanecen. ---
  for (int i = 0; i < MAX_RIPPLES; i++) {
    if (i >= uRippleCount) break;
    vec3 rp = uRipples[i];
    vec2 rd = vUv - rp.xy;
    rd.x *= uAspect;
    float rr = length(rd);
    float radius = rp.z * 0.32;
    float ring = exp(-pow((rr - radius) * 42.0, 2.0)) * (1.0 - rp.z);
    col += uCaustic * ring * 0.9;
  }

  // --- Viñeta (profundidad / foco), elíptica según el aspecto. ---
  vec2 vd = (vUv - 0.5) * vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0));
  float d = length(vd);
  col *= 1.0 - smoothstep(0.42, 1.05, d) * 0.5;

  gl_FragColor = vec4(col, 1.0);
}
