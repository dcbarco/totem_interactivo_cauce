// ===========================================================================
// RioDeSaberesExperience.ts — "Río de Saberes" — Agua Bioluminiscente.
//
// Fluido Navier-Stokes en GPU (sin cambios) renderizado como agua azul cobalto
// profunda con cáusticas brillantes, un VÓRTICE central iridiscente que gira y
// pulsa (llamado a la acción), palabras flotando en halos de luz, y ondas de luz
// de los toques. El logo CAUCE se integra como origen del vórtice.
// ===========================================================================

import {
  CanvasTexture,
  Color,
  OrthographicCamera,
  Scene,
  Texture,
  Vector2,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';

import { FluidSimulation } from './FluidSimulation.ts';
import { DyeRenderer, type Ripple } from './DyeRenderer.ts';
import { KnowledgeCards, type CardPointer } from './KnowledgeCards.ts';
import { RIO_CONSTANTS, FLUID_PALETTE, RIVER_DYE_COLOR, CONNECTIONS } from './constants.ts';
import type { Experience, ExperienceContext, Pointer } from '../../core/types.ts';

const C = RIO_CONSTANTS;

type RGB = readonly [number, number, number];

interface FluidPointer {
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  vx: number;
  vy: number;
  color: RGB;
}

function randomColor(): RGB {
  return FLUID_PALETTE[Math.floor(Math.random() * FLUID_PALETTE.length)]!;
}

export class RioDeSaberesExperience implements Experience {
  readonly id = 'rio-de-saberes';
  readonly displayName = 'Río de Saberes';

  private renderer!: WebGLRenderer;
  private width = 0;
  private height = 0;
  private pr = 1;
  private elapsedMs = 0;
  private lastAutoSplatMs = 0;
  private lastTurbMs = 0;
  private injectFrame = 0;

  private fluid!: FluidSimulation;
  private dyeRenderer!: DyeRenderer;
  private cards!: KnowledgeCards;
  private logoTexture: Texture | null = null;

  private readonly mainScene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private readonly pointers = new Map<number, FluidPointer>();
  private readonly pendingStatic: { u: number; v: number; color: RGB }[] = [];
  private readonly turbInfluences: { x: number; y: number; vx: number; vy: number; born: number }[] = [];
  private readonly ripples: { x: number; y: number; born: number }[] = [];

  // Attract
  private attract = true;
  private touchIcon: HTMLImageElement | null = null;
  private blinkTween: gsap.core.Tween | null = null;

  async init(ctx: ExperienceContext): Promise<void> {
    this.renderer = ctx.renderer;
    this.width = ctx.width;
    this.height = ctx.height;
    this.pr = this.renderer.getPixelRatio();

    // Fondo de borrado en agua profunda (por si asoma).
    this.renderer.setClearColor(
      new Color(C.waterColorBottom[0], C.waterColorBottom[1], C.waterColorBottom[2]),
      1,
    );

    // Tipografía serif elegante (cae a Georgia si no hay red).
    this.loadFont();

    // --- Simulación + logo + display ---
    this.fluid = new FluidSimulation(this.renderer, ctx.rtPool, C.simWidth, C.simHeight);
    const { texture, aspect } = await this.loadLogo();
    this.logoTexture = texture;
    this.dyeRenderer = new DyeRenderer(texture, aspect, this.width / this.height);
    this.mainScene.add(this.dyeRenderer.mesh);

    // --- Palabras (halos) ---
    this.cards = new KnowledgeCards(window.innerWidth, window.innerHeight);

    if (C.ENABLE_BLOOM) this.setupComposer();
    this.buildOverlay();
  }

  private loadFont(): void {
    // Fuentes del proyecto (auto-hospedadas, sin red): Space Grotesk (principal)
    // y Plus Jakarta Sans (secundaria). Se precargan para que los textos no se
    // horneen con la fuente de sistema. Degradación aceptable si fallan.
    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.load('300 32px "Space Grotesk"');
      void document.fonts.load('300 15px "Plus Jakarta Sans"');
    }
  }

  private async loadLogo(): Promise<{ texture: Texture; aspect: number }> {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = C.logoUrl;
    });
    if (img) {
      const tex = new Texture(img);
      tex.needsUpdate = true;
      return { texture: tex, aspect: img.naturalWidth / img.naturalHeight };
    }
    // Respaldo transparente 1×1 (el shader sólo lee el alfa → 0).
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    return { texture: new CanvasTexture(canvas), aspect: 1 };
  }

  private setupComposer(): void {
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.mainScene, this.camera));
    const bloom = new UnrealBloomPass(
      new Vector2(1, 1), C.bloomStrength, C.bloomRadius, C.bloomThreshold,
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
  //     al centro, para invitar a tocar. ---
  private buildOverlay(): void {
    const icon = document.createElement('img');
    icon.src = C.touchIconUrl;
    icon.style.cssText = `
      position: fixed; left: 50%; bottom: 10%; transform: translateX(-50%);
      width: 150px; height: auto; z-index: 20; pointer-events: none;
      opacity: 0.5; filter: drop-shadow(0 0 22px rgba(150,220,255,0.55));
    `;
    document.body.appendChild(icon);
    this.touchIcon = icon;
    this.startPulse();
  }

  private startPulse(): void {
    if (!this.touchIcon) return;
    this.blinkTween?.kill();
    this.touchIcon.style.display = '';
    gsap.set(this.touchIcon, { opacity: 0.25 });
    this.blinkTween = gsap.to(this.touchIcon, {
      opacity: 0.9, duration: 0.85, ease: 'sine.inOut', repeat: -1, yoyo: true,
    });
  }

  private toUV(x: number, y: number): { u: number; v: number } {
    return { u: x / this.width, v: 1 - y / this.height };
  }

  // --- Interacción ---
  onPointerDown(pointer: Pointer): void {
    const color = randomColor();
    this.pointers.set(pointer.id, {
      x: pointer.x, y: pointer.y, lastX: pointer.x, lastY: pointer.y, vx: 0, vy: 0, color,
    });
    const { u, v } = this.toUV(pointer.x, pointer.y);
    this.pendingStatic.push({ u, v, color });

    // El usuario CREA una palabra de saber bajo el dedo (en px CSS).
    this.cards.spawnAt(pointer.x / this.pr, pointer.y / this.pr, performance.now());

    // Onda de luz expansiva (punch visual).
    this.ripples.push({ x: u, y: v, born: this.elapsedMs });
    if (this.ripples.length > C.maxRipples) this.ripples.shift();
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

  onAttractEnter(): void {
    this.attract = true;
    this.startPulse();
  }

  onAttractExit(): void {
    this.attract = false;
    if (this.touchIcon) {
      this.blinkTween?.kill();
      this.blinkTween = null;
      gsap.to(this.touchIcon, {
        opacity: 0, duration: 0.5, ease: 'sine.out',
        onComplete: () => { if (this.touchIcon) this.touchIcon.style.display = 'none'; },
      });
    }
  }

  // --- Loop ---
  update(dt: number): void {
    this.elapsedMs += dt * 1000;
    const aspect = this.width / this.height;
    const da = C.splatDyeAmount;
    const t = this.elapsedMs / 1000;

    // 1) Río en hilos (cascada).
    this.fluid.splatVelocity(0.5, C.riverBandY, 0, -C.riverVelocity, C.riverBandRadius, 0, 1, t);
    this.fluid.splatDye(
      0.5, C.riverBandY,
      RIVER_DYE_COLOR[0] * C.riverDyeIntensity, RIVER_DYE_COLOR[1] * C.riverDyeIntensity,
      RIVER_DYE_COLOR[2] * C.riverDyeIntensity, C.riverBandRadius, 0, 1, t,
    );

    // 1b) Turbulencia ambiental (agua viva sin toques).
    if (this.elapsedMs - this.lastTurbMs > C.ambientTurbInterval) {
      this.lastTurbMs = this.elapsedMs;
      for (let i = 0; i < C.ambientTurbCount; i++) {
        const u = Math.random();
        const v = 0.15 + Math.random() * 0.8;
        const ang = Math.random() * Math.PI * 2;
        const fx = Math.cos(ang) * C.ambientTurbForce;
        const fy = Math.sin(ang) * C.ambientTurbForce - C.ambientTurbForce * 0.4;
        this.fluid.splatVelocity(u, v, fx, fy, C.ambientTurbRadius, aspect);
        this.turbInfluences.push({
          x: (u * this.width) / this.pr, y: ((1 - v) * this.height) / this.pr,
          vx: Math.cos(ang) * C.turbCardPush, vy: (Math.sin(ang) + 0.4) * C.turbCardPush,
          born: this.elapsedMs,
        });
      }
    }
    for (let i = this.turbInfluences.length - 1; i >= 0; i--) {
      if (this.elapsedMs - this.turbInfluences[i]!.born > C.turbCardLifeMs) this.turbInfluences.splice(i, 1);
    }

    // 2) Toques estáticos pendientes (onda radial + tinte).
    for (const s of this.pendingStatic) {
      this.fluid.splatRadial(s.u, s.v, C.staticTouchForce, C.staticTouchRadius, aspect);
      this.fluid.splatDye(s.u, s.v, s.color[0] * da, s.color[1] * da, s.color[2] * da, C.splatRadius, aspect);
    }
    this.pendingStatic.length = 0;

    // 3) Arrastres: velocidad direccional + tinte luminoso.
    const cardPointers: CardPointer[] = [];
    for (const p of this.pointers.values()) {
      const dx = p.x - p.lastX;
      const dy = p.y - p.lastY;
      p.lastX = p.x;
      p.lastY = p.y;
      p.vx = dx;
      p.vy = dy;
      if (Math.hypot(dx, dy) > C.dragMinDelta) {
        const u = p.x / this.width;
        const v = 1 - p.y / this.height;
        const fx = (dx / this.width) * C.splatForce;
        const fy = -(dy / this.height) * C.splatForce;
        this.fluid.splatVelocity(u, v, fx, fy, C.splatRadius, aspect);
        this.fluid.splatDye(u, v, p.color[0] * da, p.color[1] * da, p.color[2] * da, C.splatRadius, aspect);
      }
      cardPointers.push({ x: p.x / this.pr, y: p.y / this.pr, vx: dx / this.pr, vy: dy / this.pr });
    }

    // 4) Splat automático ocasional (attract).
    if (this.attract && this.elapsedMs - this.lastAutoSplatMs > 16000) {
      this.lastAutoSplatMs = this.elapsedMs;
      const u = 0.2 + Math.random() * 0.6;
      const v = 0.2 + Math.random() * 0.6;
      const col = randomColor();
      const f = C.splatForce * 0.25;
      this.fluid.splatVelocity(u, v, (Math.random() - 0.5) * f, (Math.random() - 0.5) * f, C.splatRadius * 2, aspect);
      this.fluid.splatDye(u, v, col[0] * da, col[1] * da, col[2] * da, C.splatRadius * 2, aspect);
    }

    // 5) Simular.
    this.fluid.step();

    // 6) Display: texturas, tiempo, ondas de toque, logo.
    this.dyeRenderer.setTextures(this.fluid.dyeTexture, this.fluid.velocityTexture);
    this.dyeRenderer.setTime(t);
    this.dyeRenderer.setLogoOpacity(this.attract ? C.logoOpacityAttract : C.logoOpacityActive);

    const rippleList: Ripple[] = [];
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const age = (this.elapsedMs - this.ripples[i]!.born) / (C.rippleDurationSec * 1000);
      if (age >= 1) this.ripples.splice(i, 1);
      else rippleList.push({ x: this.ripples[i]!.x, y: this.ripples[i]!.y, age });
    }
    this.dyeRenderer.setRipples(rippleList);

    // 7) Palabras: pointers + turbulencia cercana.
    for (const tb of this.turbInfluences) cardPointers.push({ x: tb.x, y: tb.y, vx: tb.vx, vy: tb.vy });
    this.cards.update(dt, cardPointers, performance.now());

    // 8) El saber fluye por el AGUA: cuando nace una relación, su barrido
    //    luminoso inyecta un destello de tinte cian en el río a su paso. Muy
    //    sutil y limitado (throttle + tope) para no saturar el agua a blanco.
    this.injectFrame++;
    if (CONNECTIONS.injectIntoFluid && (this.injectFrame & 1) === 0) {
      const glow = FLUID_PALETTE[0]!; // cian brillante
      const amt = CONNECTIONS.injectIntensity;
      let n = 0;
      for (const pulse of this.cards.getConnectionPulses()) {
        if (!pulse.fresh) continue; // sólo el barrido de formación tiñe el agua
        if (n++ >= CONNECTIONS.injectMaxPerFrame) break;
        const u = (pulse.x * this.pr) / this.width;
        const v = 1 - (pulse.y * this.pr) / this.height;
        this.fluid.splatDye(u, v, glow[0] * amt, glow[1] * amt, glow[2] * amt, C.splatRadius * 0.7, aspect);
      }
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
    this.dyeRenderer.setAspect(width / height);
    this.syncComposerSize();
    this.cards.resize(window.innerWidth, window.innerHeight);
  }

  destroy(): void {
    this.blinkTween?.kill();
    this.blinkTween = null;
    this.touchIcon?.remove();
    this.touchIcon = null;
    this.pointers.clear();
    this.pendingStatic.length = 0;
    this.ripples.length = 0;
    this.turbInfluences.length = 0;

    this.cards.destroy();

    this.mainScene.remove(this.dyeRenderer.mesh);
    this.dyeRenderer.destroy();
    this.logoTexture?.dispose();
    this.logoTexture = null;
    this.fluid.destroy();

    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.mainScene.clear();
  }
}
