// ===========================================================================
// FluidSimulation.ts — simulación Navier-Stokes 2D en GPU (stable fluids).
//
// Mantiene los campos del fluido en RenderTargets de baja resolución y, cada
// frame, ejecuta el pipeline de Stam: confinamiento de vorticidad → proyección
// de presión (divergencia + Jacobi + resta de gradiente) → advección de
// velocidad y de tinte. La inyección de fuerzas/tinte (splats) la dispara la
// experiencia antes de step().
//
// Todo vive en GPU: nunca se lee de vuelta a CPU. Usa ping-pong para velocidad,
// tinte y presión.
// ===========================================================================

import {
  Color,
  HalfFloatType,
  FloatType,
  LinearFilter,
  NearestFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Texture,
  type TextureDataType,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';

import passthrough from './shaders/passthrough.vert?raw';
import advectionFrag from './shaders/advection.frag?raw';
import divergenceFrag from './shaders/divergence.frag?raw';
import pressureFrag from './shaders/pressure.frag?raw';
import gradientFrag from './shaders/gradient.frag?raw';
import splatFrag from './shaders/splat.frag?raw';
import curlFrag from './shaders/curl.frag?raw';
import vorticityFrag from './shaders/vorticity.frag?raw';
import clearFrag from './shaders/clear.frag?raw';
import { RIO_CONSTANTS } from './constants.ts';
import type { RenderTargetPool } from '../../core/RenderTargetPool.ts';

const C = RIO_CONSTANTS;

// Par de RenderTargets intercambiables (ping-pong).
interface PingPong {
  read: WebGLRenderTarget;
  write: WebGLRenderTarget;
}

function swap(pp: PingPong): void {
  const t = pp.read;
  pp.read = pp.write;
  pp.write = t;
}

export class FluidSimulation {
  readonly type: TextureDataType;

  private readonly renderer: WebGLRenderer;
  private readonly pool: RenderTargetPool;
  private readonly texel: Vector2;

  private readonly vel: PingPong;
  private readonly dye: PingPong;
  private readonly pressure: PingPong;
  private readonly divergence: WebGLRenderTarget;
  private readonly curl: WebGLRenderTarget;

  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh;

  private readonly mAdvection: ShaderMaterial;
  private readonly mDivergence: ShaderMaterial;
  private readonly mPressure: ShaderMaterial;
  private readonly mGradient: ShaderMaterial;
  private readonly mSplat: ShaderMaterial;
  private readonly mCurl: ShaderMaterial;
  private readonly mVorticity: ShaderMaterial;
  private readonly mClear: ShaderMaterial;

  constructor(renderer: WebGLRenderer, pool: RenderTargetPool, width: number, height: number) {
    this.renderer = renderer;
    this.pool = pool;
    this.texel = new Vector2(1 / width, 1 / height);

    // Half-float es renderizable y filtrable de forma nativa en WebGL2 (más
    // liviano). Float como respaldo.
    this.type = renderer.capabilities.isWebGL2 ? HalfFloatType : FloatType;

    const linOpts = {
      type: this.type,
      format: RGBAFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    const nearOpts = { ...linOpts, minFilter: NearestFilter, magFilter: NearestFilter };

    this.vel = { read: pool.acquire(width, height, linOpts), write: pool.acquire(width, height, linOpts) };
    this.dye = { read: pool.acquire(width, height, linOpts), write: pool.acquire(width, height, linOpts) };
    this.pressure = {
      read: pool.acquire(width, height, nearOpts),
      write: pool.acquire(width, height, nearOpts),
    };
    this.divergence = pool.acquire(width, height, nearOpts);
    this.curl = pool.acquire(width, height, nearOpts);

    const base = { depthTest: false, depthWrite: false, vertexShader: passthrough };
    this.mAdvection = new ShaderMaterial({
      ...base,
      fragmentShader: advectionFrag,
      uniforms: {
        uVelocity: { value: null },
        uSource: { value: null },
        uTexelSize: { value: this.texel },
        uDt: { value: C.simDt },
        uDissipation: { value: 1 },
      },
    });
    this.mDivergence = new ShaderMaterial({
      ...base,
      fragmentShader: divergenceFrag,
      uniforms: { uVelocity: { value: null }, uTexelSize: { value: this.texel } },
    });
    this.mPressure = new ShaderMaterial({
      ...base,
      fragmentShader: pressureFrag,
      uniforms: {
        uPressure: { value: null },
        uDivergence: { value: null },
        uTexelSize: { value: this.texel },
      },
    });
    this.mGradient = new ShaderMaterial({
      ...base,
      fragmentShader: gradientFrag,
      uniforms: {
        uPressure: { value: null },
        uVelocity: { value: null },
        uTexelSize: { value: this.texel },
      },
    });
    this.mSplat = new ShaderMaterial({
      ...base,
      fragmentShader: splatFrag,
      uniforms: {
        uTarget: { value: null },
        uPoint: { value: new Vector2() },
        uColor: { value: new Vector3() },
        uRadius: { value: C.splatRadius },
        uStretch: { value: 1 },
        uRadial: { value: 0 },
        uThread: { value: 0 },
        uTime: { value: 0 },
      },
    });
    this.mCurl = new ShaderMaterial({
      ...base,
      fragmentShader: curlFrag,
      uniforms: { uVelocity: { value: null }, uTexelSize: { value: this.texel } },
    });
    this.mVorticity = new ShaderMaterial({
      ...base,
      fragmentShader: vorticityFrag,
      uniforms: {
        uVelocity: { value: null },
        uCurl: { value: null },
        uTexelSize: { value: this.texel },
        uCurlStrength: { value: C.curlStrength },
        uDt: { value: C.simDt },
      },
    });
    this.mClear = new ShaderMaterial({
      ...base,
      fragmentShader: clearFrag,
      uniforms: { uTexture: { value: null }, uValue: { value: 1 } },
    });

    this.quad = new Mesh(new PlaneGeometry(2, 2), this.mAdvection);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);

    this.clearAll();
  }

  // Renderiza el material actual del quad sobre el target.
  private blit(material: ShaderMaterial, target: WebGLRenderTarget): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  // Limpia todos los buffers a 0 (los RTs del pool pueden venir con basura).
  private clearAll(): void {
    const prevColor = this.renderer.getClearColor(new Color());
    const prevAlpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    for (const rt of [
      this.vel.read, this.vel.write, this.dye.read, this.dye.write,
      this.pressure.read, this.pressure.write, this.divergence, this.curl,
    ]) {
      this.renderer.setRenderTarget(rt);
      this.renderer.clear();
    }
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(prevColor, prevAlpha);
  }

  get velocityTexture(): Texture {
    return this.vel.read.texture;
  }
  get dyeTexture(): Texture {
    return this.dye.read.texture;
  }

  // --- Inyección (splats) ---

  // Inyecta velocidad. stretch: 1=aspecto redondo dado por el caller; 0=franja.
  // thread/time: modulan la franja en hilos (cascada).
  splatVelocity(
    u: number, v: number, vx: number, vy: number, radius: number, stretch: number,
    thread = 0, time = 0,
  ): void {
    const m = this.mSplat;
    m.uniforms.uTarget!.value = this.vel.read.texture;
    (m.uniforms.uPoint!.value as Vector2).set(u, v);
    (m.uniforms.uColor!.value as Vector3).set(vx, vy, 0);
    m.uniforms.uRadius!.value = radius;
    m.uniforms.uStretch!.value = stretch;
    m.uniforms.uRadial!.value = 0;
    m.uniforms.uThread!.value = thread;
    m.uniforms.uTime!.value = time;
    this.blit(m, this.vel.write);
    swap(this.vel);
  }

  // Inyecta una velocidad RADIAL saliente (toque estático → onda expansiva).
  splatRadial(u: number, v: number, force: number, radius: number, stretch: number): void {
    const m = this.mSplat;
    m.uniforms.uTarget!.value = this.vel.read.texture;
    (m.uniforms.uPoint!.value as Vector2).set(u, v);
    (m.uniforms.uColor!.value as Vector3).set(0, 0, 0);
    m.uniforms.uRadius!.value = radius;
    m.uniforms.uStretch!.value = stretch;
    m.uniforms.uRadial!.value = force;
    m.uniforms.uThread!.value = 0;
    this.blit(m, this.vel.write);
    swap(this.vel);
  }

  // Inyecta tinte de color. thread/time: modulan la franja en hilos (cascada).
  splatDye(
    u: number, v: number, r: number, g: number, b: number, radius: number, stretch: number,
    thread = 0, time = 0,
  ): void {
    const m = this.mSplat;
    m.uniforms.uTarget!.value = this.dye.read.texture;
    (m.uniforms.uPoint!.value as Vector2).set(u, v);
    (m.uniforms.uColor!.value as Vector3).set(r, g, b);
    m.uniforms.uRadius!.value = radius;
    m.uniforms.uStretch!.value = stretch;
    m.uniforms.uRadial!.value = 0;
    m.uniforms.uThread!.value = thread;
    m.uniforms.uTime!.value = time;
    this.blit(m, this.dye.write);
    swap(this.dye);
  }

  // --- Un paso completo de simulación ---
  step(): void {
    // 1) Confinamiento de vorticidad.
    this.mCurl.uniforms.uVelocity!.value = this.vel.read.texture;
    this.blit(this.mCurl, this.curl);

    this.mVorticity.uniforms.uVelocity!.value = this.vel.read.texture;
    this.mVorticity.uniforms.uCurl!.value = this.curl.texture;
    this.blit(this.mVorticity, this.vel.write);
    swap(this.vel);

    // 2) Proyección de presión.
    this.mDivergence.uniforms.uVelocity!.value = this.vel.read.texture;
    this.blit(this.mDivergence, this.divergence);

    // Atenúa la presión previa (estabilidad) y la usa como semilla.
    this.mClear.uniforms.uTexture!.value = this.pressure.read.texture;
    this.mClear.uniforms.uValue!.value = C.pressureDecay;
    this.blit(this.mClear, this.pressure.write);
    swap(this.pressure);

    this.mPressure.uniforms.uDivergence!.value = this.divergence.texture;
    for (let i = 0; i < C.pressureIterations; i++) {
      this.mPressure.uniforms.uPressure!.value = this.pressure.read.texture;
      this.blit(this.mPressure, this.pressure.write);
      swap(this.pressure);
    }

    this.mGradient.uniforms.uPressure!.value = this.pressure.read.texture;
    this.mGradient.uniforms.uVelocity!.value = this.vel.read.texture;
    this.blit(this.mGradient, this.vel.write);
    swap(this.vel);

    // 3) Advección de velocidad (auto-advección).
    this.mAdvection.uniforms.uVelocity!.value = this.vel.read.texture;
    this.mAdvection.uniforms.uSource!.value = this.vel.read.texture;
    this.mAdvection.uniforms.uDissipation!.value = C.velocityDissipation;
    this.blit(this.mAdvection, this.vel.write);
    swap(this.vel);

    // 4) Advección del tinte con la velocidad corregida.
    this.mAdvection.uniforms.uVelocity!.value = this.vel.read.texture;
    this.mAdvection.uniforms.uSource!.value = this.dye.read.texture;
    this.mAdvection.uniforms.uDissipation!.value = C.dyeDissipation;
    this.blit(this.mAdvection, this.dye.write);
    swap(this.dye);

    this.renderer.setRenderTarget(null);
  }

  destroy(): void {
    this.pool.release(this.vel.read);
    this.pool.release(this.vel.write);
    this.pool.release(this.dye.read);
    this.pool.release(this.dye.write);
    this.pool.release(this.pressure.read);
    this.pool.release(this.pressure.write);
    this.pool.release(this.divergence);
    this.pool.release(this.curl);

    this.quad.geometry.dispose();
    this.mAdvection.dispose();
    this.mDivergence.dispose();
    this.mPressure.dispose();
    this.mGradient.dispose();
    this.mSplat.dispose();
    this.mCurl.dispose();
    this.mVorticity.dispose();
    this.mClear.dispose();
  }
}
