// Vertex passthrough para quad a pantalla completa (clip-space directo).
// Pasa el uv para muestrear el estado de la simulación (upscale bilinear).
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
