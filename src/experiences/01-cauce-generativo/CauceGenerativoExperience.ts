// ===========================================================================
// CauceGenerativoExperience.ts — "Constelación CAUCE"
//
// Reconstrucción total. Una nube viva de miles de partículas luminosas de agua
// que se ENSAMBLAN formando el logo CAUCE sobre un abismo acuático. Cada dedo
// (multitouch) dispersa las partículas con repulsión + remolino, y cada toque
// lanza una onda de choque que las abre como agua salpicada. Al soltar, un
// resorte suave devuelve cada partícula a su lugar y el logo se REFORMA. Glow
// con bloom.
//
// Pipeline por frame:
//   1) física de partículas en CPU (resorte a "casa" + dedos + ondas de choque),
//   2) render de la escena (fondo con cáusticas → nube de partículas aditiva),
//   3) bloom sutil.
//
// Todo corre en un solo BufferGeometry de puntos con blending aditivo: liviano
// para la GPU integrada del kiosko incluso en 4K.
// ===========================================================================

import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Mesh,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  type OrthographicCamera,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';

import { CAUCE_CONSTANTS, PALETTE, ENABLE_BLOOM, BLOOM } from './constants.ts';
import type { Experience, ExperienceContext, Pointer } from '../../core/types.ts';

const C = CAUCE_CONSTANTS;

// --- Shaders de las partículas (puntos redondos, suaves y luminosos) ---
const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  attribute float aPhase;
  uniform float uPr;
  uniform float uTime;
  uniform float uToneSpeed;
  uniform float uToneAmount;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    // Cambio de tono lento y por-partícula, SIEMPRE hacia el azul (baja un poco
    // el rojo/verde y realza el azul, luego vuelve) → los tonos "respiran".
    float s = sin(uTime * uToneSpeed + aPhase) * 0.5 + 0.5;
    vec3 shifted = aColor * vec3(0.62, 0.82, 1.0);
    vColor = mix(aColor, shifted, s * uToneAmount);
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPr;
  }
`;
const PARTICLE_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    float glow = smoothstep(0.5, 0.0, r); // núcleo brillante, borde suave
    glow = pow(glow, 1.5);
    gl_FragColor = vec4(vColor, glow * vAlpha);
  }
`;

// --- Shader del fondo (gradiente radial de agua profunda + cáusticas tenues) ---
const BG_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const BG_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uCenter;
  uniform vec3 uEdge;
  uniform vec3 uCaustic;
  uniform float uTime;
  uniform float uAspect;
  uniform float uCausticScale;
  uniform float uCausticSpeed;
  uniform float uCausticOpacity;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    p.x *= uAspect;
    float r = length(p);
    vec3 col = mix(uCenter, uEdge, smoothstep(0.0, 0.72, r));
    // Cáusticas: dos capas de ondas cruzadas, muy tenues (luz bajo el agua).
    float t = uTime * uCausticSpeed;
    vec2 q = vUv * uCausticScale;
    float c = sin(q.x * 6.2831 + t * 3.0 + sin(q.y * 4.0));
    c += sin(q.y * 6.2831 - t * 2.0 + sin(q.x * 5.0));
    c = c * 0.25 + 0.5;
    c = pow(c, 3.0);
    col += uCaustic * c * uCausticOpacity;
    gl_FragColor = vec4(col, 1.0);
  }
`;

interface TouchState {
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  vx: number;
  vy: number;
}

export class CauceGenerativoExperience implements Experience {
  readonly id = 'cauce-generativo';
  readonly displayName = 'Cauce Generativo';

  private renderer!: WebGLRenderer;
  private camera!: OrthographicCamera;
  private readonly mainScene = new Scene();
  private width = 0;
  private height = 0;
  private pr = 1;
  private elapsedMs = 0;

  // --- Partículas ---
  private count = 0;
  private posX!: Float32Array;
  private posY!: Float32Array;
  private velX!: Float32Array;
  private velY!: Float32Array;
  private srcX!: Float32Array; // coord normalizada de "casa" (según isLogo)
  private srcY!: Float32Array;
  private jitX!: Float32Array; // dispersión estática (px CSS) para textura viva
  private jitY!: Float32Array;
  private homeX!: Float32Array; // "casa" en px de dispositivo (recalculada en resize)
  private homeY!: Float32Array;
  private baseAlpha!: Float32Array;
  private phase!: Float32Array;
  private isLogo!: Uint8Array;
  private logoAspect = 1;

  private geometry!: BufferGeometry;
  private positions!: Float32BufferAttribute;
  private alphas!: Float32BufferAttribute;
  private material!: ShaderMaterial;
  private points!: Points;

  // --- Fondo ---
  private bgMesh!: Mesh;
  private bgMaterial!: ShaderMaterial;

  // --- Post ---
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  // --- Interacción ---
  private readonly touches = new Map<number, TouchState>();
  private readonly shocks: { x: number; y: number; born: number }[] = [];

  // --- Attract ---
  private attract = true;
  private overlay: HTMLDivElement | null = null;
  private icon: HTMLImageElement | null = null;
  private pulseTween: gsap.core.Tween | null = null;

  async init(ctx: ExperienceContext): Promise<void> {
    this.renderer = ctx.renderer;
    this.camera = ctx.camera;
    this.width = ctx.width;
    this.height = ctx.height;
    this.pr = this.renderer.getPixelRatio();
    this.renderer.setClearColor(new Color(PALETTE.deepEdge), 1);

    this.buildBackground();

    // Muestrea el logo → posiciones objetivo de las partículas.
    const samples = await this.loadLogoSamples();
    this.logoAspect = samples.aspect;

    this.allocateParticles(samples);
    this.computeHomes();
    this.buildPoints();

    if (ENABLE_BLOOM) this.setupComposer();
    this.buildOverlay();
  }

  // --- Fondo: quad a pantalla completa con gradiente + cáusticas ---
  private buildBackground(): void {
    this.bgMaterial = new ShaderMaterial({
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      side: DoubleSide, // la cámara Y-down invierte el winding
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uCenter: { value: new Color(PALETTE.deepCenter) },
        uEdge: { value: new Color(PALETTE.deepEdge) },
        uCaustic: { value: new Color(PALETTE.caustic) },
        uTime: { value: 0 },
        uAspect: { value: this.width / this.height },
        uCausticScale: { value: C.causticScale },
        uCausticSpeed: { value: C.causticSpeed },
        uCausticOpacity: { value: C.causticOpacity },
      },
    });
    this.bgMesh = new Mesh(new PlaneGeometry(this.width, this.height), this.bgMaterial);
    this.bgMesh.position.set(this.width / 2, this.height / 2, -1);
    this.bgMesh.renderOrder = 0;
    this.mainScene.add(this.bgMesh);
  }

  // Carga el logo y devuelve puntos candidatos (coords normalizadas en la caja
  // del logo, [-0.5..0.5]) donde el alfa es visible. Si el PNG no carga, dibuja
  // "CAUCE" procedural y lo muestrea igual.
  private async loadLogoSamples(): Promise<{ nx: number[]; ny: number[]; aspect: number }> {
    const img = await this.tryLoadImage(C.logoUrl);

    const targetH = 512;
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d')!;
    let aspect: number;

    if (img) {
      aspect = img.naturalWidth / img.naturalHeight;
      canvas.height = targetH;
      canvas.width = Math.max(1, Math.round(targetH * aspect));
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
    } else {
      await this.ensureFont();
      aspect = 2.6;
      canvas.height = targetH;
      canvas.width = Math.round(targetH * aspect);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 ${Math.round(targetH * 0.5)}px "Space Grotesk", system-ui, sans-serif`;
      g.fillText('CAUCE', canvas.width / 2, canvas.height * 0.5);
    }

    const cw = canvas.width;
    const ch = canvas.height;
    const data = g.getImageData(0, 0, cw, ch).data;
    const nx: number[] = [];
    const ny: number[] = [];
    const step = 2; // submuestreo: 1 candidato cada 2px
    for (let y = 0; y < ch; y += step) {
      for (let x = 0; x < cw; x += step) {
        const a = data[(y * cw + x) * 4 + 3]!;
        if (a > 128) {
          nx.push((x + 0.5) / cw - 0.5);
          ny.push((y + 0.5) / ch - 0.5); // y-down, igual que la pantalla
        }
      }
    }
    if (nx.length === 0) {
      nx.push(0);
      ny.push(0);
    }
    return { nx, ny, aspect };
  }

  private tryLoadImage(url: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = url;
    });
  }

  private async ensureFont(): Promise<void> {
    if (typeof document === 'undefined' || !document.fonts) return;
    try {
      await document.fonts.load('700 256px "Space Grotesk"');
    } catch {
      // Sin fuente web: se usa la de sistema (degradación aceptable).
    }
  }

  // Reserva y siembra los buffers de partículas.
  private allocateParticles(samples: { nx: number[]; ny: number[] }): void {
    const nLogo = C.logoParticleCount;
    const nAmb = C.ambientParticleCount;
    const n = nLogo + nAmb;
    this.count = n;

    this.posX = new Float32Array(n);
    this.posY = new Float32Array(n);
    this.velX = new Float32Array(n);
    this.velY = new Float32Array(n);
    this.srcX = new Float32Array(n);
    this.srcY = new Float32Array(n);
    this.jitX = new Float32Array(n);
    this.jitY = new Float32Array(n);
    this.homeX = new Float32Array(n);
    this.homeY = new Float32Array(n);
    this.baseAlpha = new Float32Array(n);
    this.phase = new Float32Array(n);
    this.isLogo = new Uint8Array(n);

    const colors = new Float32Array(n * 3);
    const sizes = new Float32Array(n);

    const logoColors = PALETTE.logo.map((h) => new Color(h));
    const ambColors = PALETTE.ambient.map((h) => new Color(h));
    const nSamples = samples.nx.length;

    for (let i = 0; i < n; i++) {
      this.phase[i] = Math.random() * Math.PI * 2;
      // Empiezan dispersas por toda la pantalla → convergen y "forman" el logo.
      this.posX[i] = Math.random() * this.width;
      this.posY[i] = Math.random() * this.height;

      if (i < nLogo) {
        this.isLogo[i] = 1;
        const s = (Math.random() * nSamples) | 0;
        this.srcX[i] = samples.nx[s]!;
        this.srcY[i] = samples.ny[s]!;
        this.jitX[i] = (Math.random() - 0.5) * 2 * C.logoJitter;
        this.jitY[i] = (Math.random() - 0.5) * 2 * C.logoJitter;
        const col = logoColors[(Math.random() * logoColors.length) | 0]!;
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
        sizes[i] = C.logoSizeMin + Math.random() * (C.logoSizeMax - C.logoSizeMin);
        this.baseAlpha[i] = 0.7 + Math.random() * 0.25;
      } else {
        this.isLogo[i] = 0;
        this.srcX[i] = Math.random(); // fracción de pantalla [0..1]
        this.srcY[i] = Math.random();
        const col = ambColors[(Math.random() * ambColors.length) | 0]!;
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
        sizes[i] = C.ambientSizeMin + Math.random() * (C.ambientSizeMax - C.ambientSizeMin);
        this.baseAlpha[i] = 0.14 + Math.random() * 0.16;
      }
    }

    this.geometry = new BufferGeometry();
    this.positions = new Float32BufferAttribute(new Float32Array(n * 3), 3);
    this.positions.setUsage(DynamicDrawUsage);
    this.alphas = new Float32BufferAttribute(new Float32Array(n), 1);
    this.alphas.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('aColor', new Float32BufferAttribute(colors, 3));
    this.geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));
    this.geometry.setAttribute('aPhase', new Float32BufferAttribute(this.phase, 1));
    this.geometry.setAttribute('aAlpha', this.alphas);
    // Copia inicial de posiciones al atributo.
    for (let i = 0; i < n; i++) {
      this.positions.array[i * 3] = this.posX[i]!;
      this.positions.array[i * 3 + 1] = this.posY[i]!;
      this.alphas.array[i] = this.baseAlpha[i]!;
    }
  }

  // Recalcula las posiciones "casa" en px de dispositivo (según el tamaño actual).
  private computeHomes(): void {
    const cx = this.width / 2;
    const cy = C.logoCenterYFrac * this.height;
    // El logo es ancho: se escala al mayor tamaño que quepa por ALTO y por ANCHO.
    // En pantalla vertical suele mandar el ancho (logoMaxWidthFrac).
    let logoH = C.logoHeightFrac * this.height;
    let logoW = logoH * this.logoAspect;
    const maxW = C.logoMaxWidthFrac * this.width;
    if (logoW > maxW) {
      logoW = maxW;
      logoH = logoW / this.logoAspect;
    }
    const jit = this.pr;
    for (let i = 0; i < this.count; i++) {
      if (this.isLogo[i]) {
        this.homeX[i] = cx + this.srcX[i]! * logoW + this.jitX[i]! * jit;
        this.homeY[i] = cy + this.srcY[i]! * logoH + this.jitY[i]! * jit;
      } else {
        this.homeX[i] = this.srcX[i]! * this.width;
        this.homeY[i] = this.srcY[i]! * this.height;
      }
    }
  }

  private buildPoints(): void {
    this.material = new ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uPr: { value: this.pr },
        uTime: { value: 0 },
        uToneSpeed: { value: C.toneSpeed },
        uToneAmount: { value: C.toneAmount },
      },
    });
    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
    this.mainScene.add(this.points);
  }

  private setupComposer(): void {
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.mainScene, this.camera));
    const bloom = new UnrealBloomPass(new Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloomPass = bloom;
    this.syncComposerSize();
  }

  private syncComposerSize(): void {
    if (!this.composer || !this.bloomPass) return;
    const size = this.renderer.getSize(new Vector2());
    this.composer.setSize(size.width, size.height);
    const pr = this.renderer.getPixelRatio();
    const s = BLOOM.resolutionScale;
    this.bloomPass.setSize(
      Math.max(1, Math.round(size.width * pr * s)),
      Math.max(1, Math.round(size.height * pr * s)),
    );
  }

  // --- Indicador táctil (solo el ícono de toque, titilando abajo al centro) ---
  private buildOverlay(): void {
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; left: 50%; bottom: 10%; transform: translateX(-50%);
      z-index: 20; pointer-events: none; text-align: center;
    `;
    const icon = document.createElement('img');
    icon.src = '/icon/TACTIL.png';
    icon.style.cssText = `
      display: block; width: 150px; height: auto;
      filter: drop-shadow(0 0 22px rgba(140,240,255,0.55));
    `;
    overlay.appendChild(icon);
    document.body.appendChild(overlay);
    this.overlay = overlay;
    this.icon = icon;
    this.startPulse();
  }

  private startPulse(): void {
    if (!this.overlay || !this.icon) return;
    this.pulseTween?.kill();
    this.overlay.style.display = '';
    gsap.set(this.overlay, { opacity: 1 });
    gsap.set(this.icon, { opacity: 0.25 });
    this.pulseTween = gsap.to(this.icon, {
      opacity: 0.9, duration: 0.85, ease: 'sine.inOut', repeat: -1, yoyo: true,
    });
  }

  // --- Interacción ---
  onPointerDown(pointer: Pointer): void {
    this.touches.set(pointer.id, {
      x: pointer.x, y: pointer.y, lastX: pointer.x, lastY: pointer.y, vx: 0, vy: 0,
    });
    this.shocks.push({ x: pointer.x, y: pointer.y, born: this.elapsedMs });
  }

  onPointerMove(pointer: Pointer): void {
    const t = this.touches.get(pointer.id);
    if (!t) return;
    t.x = pointer.x;
    t.y = pointer.y;
  }

  onPointerUp(pointer: Pointer): void {
    this.touches.delete(pointer.id);
  }

  onAttractEnter(): void {
    this.attract = true;
    this.startPulse();
  }

  onAttractExit(): void {
    this.attract = false;
    if (this.overlay) {
      this.pulseTween?.kill();
      this.pulseTween = null;
      gsap.to(this.overlay, {
        opacity: 0, duration: 0.5, ease: 'sine.out',
        onComplete: () => { if (this.overlay) this.overlay.style.display = 'none'; },
      });
    }
  }

  // --- Loop ---
  update(dt: number): void {
    this.elapsedMs += dt * 1000;
    const t = this.elapsedMs / 1000;
    this.bgMaterial.uniforms.uTime!.value = t;
    this.material.uniforms.uTime!.value = t;

    const pr = this.pr;
    const spring = C.springStrength;
    const damp = Math.exp(-C.damping * dt);
    const maxSpeed = C.maxSpeed * pr;
    // En reposo (attract) el logo respira más amplio; con gente tocando, se calma.
    const breatheAmp = C.breatheAmp * pr * (this.attract ? 1 : 0.6);
    const breatheSpeed = C.breatheSpeed;
    const energyRef = C.energyDistanceRef * pr;

    // Prepara dedos (velocidad por frame) y ondas de choque activas.
    const R = C.touchRadius * pr;
    const R2 = R * R;
    const repulse = C.touchRepulse * pr;
    const swirl = C.touchSwirl;
    const fling = C.dragFling;
    const fingers: TouchState[] = [];
    for (const f of this.touches.values()) {
      f.vx = f.x - f.lastX;
      f.vy = f.y - f.lastY;
      f.lastX = f.x;
      f.lastY = f.y;
      fingers.push(f);
    }

    // Expira ondas de choque.
    const shockLife = C.shockDurationMs;
    for (let i = this.shocks.length - 1; i >= 0; i--) {
      if (this.elapsedMs - this.shocks[i]!.born > shockLife) this.shocks.splice(i, 1);
    }
    const shockSpeed = C.shockSpeed * pr;
    const shockThick = C.shockThickness * pr;
    const shockStr = C.shockStrength * pr;

    const pos = this.positions.array as Float32Array;
    const alp = this.alphas.array as Float32Array;

    for (let i = 0; i < this.count; i++) {
      let px = this.posX[i]!;
      let py = this.posY[i]!;

      // Objetivo: casa + respiración lenta.
      const ph = this.phase[i]!;
      const tx = this.homeX[i]! + Math.sin(t * breatheSpeed + ph) * breatheAmp;
      const ty = this.homeY[i]! + Math.cos(t * breatheSpeed * 0.9 + ph) * breatheAmp;

      let ax = (tx - px) * spring;
      let ay = (ty - py) * spring;

      // Dedos: repulsión radial + remolino tangencial + arrastre.
      for (let k = 0; k < fingers.length; k++) {
        const f = fingers[k]!;
        const dx = px - f.x;
        const dy = py - f.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const falloff = 1 - d / R;
          const fr = (falloff * repulse) / d;
          ax += dx * fr;
          ay += dy * fr;
          ax += -dy * fr * swirl;
          ay += dx * fr * swirl;
          ax += f.vx * fling * falloff;
          ay += f.vy * fling * falloff;
        }
      }

      // Ondas de choque: anillo que se expande y empuja hacia afuera.
      for (let k = 0; k < this.shocks.length; k++) {
        const s = this.shocks[k]!;
        const age = (this.elapsedMs - s.born) / 1000;
        const ringR = shockSpeed * age;
        const dx = px - s.x;
        const dy = py - s.y;
        const d = Math.sqrt(dx * dx + dy * dy) + 0.001;
        const band = Math.abs(d - ringR);
        if (band < shockThick) {
          const w = 1 - band / shockThick;
          const fade = 1 - age / (shockLife / 1000);
          const fs = (shockStr * w * fade) / d;
          ax += dx * fs;
          ay += dy * fs;
        }
      }

      // Integración semi-implícita con amortiguación.
      let vx = (this.velX[i]! + ax * dt) * damp;
      let vy = (this.velY[i]! + ay * dt) * damp;
      const sp = Math.hypot(vx, vy);
      if (sp > maxSpeed) {
        const sc = maxSpeed / sp;
        vx *= sc;
        vy *= sc;
      }
      px += vx * dt;
      py += vy * dt;
      this.velX[i] = vx;
      this.velY[i] = vy;
      this.posX[i] = px;
      this.posY[i] = py;

      pos[i * 3] = px;
      pos[i * 3 + 1] = py;

      // Brillo por energía: cuanto más lejos de casa, más brilla.
      const hx = px - this.homeX[i]!;
      const hy = py - this.homeY[i]!;
      const dist = Math.sqrt(hx * hx + hy * hy);
      const energy = Math.min(1, dist / energyRef);
      alp[i] = Math.min(1.4, this.baseAlpha[i]! + energy * C.energyBrightness);
    }

    this.positions.needsUpdate = true;
    this.alphas.needsUpdate = true;
  }

  render(): void {
    this.renderer.setRenderTarget(null);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.mainScene, this.camera);
  }

  onResize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.pr = this.renderer.getPixelRatio();
    this.material.uniforms.uPr!.value = this.pr;
    this.bgMaterial.uniforms.uAspect!.value = width / height;

    // Reacomoda el fondo al nuevo tamaño.
    this.bgMesh.geometry.dispose();
    this.bgMesh.geometry = new PlaneGeometry(width, height);
    this.bgMesh.position.set(width / 2, height / 2, -1);

    this.computeHomes();
    this.syncComposerSize();
  }

  destroy(): void {
    this.pulseTween?.kill();
    this.pulseTween = null;
    this.overlay?.remove();
    this.overlay = null;
    this.icon = null;
    this.touches.clear();
    this.shocks.length = 0;

    this.mainScene.remove(this.points);
    this.geometry.dispose();
    this.material.dispose();

    this.mainScene.remove(this.bgMesh);
    this.bgMesh.geometry.dispose();
    this.bgMaterial.dispose();

    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.mainScene.clear();
  }
}
