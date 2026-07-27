// ===========================================================================
// PlaceholderExperience.ts — experiencia "hola mundo"
//
// Verifica que todo el pipeline arranca: renderer Three.js, cámara, punteros,
// modo atracción y registro. NO es una de las 4 experiencias reales.
//
// Nota de diseño: el texto ("CAUCE" + "Toca para probar") se dibuja con un
// overlay HTML en vez de geometría de texto Three.js. Renderizar tipografías
// en Three requiere cargar y parsear fuentes; para un placeholder es más
// simple y liviano un overlay DOM. Las experiencias reales pueden renderizar
// texto como prefieran. (Ver README → "Desviaciones".)
// ===========================================================================

import {
  CircleGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import gsap from 'gsap';

import { THEME, randomPaletteColor } from '../../core/Theme.ts';
import type { Experience, ExperienceContext, Pointer } from '../../core/types.ts';

// Geometría unitaria reutilizada por todos los círculos (se escala por instancia).
const CIRCLE_SEGMENTS = 48;
const CIRCLE_BASE_RADIUS = 60; // px en el espacio del drawing buffer
const FADE_DURATION = 1.0; // segundos

interface Ripple {
  mesh: Mesh<CircleGeometry, MeshBasicMaterial>;
  age: number;
}

export class PlaceholderExperience implements Experience {
  readonly id = 'placeholder';
  readonly displayName = 'Placeholder (hola mundo)';

  private scene!: Scene;
  private camera!: OrthographicCamera;
  private renderer!: WebGLRenderer;
  private geometry!: CircleGeometry;

  private readonly ripples: Ripple[] = [];

  // Overlay de texto (DOM).
  private overlay: HTMLDivElement | null = null;
  private pulseTween: gsap.core.Tween | null = null;

  async init(ctx: ExperienceContext): Promise<void> {
    this.scene = ctx.scene;
    this.camera = ctx.camera;
    this.renderer = ctx.renderer;
    this.renderer.setClearColor(THEME.colors.darkTeal, 1);

    this.geometry = new CircleGeometry(CIRCLE_BASE_RADIUS, CIRCLE_SEGMENTS);

    this.buildOverlay();
  }

  // Construye el overlay de texto centrado.
  private buildOverlay(): void {
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 10;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 16px;
      pointer-events: none; text-align: center;
      transform-origin: center center;
    `;

    const title = document.createElement('div');
    title.textContent = 'CAUCE';
    title.style.cssText = `
      font-family: ${THEME.fonts.display};
      color: ${THEME.colors.cream};
      font-size: clamp(64px, 12vw, 220px);
      letter-spacing: 0.04em; line-height: 1;
    `;

    const subtitle = document.createElement('div');
    subtitle.textContent = 'Toca para probar';
    subtitle.style.cssText = `
      font-family: ${THEME.fonts.body};
      color: ${THEME.colors.cream};
      opacity: 0.8;
      font-size: clamp(20px, 3vw, 48px);
    `;

    overlay.append(title, subtitle);
    document.body.appendChild(overlay);
    this.overlay = overlay;
  }

  // Cada toque crea un círculo de color que se desvanece en 1s.
  onPointerDown(pointer: Pointer): void {
    const material = new MeshBasicMaterial({
      color: new Color(randomPaletteColor()),
      transparent: true,
      opacity: 0.9,
      // La cámara ortográfica compartida usa Y hacia abajo (top=0, bottom=height)
      // para que las coords coincidan con las del puntero. Esa inversión de Y
      // invierte el winding de las caras, así que el culling FrontSide descartaría
      // esta geometría plana. DoubleSide la hace visible siempre.
      side: DoubleSide,
    });
    const mesh = new Mesh(this.geometry, material);
    mesh.position.set(pointer.x, pointer.y, 0);
    this.scene.add(mesh);
    this.ripples.push({ mesh, age: 0 });
  }

  update(dt: number): void {
    // Avanza y desvanece los círculos; descarta los que terminaron.
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i]!;
      r.age += dt;
      const t = Math.min(r.age / FADE_DURATION, 1);
      r.mesh.material.opacity = 0.9 * (1 - t);
      r.mesh.scale.setScalar(1 + t * 0.6); // crece levemente al desvanecer
      if (t >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.ripples.splice(i, 1);
      }
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  // Modo atracción: el texto pulsa suavemente.
  onAttractEnter(): void {
    if (!this.overlay) return;
    this.pulseTween?.kill();
    this.pulseTween = gsap.to(this.overlay, {
      scale: 1.06,
      duration: 1.4,
      ease: 'sine.inOut',
      repeat: -1,
      yoyo: true,
    });
  }

  onAttractExit(): void {
    if (!this.overlay) return;
    this.pulseTween?.kill();
    this.pulseTween = null;
    gsap.to(this.overlay, { scale: 1, duration: 0.4, ease: 'sine.out' });
  }

  destroy(): void {
    this.pulseTween?.kill();
    this.pulseTween = null;

    for (const r of this.ripples) {
      this.scene.remove(r.mesh);
      r.mesh.material.dispose();
    }
    this.ripples.length = 0;

    this.geometry.dispose();
    this.overlay?.remove();
    this.overlay = null;
  }
}
