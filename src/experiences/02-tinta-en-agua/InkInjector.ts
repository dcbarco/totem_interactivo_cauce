// ===========================================================================
// InkInjector.ts — inyecta tinta (y siembra) sobre el estado de la simulación.
//
// Renderiza un quad a pantalla completa con un shader que, para cada punto
// activo, sube B y graba el índice de color dentro de un círculo. Con blank=true
// parte de agua limpia (A=1, B=0) → se usa para (re)sembrar.
//
// Los puntos se pasan en arrays uniform de tamaño fijo (MAX_POINTS). Se procesa
// en lotes si llegan más de los que caben.
// ===========================================================================

import {
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
  type Texture,
} from 'three';

import injectVert from './shaders/inject.vert?raw';
import injectFrag from './shaders/inject.frag?raw';
import { TINTA_CONSTANTS, INK_PALETTE } from './constants.ts';

const MAX = TINTA_CONSTANTS.maxInjectPoints; // = 16 (debe coincidir con el shader)
const COLOR_MAX = INK_PALETTE.length - 1; // normaliza el índice de color a 0..1

// Un punto de inyección: posición en UV de la simulación, radio (UV) e índice
// de color (0..7).
export interface InjectPoint {
  u: number;
  v: number;
  radius: number;
  colorIndex: number;
}

export class InkInjector {
  private readonly material: ShaderMaterial;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh;

  // Arrays uniform preasignados (evita GC).
  private readonly points: Vector3[] = [];
  private readonly colorIdx = new Float32Array(MAX);

  constructor(simWidth: number, simHeight: number) {
    for (let i = 0; i < MAX; i++) this.points.push(new Vector3());

    this.material = new ShaderMaterial({
      vertexShader: injectVert,
      fragmentShader: injectFrag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPrevState: { value: null },
        uResolution: { value: new Vector2(simWidth, simHeight) },
        uBlank: { value: 0 },
        uCount: { value: 0 },
        uPoints: { value: this.points },
        uColorIdx: { value: this.colorIdx },
      },
    });

    this.quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  // Inyecta los puntos sobre prevTex y escribe en targetRT. Si blank, ignora
  // prevTex y parte de agua limpia (sembrado/reset).
  private pass(
    renderer: WebGLRenderer,
    prevTex: Texture | null,
    targetRT: WebGLRenderTarget,
    pts: InjectPoint[],
    blank: boolean,
  ): void {
    const count = Math.min(pts.length, MAX);
    for (let i = 0; i < count; i++) {
      const p = pts[i]!;
      this.points[i]!.set(p.u, p.v, p.radius);
      this.colorIdx[i] = p.colorIndex / COLOR_MAX; // 0..N-1 → 0..1
    }
    this.material.uniforms.uPrevState!.value = prevTex;
    this.material.uniforms.uBlank!.value = blank ? 1 : 0;
    this.material.uniforms.uCount!.value = count;

    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(targetRT);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(prev);
  }

  // Inyecta puntos de tinta del usuario. Devuelve true si escribió algo (para
  // que la experiencia haga swap del ping-pong).
  inject(
    renderer: WebGLRenderer,
    prevTex: Texture,
    targetRT: WebGLRenderTarget,
    pts: InjectPoint[],
  ): boolean {
    if (pts.length === 0) return false;
    // Lotes de MAX si hiciera falta (raro): el primero lee prevTex; el resto
    // encadenaría, pero como la experiencia hace swap por lote, aquí basta el
    // primer lote por frame (los toques sobrantes se atienden el frame próximo).
    this.pass(renderer, prevTex, targetRT, pts.slice(0, MAX), false);
    return true;
  }

  // Siembra desde agua limpia (reset): escribe directamente sobre targetRT.
  seed(renderer: WebGLRenderer, targetRT: WebGLRenderTarget, seeds: InjectPoint[]): void {
    this.pass(renderer, null, targetRT, seeds.slice(0, MAX), true);
  }

  destroy(): void {
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
