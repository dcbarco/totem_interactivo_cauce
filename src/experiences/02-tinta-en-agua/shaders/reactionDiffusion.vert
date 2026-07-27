// Vertex passthrough para quad a pantalla completa (clip-space directo).
// El frag usa gl_FragCoord para alinearse exactamente con la grilla de texels.
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
