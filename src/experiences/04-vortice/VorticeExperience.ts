// ===========================================================================
// VorticeExperience.ts — "Vórtice"
//
// Vórtice de partículas inspirado en un túnel espiral que gira: miles de trazos
// azules en anillos espirales con un agujero oscuro al centro. La ENERGÍA
// succiona las partículas hacia adentro y luego las hace ESTALLAR en estelas
// radiales (warp); después se reforman. En attract corre solo un ciclo
// carga→estallido→calma; al tocar, el usuario lo controla (multitouch): cada
// toque carga el vórtice, arrastrar lo hace girar y lo desplaza, y soltar (o un
// tap) dispara el estallido.
//
// Cada partícula es un TRAZO (LineSegments): cabeza brillante + cola tenue,
// orientado según su velocidad → dash corto en calma, estela larga al estallar.
// ===========================================================================

import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  LinearFilter,
  LineSegments,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  type OrthographicCamera,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';

import { VORTICE as V, PALETTE } from './constants.ts';
import type { Experience, ExperienceContext, Pointer } from '../../core/types.ts';

const STREAK_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const STREAK_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(vColor, vAlpha);
  }
`;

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
  uniform float uAspect;
  uniform float uTime;
  uniform float uRot;
  uniform float uCausticIntensity;
  uniform float uCausticSpeed;
  varying vec2 vUv;

  vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1;
    i = mod(i, 289.0);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m; m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  void main() {
    vec2 p = vUv - 0.5;
    p.x *= uAspect;
    float r = length(p);
    vec3 col = mix(uCenter, uEdge, smoothstep(0.0, 0.75, r));

    // Cáusticas de agua en coords POLARES girando con el vórtice: espirales de
    // luz que remolinan. Se desvanecen hacia el centro (donde va el logo).
    float a = atan(p.y, p.x) + uRot * 0.2 + r * 3.0; // el +r*3 crea la espiral
    vec2 q = vec2(a * 1.6, r * 7.0 - uTime * uCausticSpeed);
    float c = snoise(q) * 0.6 + snoise(q * 2.1 + 4.0) * 0.4;
    float caustic = pow(1.0 - abs(c), 6.0);
    float ring = smoothstep(0.10, 0.42, r) * smoothstep(1.0, 0.55, r); // banda media
    col += uCaustic * caustic * uCausticIntensity * ring;

    gl_FragColor = vec4(col, 1.0);
  }
`;

// Logo: usa SÓLO el canal alfa del PNG como máscara y lo pinta con el color de
// marca (cian luminoso), aditivo → resplandece como el resto del vórtice.
const LOGO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const LOGO_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float a = texture2D(uMap, vUv).a;
    gl_FragColor = vec4(uColor, a * uOpacity);
  }
`;

interface Finger {
  x: number;
  y: number;
  ang: number; // ángulo respecto al centro (para el "fling" de giro)
  downMs: number;
}

export class VorticeExperience implements Experience {
  readonly id = 'vortice';
  readonly displayName = 'Vórtice';

  private renderer!: WebGLRenderer;
  private camera!: OrthographicCamera;
  private readonly mainScene = new Scene();
  private width = 0;
  private height = 0;
  private pr = 1;
  private elapsedMs = 0;

  // --- Partículas ---
  private count = 0;
  private armAngle!: Float32Array; // ángulo base (con brazos espirales)
  private radiusNorm!: Float32Array; // radio base normalizado [0..1]
  private radius!: Float32Array; // radio actual (px)
  private rvel!: Float32Array; // velocidad radial (px/s)

  private geometry!: BufferGeometry;
  private positions!: Float32BufferAttribute; // 2 vértices por partícula
  private alphas!: Float32BufferAttribute;
  private material!: ShaderMaterial;
  private lines!: LineSegments;

  // --- Fondo ---
  private bgMesh!: Mesh;
  private bgMaterial!: ShaderMaterial;

  // --- Logo central (el "ojo" del vórtice) ---
  private logoMesh: Mesh | null = null;
  private logoMat: ShaderMaterial | null = null;
  private logoTexture: Texture | null = null;
  private logoAspect = 1;
  private logoBaseW = 0;
  private logoBaseH = 0;
  private logoFlash = 0; // destello al estallar (decae)

  // --- Post ---
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  // --- Estado del vórtice ---
  private cx = 0;
  private cy = 0;
  private globalRot = 0;
  private charge = 0;
  private spinFling = 0;
  private lastAutoPhase = 0;

  // --- Interacción ---
  private readonly fingers = new Map<number, Finger>();
  private attract = true;

  // --- Overlay táctil ---
  private overlay: HTMLDivElement | null = null;
  private icon: HTMLImageElement | null = null;
  private pulseTween: gsap.core.Tween | null = null;

  async init(ctx: ExperienceContext): Promise<void> {
    this.renderer = ctx.renderer;
    this.camera = ctx.camera;
    this.width = ctx.width;
    this.height = ctx.height;
    this.pr = this.renderer.getPixelRatio();
    this.renderer.setClearColor(new Color(PALETTE.bgEdge), 1);

    this.cx = this.width / 2;
    this.cy = this.height / 2;

    this.buildBackground();
    this.buildParticles();
    await this.buildLogo();
    if (V.ENABLE_BLOOM) this.setupComposer();
    this.buildOverlay();
  }

  // Logo CAUCE en el ojo del vórtice, luminoso (aditivo). Reacciona a la energía.
  private async buildLogo(): Promise<void> {
    const { texture, aspect } = await this.loadLogo();
    this.logoTexture = texture;
    this.logoAspect = aspect;
    // La cámara compartida es Y-down: sin flipY el texto saldría invertido.
    texture.flipY = false;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    this.logoMat = new ShaderMaterial({
      vertexShader: LOGO_VERT,
      fragmentShader: LOGO_FRAG,
      transparent: true,
      side: DoubleSide, // la cámara Y-down invierte el winding (si no, se descarta)
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uMap: { value: texture },
        uColor: { value: new Color(V.logoColor) },
        uOpacity: { value: V.logoBaseOpacity },
      },
    });
    this.logoMesh = new Mesh(new PlaneGeometry(1, 1), this.logoMat);
    this.logoMesh.frustumCulled = false;
    this.logoMesh.renderOrder = 2; // sobre los trazos (aditivo → resplandece)
    this.mainScene.add(this.logoMesh);
    this.layoutLogo();
  }

  private layoutLogo(): void {
    if (!this.logoMesh) return;
    const h = V.logoHeightFrac * Math.min(this.width, this.height);
    this.logoBaseH = h;
    this.logoBaseW = h * this.logoAspect;
    this.logoMesh.position.set(this.cx, this.cy, 0.5);
  }

  private async loadLogo(): Promise<{ texture: Texture; aspect: number }> {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = V.logoUrl;
    });
    if (img) {
      return { texture: new Texture(img), aspect: img.naturalWidth / img.naturalHeight };
    }
    // Respaldo procedural "CAUCE" si el PNG no carga.
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 283;
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, 512, 283);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 120px "Space Grotesk", system-ui, sans-serif';
    g.fillText('CAUCE', 256, 141);
    return { texture: new CanvasTexture(canvas), aspect: 512 / 283 };
  }

  private buildBackground(): void {
    this.bgMaterial = new ShaderMaterial({
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uCenter: { value: new Color(PALETTE.bgCenter) },
        uEdge: { value: new Color(PALETTE.bgEdge) },
        uCaustic: { value: new Color(PALETTE.colors[3]) }, // celeste claro
        uAspect: { value: this.width / this.height },
        uTime: { value: 0 },
        uRot: { value: 0 },
        uCausticIntensity: { value: V.bgCausticIntensity },
        uCausticSpeed: { value: V.bgCausticSpeed },
      },
    });
    this.bgMesh = new Mesh(new PlaneGeometry(this.width, this.height), this.bgMaterial);
    this.bgMesh.position.set(this.width / 2, this.height / 2, -1);
    this.bgMesh.renderOrder = 0;
    this.mainScene.add(this.bgMesh);
  }

  // Genera los anillos espirales y los buffers de los trazos.
  private buildParticles(): void {
    const n = V.rings * V.perRing;
    this.count = n;
    this.armAngle = new Float32Array(n);
    this.radiusNorm = new Float32Array(n);
    this.radius = new Float32Array(n);
    this.rvel = new Float32Array(n);

    const colors = new Float32Array(n * 2 * 3);
    const alphas = new Float32Array(n * 2);
    const blues = PALETTE.colors.map((h) => new Color(h));
    const core = new Color(PALETTE.coreHighlight);
    const tmp = new Color();

    let idx = 0;
    for (let k = 0; k < V.rings; k++) {
      const ringT = Math.pow((k + 0.5) / V.rings, V.radiusPow); // 0..1 (centro→borde)
      for (let j = 0; j < V.perRing; j++) {
        // Ángulo base: reparto en el anillo + giro por anillo (brazos) + giro
        // extra hacia el centro (túnel) + jitter.
        const a =
          (j / V.perRing) * Math.PI * 2 +
          k * V.ringTwist +
          (1 - ringT) * V.innerSwirl * Math.PI * 2 +
          (Math.random() - 0.5) * V.jitterAngle;
        this.armAngle[idx] = a;
        this.radiusNorm[idx] = Math.min(1, Math.max(0, ringT + (Math.random() - 0.5) * V.jitterRadius));

        // Color: azul variado, con realce hacia blanco-azulado cerca del centro.
        const base = blues[(Math.random() * blues.length) | 0]!;
        const toCore = Math.pow(1 - ringT, 2) * 0.7;
        tmp.copy(base).lerp(core, toCore);
        const o = idx * 2 * 3;
        // Ambos vértices comparten color; alfa distinta (cabeza vs cola).
        colors[o] = tmp.r; colors[o + 1] = tmp.g; colors[o + 2] = tmp.b;
        colors[o + 3] = tmp.r; colors[o + 4] = tmp.g; colors[o + 5] = tmp.b;
        alphas[idx * 2] = V.tailAlpha;
        alphas[idx * 2 + 1] = V.headAlpha;
        idx++;
      }
    }

    this.geometry = new BufferGeometry();
    this.positions = new Float32BufferAttribute(new Float32Array(n * 2 * 3), 3);
    this.positions.setUsage(DynamicDrawUsage);
    this.alphas = new Float32BufferAttribute(alphas, 1);
    this.alphas.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('aColor', new Float32BufferAttribute(colors, 3));
    this.geometry.setAttribute('aAlpha', this.alphas);

    this.material = new ShaderMaterial({
      vertexShader: STREAK_VERT,
      fragmentShader: STREAK_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.lines = new LineSegments(this.geometry, this.material);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 1;
    this.mainScene.add(this.lines);

    // Radio inicial = base y posiciones sembradas (arranca ya FORMADO, para que
    // el primer frame muestre el vórtice completo y no vértices en el origen).
    const { rInner, rOuter } = this.radii();
    const pos = this.positions.array as Float32Array;
    const half = V.streakMin * this.pr;
    for (let i = 0; i < n; i++) {
      const r = rInner + (rOuter - rInner) * this.radiusNorm[i]!;
      this.radius[i] = r;
      const ang = this.armAngle[i]!;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const px = this.cx + c * r;
      const py = this.cy + s * r;
      const o = i * 6;
      // Dash tangencial mínimo (cola detrás de la cabeza).
      pos[o] = px + s * half; pos[o + 1] = py - c * half; pos[o + 2] = 0;
      pos[o + 3] = px; pos[o + 4] = py; pos[o + 5] = 0;
    }
    this.positions.needsUpdate = true;
  }

  // Radios interior/exterior en px de dispositivo según el tamaño actual.
  private radii(): { rInner: number; rOuter: number } {
    const rOuter = V.rOuterFrac * Math.min(this.width, this.height);
    return { rInner: rOuter * V.rInnerFrac, rOuter };
  }

  private setupComposer(): void {
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.mainScene, this.camera));
    const bloom = new UnrealBloomPass(new Vector2(1, 1), V.bloomStrength, V.bloomRadius, V.bloomThreshold);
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
    const s = V.bloomResolutionScale;
    this.bloomPass.setSize(
      Math.max(1, Math.round(size.width * pr * s)),
      Math.max(1, Math.round(size.height * pr * s)),
    );
  }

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
      filter: drop-shadow(0 0 22px rgba(140,220,255,0.55));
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
    this.fingers.set(pointer.id, {
      x: pointer.x, y: pointer.y,
      ang: Math.atan2(pointer.y - this.cy, pointer.x - this.cx),
      downMs: this.elapsedMs,
    });
  }

  onPointerMove(pointer: Pointer): void {
    const f = this.fingers.get(pointer.id);
    if (!f) return;
    // Giro por arrastre alrededor del centro (flick para hacer girar el vórtice).
    const newAng = Math.atan2(pointer.y - this.cy, pointer.x - this.cx);
    let dA = newAng - f.ang;
    if (dA > Math.PI) dA -= Math.PI * 2;
    else if (dA < -Math.PI) dA += Math.PI * 2;
    this.spinFling += dA * V.flingGain;
    f.ang = newAng;
    f.x = pointer.x;
    f.y = pointer.y;
  }

  onPointerUp(pointer: Pointer): void {
    const f = this.fingers.get(pointer.id);
    if (!f) return;
    const quickTap = this.elapsedMs - f.downMs < V.tapMaxMs;
    this.fingers.delete(pointer.id);
    // Soltar tras cargar, o un tap rápido → estallido.
    if (quickTap || this.charge > V.releaseBurstCharge) this.triggerBurst();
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

  // Aplica un impulso radial hacia afuera a todas las partículas (el estallido).
  private triggerBurst(): void {
    const imp = V.burstImpulse * this.pr;
    for (let i = 0; i < this.count; i++) {
      const boost = 1 + V.burstInnerBoost * (1 - this.radiusNorm[i]!);
      this.rvel[i] += imp * boost * (0.6 + Math.random() * 0.4);
    }
    // Un pequeño empujón de giro para que la explosión gire un poco.
    this.spinFling += (Math.random() - 0.5) * 1.5;
    // El logo destella con el estallido (energía liberada desde el ojo).
    this.logoFlash = 1;
  }

  // --- Loop ---
  update(dt: number): void {
    this.elapsedMs += dt * 1000;

    // Centro objetivo: centroide de los toques, o el centro de pantalla.
    let tcx = this.width / 2;
    let tcy = this.height / 2;
    if (this.fingers.size > 0) {
      let sx = 0, sy = 0;
      for (const f of this.fingers.values()) { sx += f.x; sy += f.y; }
      tcx = sx / this.fingers.size;
      tcy = sy / this.fingers.size;
    }
    const ce = Math.min(1, V.centerEase * dt);
    this.cx += (tcx - this.cx) * ce;
    this.cy += (tcy - this.cy) * ce;

    // Carga: sube mientras hay dedos apoyados (o en el ciclo automático de attract).
    let chargeTarget = this.fingers.size > 0 ? 1 : 0;
    if (this.attract && this.fingers.size === 0) {
      const phase = this.elapsedMs % V.autoCycleMs;
      if (phase < V.autoChargeMs + V.autoHoldMs) chargeTarget = 1;
      // Dispara el estallido justo al terminar la fase de carga+hold.
      const burstAt = V.autoChargeMs + V.autoHoldMs;
      if (this.lastAutoPhase < burstAt && phase >= burstAt) this.triggerBurst();
      this.lastAutoPhase = phase;
    }
    this.charge += (chargeTarget - this.charge) * Math.min(1, V.chargeEase * dt);

    // Rotación (rígida + boost por carga + fling por arrastre, que decae).
    const effOmega = V.baseOmega * (1 + V.spinBoost * this.charge) + this.spinFling;
    this.globalRot += effOmega * dt;
    this.spinFling *= Math.exp(-V.flingDamp * dt);

    const { rInner, rOuter } = this.radii();
    const span = rOuter - rInner;
    const radialDamp = Math.exp(-V.radialDamp * dt);
    const spring = V.radialSpring;
    const pull = V.chargePull * this.charge;
    const minR = rInner * 0.5;

    const streakScale = V.streakScale;
    const streakMin = V.streakMin * this.pr;
    const streakMax = V.streakMax * this.pr;
    const energyRef = V.energyRef * this.pr;
    const energyBright = V.energyBright;

    const pos = this.positions.array as Float32Array;
    const alp = this.alphas.array as Float32Array;

    for (let i = 0; i < this.count; i++) {
      // Dinámica radial: resorte hacia el radio base (succionado por la carga).
      const baseR = rInner + span * this.radiusNorm[i]!;
      const target = baseR * (1 - pull);
      let rv = this.rvel[i]!;
      let r = this.radius[i]!;
      rv = (rv + (target - r) * spring * dt) * radialDamp;
      r += rv * dt;
      if (r < minR) { r = minR; rv = Math.abs(rv) * 0.3; } // rebota en el borde del agujero
      this.rvel[i] = rv;
      this.radius[i] = r;

      const ang = this.armAngle[i]! + this.globalRot;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const px = this.cx + c * r;
      const py = this.cy + s * r;

      // Velocidad = tangencial (giro) + radial (succión/estallido).
      const tanSpeed = effOmega * r;
      const vx = -s * tanSpeed + c * rv;
      const vy = c * tanSpeed + s * rv;
      const speed = Math.hypot(vx, vy);
      const half = Math.min(streakMax, Math.max(streakMin, speed * streakScale));
      const inv = 1 / (speed + 1e-3);
      const dx = vx * inv * half;
      const dy = vy * inv * half;

      // Vértice a = cola (detrás), vértice b = cabeza (en la posición).
      const o = i * 6;
      pos[o] = px - dx; pos[o + 1] = py - dy; pos[o + 2] = 0;
      pos[o + 3] = px; pos[o + 4] = py; pos[o + 5] = 0;

      // Brillo por energía (velocidad radial) + carga.
      const energy = Math.min(1, Math.abs(rv) / energyRef + this.charge * 0.25);
      alp[i * 2 + 1] = Math.min(1.4, V.headAlpha + energy * energyBright);
    }

    this.positions.needsUpdate = true;
    this.alphas.needsUpdate = true;

    // Fondo: tiempo + rotación → cáusticas de agua que giran con el vórtice.
    const tt = this.elapsedMs / 1000;
    this.bgMaterial.uniforms.uTime!.value = tt;
    this.bgMaterial.uniforms.uRot!.value = this.globalRot;

    // Logo central: reacciona a la energía del vórtice (brilla y crece con la
    // carga; destella al estallar; respira y se inclina un poco al girar).
    if (this.logoMesh && this.logoMat) {
      const breathe = Math.sin(tt * 0.8) * 0.03;
      const scale = 1 + V.logoChargeScale * this.charge + breathe + this.logoFlash * 0.35;
      this.logoMesh.scale.set(this.logoBaseW * scale, this.logoBaseH * scale, 1);
      this.logoMesh.position.set(this.cx, this.cy, 0.5);
      this.logoMesh.rotation.z = Math.sin(tt * 0.6) * 0.05 + this.spinFling * 0.06;
      this.logoMat.uniforms.uOpacity!.value = Math.min(
        0.85,
        V.logoBaseOpacity + V.logoChargeGlow * this.charge + this.logoFlash * 0.45,
      );
      this.logoFlash *= Math.exp(-V.logoFlashDecay * dt);
    }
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
    this.bgMaterial.uniforms.uAspect!.value = width / height;
    this.bgMesh.geometry.dispose();
    this.bgMesh.geometry = new PlaneGeometry(width, height);
    this.bgMesh.position.set(width / 2, height / 2, -1);
    this.cx = width / 2;
    this.cy = height / 2;
    this.layoutLogo();
    this.syncComposerSize();
  }

  destroy(): void {
    this.pulseTween?.kill();
    this.pulseTween = null;
    this.overlay?.remove();
    this.overlay = null;
    this.icon = null;
    this.fingers.clear();

    this.mainScene.remove(this.lines);
    this.geometry.dispose();
    this.material.dispose();

    if (this.logoMesh) {
      this.mainScene.remove(this.logoMesh);
      this.logoMesh.geometry.dispose();
      this.logoMat?.dispose();
      this.logoTexture?.dispose();
      this.logoMesh = null;
      this.logoMat = null;
      this.logoTexture = null;
    }

    this.mainScene.remove(this.bgMesh);
    this.bgMesh.geometry.dispose();
    this.bgMaterial.dispose();

    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.mainScene.clear();
  }
}
