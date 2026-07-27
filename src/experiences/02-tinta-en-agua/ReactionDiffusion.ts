// ===========================================================================
// ReactionDiffusion.ts — simulación Gray-Scott en GPU (ping-pong).
//
// Mantiene dos RenderTargets a baja resolución (read/write) y, en cada step(),
// lee uno y escribe el otro aplicando el fragment shader de RD; luego los
// intercambia. El estado vive en GPU: nunca se lee de vuelta a CPU.
//
// El sembrado/limpieza y la inyección de tinta los hace InkInjector sobre estos
// mismos targets (de ahí los getters read/write y swap()).
// ===========================================================================

import {
  FloatType,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
  type WebGLRenderTarget,
  type TextureDataType,
} from 'three';

import rdVert from './shaders/reactionDiffusion.vert?raw';
import rdFrag from './shaders/reactionDiffusion.frag?raw';
import type { RenderTargetPool } from '../../core/RenderTargetPool.ts';

export class ReactionDiffusion {
  readonly type: TextureDataType;

  private readonly pool: RenderTargetPool;
  private readonly width: number;
  private readonly height: number;

  private rtRead: WebGLRenderTarget;
  private rtWrite: WebGLRenderTarget;

  private readonly material: ShaderMaterial;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh;

  constructor(renderer: WebGLRenderer, pool: RenderTargetPool, width: number, height: number) {
    this.pool = pool;
    this.width = width;
    this.height = height;

    // Tipo del RenderTarget. Usamos FloatType (máxima precisión para Gray-Scott)
    // solo si además se puede FILTRAR linealmente (OES_texture_float_linear); de
    // lo contrario LinearFilter daría texturas incompletas. HalfFloatType es
    // renderizable y filtrable de forma nativa en WebGL2 → fallback seguro.
    const gl2 = renderer.capabilities.isWebGL2;
    const floatRenderable = gl2 && renderer.extensions.has('EXT_color_buffer_float');
    const floatLinear = renderer.extensions.has('OES_texture_float_linear');
    this.type = floatRenderable && floatLinear ? FloatType : HalfFloatType;

    const opts = {
      type: this.type,
      format: RGBAFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter, // upscale bilinear al canvas final
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rtRead = pool.acquire(width, height, opts);
    this.rtWrite = pool.acquire(width, height, opts);

    this.material = new ShaderMaterial({
      vertexShader: rdVert,
      fragmentShader: rdFrag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPrevState: { value: null },
        uResolution: { value: new Vector2(width, height) },
        uDA: { value: 1.0 },
        uDB: { value: 0.5 },
        uFeed: { value: 0.0545 },
        uKill: { value: 0.062 },
        uDt: { value: 1.0 },
        uDissipation: { value: 0.0 },
        uInkDecay: { value: 1.0 },
      },
    });

    this.quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  // Parámetros del preset activo (f puede venir atenuado por el fade de reset).
  setParams(dA: number, dB: number, f: number, k: number, dt: number): void {
    this.material.uniforms.uDA!.value = dA;
    this.material.uniforms.uDB!.value = dB;
    this.material.uniforms.uFeed!.value = f;
    this.material.uniforms.uKill!.value = k;
    this.material.uniforms.uDt!.value = dt;
  }

  // Disipación global (recuperación de fertilidad de A). Constante.
  setDissipation(value: number): void {
    this.material.uniforms.uDissipation!.value = value;
  }

  // Decaimiento de la energía de la tinta por paso (vida finita). Constante.
  setInkDecay(value: number): void {
    this.material.uniforms.uInkDecay!.value = value;
  }

  // Un paso de simulación: read → write, luego swap.
  step(renderer: WebGLRenderer): void {
    this.material.uniforms.uPrevState!.value = this.rtRead.texture;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rtWrite);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(prev);
    this.swap();
  }

  // Intercambia los targets (lo usa también InkInjector tras inyectar/sembrar).
  swap(): void {
    const tmp = this.rtRead;
    this.rtRead = this.rtWrite;
    this.rtWrite = tmp;
  }

  // Target que se lee actualmente (su textura es el estado vigente).
  get readTarget(): WebGLRenderTarget {
    return this.rtRead;
  }
  // Target sobre el que escribir (inyección/sembrado).
  get writeTarget(): WebGLRenderTarget {
    return this.rtWrite;
  }
  get texture() {
    return this.rtRead.texture;
  }
  get resolution(): Vector2 {
    return new Vector2(this.width, this.height);
  }

  destroy(): void {
    this.pool.release(this.rtRead);
    this.pool.release(this.rtWrite);
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
