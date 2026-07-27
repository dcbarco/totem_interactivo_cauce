// Vertex passthrough compartido por todos los pases de la simulación
// (siempre es un quad a pantalla completa, en clip-space directo).
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
