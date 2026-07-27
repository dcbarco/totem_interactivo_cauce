// advection.frag — advección semi-lagrangiana (método de Stam).
// Cada punto retrocede según la velocidad local y muestrea la fuente ahí. La
// interpolación bilinear del sampler hace de difusión numérica implícita. La
// disipación atenúa el campo (velocidad o tinte) en cada paso.
precision highp float;

varying vec2 vUv;

uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uDissipation;

void main() {
  vec2 vel = texture2D(uVelocity, vUv).xy;
  vec2 coord = vUv - uDt * vel * uTexelSize;
  gl_FragColor = uDissipation * texture2D(uSource, coord);
  gl_FragColor.a = 1.0;
}
