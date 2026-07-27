// clear.frag — multiplica un buffer por un escalar. Se usa para atenuar la
// presión antes de cada solve (estabilidad) y para limpiar buffers a 0.
precision highp float;

varying vec2 vUv;

uniform sampler2D uTexture;
uniform float uValue;

void main() {
  gl_FragColor = uValue * texture2D(uTexture, vUv);
}
