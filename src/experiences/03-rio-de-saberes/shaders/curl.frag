// curl.frag — vorticidad (rotacional) del campo de velocidad. Mide cuánto "gira"
// el fluido en cada punto; la usa el confinamiento de vorticidad.
precision highp float;

varying vec2 vUv;

uniform sampler2D uVelocity;
uniform vec2 uTexelSize;

void main() {
  float L = texture2D(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).y;
  float R = texture2D(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).y;
  float T = texture2D(uVelocity, vUv + vec2(0.0, uTexelSize.y)).x;
  float B = texture2D(uVelocity, vUv - vec2(0.0, uTexelSize.y)).x;
  float curl = R - L - T + B;
  gl_FragColor = vec4(0.5 * curl, 0.0, 0.0, 1.0);
}
