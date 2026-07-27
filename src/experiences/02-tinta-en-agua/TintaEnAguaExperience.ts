// ===========================================================================
// TintaEnAguaExperience.ts — "Tinta en Agua"
//
// Simulación de reaction-diffusion (Gray-Scott) en GPU. Cada toque inyecta una
// gota de tinta cálida en un medio oscuro; las tintas se difunden, se mezclan y
// crean patrones orgánicos. La pantalla es un cuadro vivo.
//
// Pipeline por frame:
//   1) ciclo de reset (AutoSeeder) → atenúa f y resiembra cada pocos minutos,
//   2) inyección de tinta del usuario (InkInjector) sobre el estado,
//   3) N pasos de simulación (ReactionDiffusion, ping-pong),
//   4) display: un quad fullscreen mapea el estado a color (+ bloom sutil).
// ===========================================================================

import {
  CanvasTexture,
  Color,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';

import { ReactionDiffusion } from './ReactionDiffusion.ts';
import { InkInjector, type InjectPoint } from './InkInjector.ts';
import { AutoSeeder } from './AutoSeeder.ts';
import { TINTA_CONSTANTS, RD_PRESETS, INK_PALETTE, type PresetName } from './constants.ts';
import displayVert from './shaders/display.vert?raw';
import displayFrag from './shaders/display.frag?raw';
import type { Experience, ExperienceContext, Pointer } from '../../core/types.ts';

const C = TINTA_CONSTANTS;

// Estado de un puntero activo (con su color de tinta y tiempo de pulsación).
// colorIndex es un índice FRACCIONAL en la paleta (0..PALETTE-1) que DERIVA
// durante el trazo (colorVel) para que un mismo gesto recorra varios azules y el
// resultado se vea mucho más variado en color.
interface InkPointer {
  x: number;
  y: number;
  startX: number;
  startY: number;
  downMs: number;
  colorIndex: number;
  colorVel: number; // velocidad de deriva del color (índices por segundo)
}

export class TintaEnAguaExperience implements Experience {
  readonly id = 'tinta-en-agua';
  readonly displayName = 'Tinta en Agua';

  private renderer!: WebGLRenderer;
  private width = 0;
  private height = 0;
  private pr = 1;
  private elapsedMs = 0;

  // Simulación
  private rd!: ReactionDiffusion;
  private injector!: InkInjector;
  private seeder!: AutoSeeder;
  private currentPreset: PresetName = C.defaultPreset;

  // Display + post
  private readonly mainScene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private displayMat!: ShaderMaterial;
  private displayQuad!: Mesh;
  private logoTexture: Texture | null = null;
  private logoAspect = 1; // ancho/alto del logo (para mostrarlo sin deformar)
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  // Interacción
  private readonly pointers = new Map<number, InkPointer>();
  private pendingTaps: InjectPoint[] = [];

  // Attract
  private attract = true;
  private overlay: HTMLDivElement | null = null;
  private overlayMain: HTMLElement | null = null; // ícono táctil que titila
  private pulseTween: gsap.core.Tween | null = null;
  private msgVisible = false;
  private lastInjectionMs = 0; // última vez que entró tinta (para detectar vacío)

  async init(ctx: ExperienceContext): Promise<void> {
    this.renderer = ctx.renderer;
    this.width = ctx.width;
    this.height = ctx.height;
    this.pr = this.renderer.getPixelRatio();

    // El agua: fondo casi negro. clearColor a juego (sin gaps visibles).
    this.renderer.setClearColor(new Color(C.backgroundColor), 1);

    // --- Simulación ---
    this.rd = new ReactionDiffusion(this.renderer, ctx.rtPool, C.simWidth, C.simHeight);
    this.rd.setDissipation(C.dissipation); // A recupera fertilidad
    this.rd.setInkDecay(C.inkDecay); // la tinta tiene vida finita (se desvanece)
    this.injector = new InkInjector(C.simWidth, C.simHeight);
    this.seeder = new AutoSeeder();
    this.currentPreset = this.seeder.initialPreset;
    this.applyPreset(this.currentPreset);

    // Siembra inicial: 3-4 gotas ya difundiéndose (agua limpia + semillas).
    this.injector.seed(this.renderer, this.rd.writeTarget, this.seeder.makeInitialSeeds());
    this.rd.swap();

    // Logo central (PNG en /textures/logo.png o procedural "CAUCE").
    this.logoTexture = await this.createLogoTexture();

    // --- Display: quad fullscreen que mapea el estado a color ---
    this.displayMat = new ShaderMaterial({
      vertexShader: displayVert,
      fragmentShader: displayFrag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uState: { value: this.rd.texture },
        uSimResolution: { value: new Vector2(C.simWidth, C.simHeight) },
        uBackground: { value: new Color(C.backgroundColor) },
        uColors: { value: INK_PALETTE.map((hex) => new Color(hex)) },
        uLogoMask: { value: this.logoTexture },
        uLogoSize: { value: C.logoSize },
        uLogoAspect: { value: this.logoAspect },
        uAspect: { value: this.width / this.height },
        uLogoColor: { value: new Color(C.logoColor) },
        uLogoHint: { value: C.logoHintOpacity },
      },
    });
    this.displayQuad = new Mesh(new PlaneGeometry(2, 2), this.displayMat);
    this.displayQuad.frustumCulled = false;
    this.mainScene.add(this.displayQuad);

    // --- Post-procesado: bloom muy sutil ---
    if (C.ENABLE_BLOOM) this.setupComposer();

    // --- Texto de attract ---
    this.buildOverlay();
  }

  // Aplica los parámetros de un preset.
  private applyPreset(name: PresetName): void {
    const p = RD_PRESETS[name];
    this.rd.setParams(p.dA, p.dB, p.f, p.k, C.dt);
  }

  // Crea la textura del logo: intenta cargar /textures/logo.png (blanco sobre
  // transparente); si no existe, dibuja un logotipo procedural "CAUCE".
  private async createLogoTexture(): Promise<Texture> {
    const img = await this.tryLoadImage(C.logoUrl);
    let tex: Texture;
    if (img) {
      tex = new Texture(img);
      this.logoAspect = img.naturalWidth / img.naturalHeight; // proporción real
    } else {
      await this.ensureFont(); // que el logo procedural use la tipografía de marca
      tex = new CanvasTexture(this.drawProceduralLogo());
      this.logoAspect = 1;
    }
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.generateMipmaps = false; // robusto ante imágenes no potencia-de-2
    tex.needsUpdate = true;
    return tex;
  }

  private async ensureFont(): Promise<void> {
    if (typeof document === 'undefined' || !document.fonts) return;
    try {
      await document.fonts.load('700 112px "Space Grotesk"');
    } catch {
      // Sin fuente web: se usa la de sistema (degradación aceptable).
    }
  }

  private tryLoadImage(url: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = url;
    });
  }

  // Logotipo procedural de respaldo: "CAUCE" + una onda, blanco sobre
  // transparente (el shader usa el canal alfa como máscara).
  private drawProceduralLogo(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 512);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 112px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText('CAUCE', 256, 232);
    // Onda bajo el texto.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = 96; x <= 416; x += 4) {
      const y = 312 + Math.sin((x - 96) / 34) * 15;
      if (x === 96) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    return canvas;
  }

  private setupComposer(): void {
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.mainScene, this.camera));
    const bloom = new UnrealBloomPass(
      new Vector2(1, 1),
      C.bloomStrength,
      C.bloomRadius,
      C.bloomThreshold,
    );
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
    const s = C.bloomResolutionScale;
    this.bloomPass.setSize(
      Math.max(1, Math.round(size.width * pr * s)),
      Math.max(1, Math.round(size.height * pr * s)),
    );
  }

  // --- Indicador táctil (sin texto): solo el ícono de "toque" titilando, abajo
  //     al centro. Lo muestra/oculta update() según attract o pantalla vacía. ---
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
      filter: drop-shadow(0 0 22px rgba(168,220,230,0.55));
    `;
    overlay.appendChild(icon);
    overlay.style.display = 'none'; // oculto hasta que update() lo decida
    document.body.appendChild(overlay);
    this.overlay = overlay;
    this.overlayMain = icon;
  }

  // Muestra el mensaje (con pulso). Idempotente: solo actúa en la transición.
  private showMessage(): void {
    if (this.msgVisible || !this.overlay || !this.overlayMain) return;
    this.msgVisible = true;
    this.pulseTween?.kill();
    this.overlay.style.display = '';
    gsap.killTweensOf(this.overlay);
    gsap.fromTo(this.overlay, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'sine.out' });
    gsap.set(this.overlayMain, { opacity: 0.25 });
    this.pulseTween = gsap.to(this.overlayMain, {
      opacity: 0.9,
      duration: 0.85,
      ease: 'sine.inOut',
      repeat: -1,
      yoyo: true,
    });
  }

  // Oculta el mensaje. Idempotente. Desaparición lenta y suave (elegante): el
  // pulso sigue vivo mientras el contenedor se desvanece poco a poco.
  private hideMessage(): void {
    if (!this.msgVisible || !this.overlay) return;
    this.msgVisible = false;
    gsap.killTweensOf(this.overlay);
    gsap.to(this.overlay, {
      opacity: 0,
      duration: 2.2,
      ease: 'sine.inOut',
      onComplete: () => {
        if (this.overlay && !this.msgVisible) {
          this.overlay.style.display = 'none';
          this.pulseTween?.kill();
          this.pulseTween = null;
        }
      },
    });
  }

  // --- Interacción ---
  private toUV(x: number, y: number): { u: number; v: number } {
    return { u: x / this.width, v: 1 - y / this.height }; // y-down → v bottom-up
  }

  onPointerDown(pointer: Pointer): void {
    // Arranca en cualquier punto del rango VISIBLE de la paleta (evita el navy
    // casi negro del extremo bajo, que se confunde con el fondo) y deriva en una
    // dirección al azar → cada toque/trazo muestra un azul distinto y variado.
    const maxIdx = INK_PALETTE.length - 1;
    const colorIndex = 3 + Math.random() * (maxIdx - 3); // 3..15 (visibles)
    const colorVel = (Math.random() * 2 - 1) * C.colorDriftSpeed;
    this.pointers.set(pointer.id, {
      x: pointer.x,
      y: pointer.y,
      startX: pointer.x,
      startY: pointer.y,
      downMs: this.elapsedMs,
      colorIndex,
      colorVel,
    });
    // Tap inmediato: una gota.
    const { u, v } = this.toUV(pointer.x, pointer.y);
    this.pendingTaps.push({ u, v, radius: C.tapRadius, colorIndex });
    this.seeder.notifyInteraction();
  }

  onPointerMove(pointer: Pointer): void {
    const p = this.pointers.get(pointer.id);
    if (!p) return;
    p.x = pointer.x;
    p.y = pointer.y;
  }

  onPointerUp(pointer: Pointer): void {
    this.pointers.delete(pointer.id);
  }

  // Reúne las inyecciones de este frame: los taps pendientes + la inyección
  // continua de cada puntero que sigue presionado (arrastre o sostenido).
  private collectInjections(dt: number): InjectPoint[] {
    const points: InjectPoint[] = this.pendingTaps;
    this.pendingTaps = [];

    const maxIdx = INK_PALETTE.length - 1;
    const moveThresh = C.dragMoveThreshold * this.pr;
    for (const p of this.pointers.values()) {
      // Deriva el color del puntero y rebota dentro del rango visible → el trazo
      // recorre suavemente varios azules en lugar de quedarse en un solo tono.
      p.colorIndex += p.colorVel * dt;
      if (p.colorIndex > maxIdx) { p.colorIndex = maxIdx; p.colorVel = -Math.abs(p.colorVel); }
      else if (p.colorIndex < 2) { p.colorIndex = 2; p.colorVel = Math.abs(p.colorVel); }

      const moved = Math.hypot(p.x - p.startX, p.y - p.startY) > moveThresh;
      const held = this.elapsedMs - p.downMs > C.holdThreshold;
      let radius = 0;
      if (moved) radius = C.dragRadius; // arrastre: estela continua
      else if (held) radius = C.holdRadius; // sostenido: gota grande concentrada
      else continue; // quieto y reciente: el tap ya se inyectó
      const { u, v } = this.toUV(p.x, p.y);
      points.push({ u, v, radius, colorIndex: p.colorIndex });
    }
    return points;
  }

  // --- Attract mode ---
  // La visibilidad real del mensaje la decide update() (attract O pantalla
  // vacía). Aquí solo se registra el estado de attract.
  onAttractEnter(): void {
    this.attract = true;
  }

  onAttractExit(): void {
    this.attract = false;
  }

  // --- Loop ---
  update(dt: number): void {
    this.elapsedMs += dt * 1000;

    // Rotación de preset SIN CORTE + goteo de attract.
    const { reset, drip } = this.seeder.tick(dt, this.attract);
    if (reset) {
      this.currentPreset = reset.presetName;
      // Aditivo (NO vacía la pantalla): las gotas nuevas se suman y la tinta
      // vieja se desvanece sola por su energía → sin parpadeo a negro.
      this.injector.inject(this.renderer, this.rd.texture, this.rd.writeTarget, reset.seeds);
      this.rd.swap();
      this.lastInjectionMs = this.elapsedMs;
    }
    this.applyPreset(this.currentPreset);

    // Inyección de tinta del usuario (+ goteo de attract si lo hay).
    const points = this.collectInjections(dt);
    if (drip) points.push(...drip);
    if (points.length > 0) {
      this.injector.inject(this.renderer, this.rd.texture, this.rd.writeTarget, points);
      this.rd.swap();
      this.lastInjectionMs = this.elapsedMs;
    }

    // Mensaje: visible en attract O cuando la pantalla está VACÍA (la tinta ya
    // se desvaneció), para que nunca quede totalmente en negro sin invitación.
    const empty = this.elapsedMs - this.lastInjectionMs > C.inkLingerMs;
    if (this.attract || empty) this.showMessage();
    else this.hideMessage();

    // Pasos de simulación (acelera la evolución sin esperar minutos).
    for (let i = 0; i < C.stepsPerFrame; i++) {
      this.rd.step(this.renderer);
    }

    // El display lee el estado vigente.
    this.displayMat.uniforms.uState!.value = this.rd.texture;
  }

  render(): void {
    this.renderer.setRenderTarget(null);
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.mainScene, this.camera);
    }
  }

  onResize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.pr = this.renderer.getPixelRatio();
    this.displayMat.uniforms.uAspect!.value = width / height; // logo cuadrado
    this.syncComposerSize();
    // La simulación corre a resolución fija (independiente del canvas): no se
    // redimensiona. El quad de display es clip-space → tampoco.
  }

  destroy(): void {
    this.pulseTween?.kill();
    this.pulseTween = null;
    this.overlay?.remove();
    this.overlay = null;
    this.overlayMain = null;
    this.pointers.clear();
    this.pendingTaps = [];

    this.mainScene.remove(this.displayQuad);
    this.displayQuad.geometry.dispose();
    this.displayMat.dispose();
    this.logoTexture?.dispose();
    this.logoTexture = null;
    this.mainScene.clear();

    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;

    this.injector.destroy();
    this.rd.destroy();
  }
}
