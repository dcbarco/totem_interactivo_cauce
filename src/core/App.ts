// ===========================================================================
// App.ts — clase orquestadora principal del kiosko CAUCE
//
// Responsabilidades:
//  - Crear el renderer Three.js, la escena y la cámara ortográfica compartida.
//  - Instanciar PointerManager, InactivityWatcher, RenderTargetPool, AdminPanel.
//  - Mantener y cambiar la experiencia activa (con fade GSAP).
//  - Correr el loop principal (update + render) y manejar resize.
//  - En desarrollo, mostrar stats.js con el FPS.
// ===========================================================================

import { OrthographicCamera, Scene, WebGLRenderer } from 'three';
import gsap from 'gsap';

import { THEME } from './Theme.ts';
import { PointerManager } from './PointerManager.ts';
import { InactivityWatcher } from './InactivityWatcher.ts';
import { RenderTargetPool } from './RenderTargetPool.ts';
import { AdminPanel } from './AdminPanel.ts';
import { ExperienceRegistry } from './ExperienceRegistry.ts';
import type { Experience, ExperienceContext, Pointer } from './types.ts';

// Límite de devicePixelRatio para no saturar la GPU integrada en 4K.
const MAX_DPR = 2;

export class App {
  private readonly container: HTMLElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: OrthographicCamera;

  private readonly pointers: PointerManager;
  private readonly inactivity: InactivityWatcher;
  private readonly rtPool: RenderTargetPool;
  private readonly admin: AdminPanel;

  readonly registry = new ExperienceRegistry();

  private current: Experience | null = null;
  private switching = false;

  // Dimensiones en píxeles del drawing buffer (coinciden con las coords de los punteros).
  private width = 0;
  private height = 0;

  // Loop
  private rafId = 0;
  private lastTime = 0;
  private fps = 0;

  private readonly isDev = import.meta.env.DEV;

  constructor(container: HTMLElement) {
    this.container = container;

    // --- Renderer ---
    this.renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    this.renderer.setClearColor(THEME.colors.darkTeal, 1);
    this.container.appendChild(this.renderer.domElement);

    // --- Escena y cámara ortográfica compartida (espacio de píxeles) ---
    this.scene = new Scene();
    this.camera = new OrthographicCamera(0, 1, 0, 1, -1000, 1000);
    this.camera.position.z = 10;

    // --- Núcleo ---
    this.rtPool = new RenderTargetPool();
    this.pointers = new PointerManager(this.renderer.domElement);
    this.inactivity = new InactivityWatcher(this.pointers, THEME.timing.inactivityThreshold);
    this.admin = new AdminPanel(this.registry, {
      onSwitch: (id) => void this.switchToExperience(id),
      getFps: () => this.fps,
    });

    // Conecta los eventos de puntero a la experiencia activa.
    this.pointers.onPointerDown((p) => this.current?.onPointerDown?.(p));
    this.pointers.onPointerMove((p) => this.current?.onPointerMove?.(p));
    this.pointers.onPointerUp((p) => this.current?.onPointerUp?.(p));

    // Modo atracción.
    this.inactivity.onIdle = () => this.current?.onAttractEnter?.();
    this.inactivity.onActive = () => this.current?.onAttractExit?.();

    // En producción se oculta el cursor (regla CSS body.prod). El FPS se
    // consulta desde el AdminPanel (getFps), sin overlay en pantalla.
    if (!this.isDev) {
      document.body.classList.add('prod');
    }

    this.resize();
    window.addEventListener('resize', this.resize);
  }

  // Construye el contexto que se entrega a cada experiencia.
  private buildContext(): ExperienceContext {
    return {
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      pointers: this.pointers.pointers,
      width: this.width,
      height: this.height,
      theme: THEME,
      rtPool: this.rtPool,
    };
  }

  // Cambia a la experiencia con el id dado: fade out, destroy, init, fade in.
  async switchToExperience(id: string): Promise<void> {
    if (this.switching) return;
    const next = this.registry.create(id);
    if (!next) {
      console.warn(`[App] Experiencia desconocida: "${id}"`);
      return;
    }
    this.switching = true;

    const canvas = this.renderer.domElement;
    const duration = THEME.timing.transitionDuration / 1000;

    // Fade out (si ya hay una experiencia montada).
    if (this.current) {
      await gsap.to(canvas, { opacity: 0, duration: duration / 2 }).then();
      this.current.destroy();
      this.current = null;
    }

    // Limpia suscriptores de la experiencia anterior y libera RTs.
    this.scene.clear();
    this.rtPool.disposeAll();

    // Monta la nueva.
    await next.init(this.buildContext());
    next.onResize?.(this.width, this.height);
    this.current = next;

    // Fade in.
    await gsap.to(canvas, { opacity: 1, duration: duration / 2 }).then();
    this.switching = false;
  }

  // Arranca el loop principal y el vigilante de inactividad.
  start(): void {
    this.inactivity.start();
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private loop = (time: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min((time - this.lastTime) / 1000, 0.1); // clamp anti-saltos
    this.lastTime = time;
    if (dt > 0) this.fps = 1 / dt;

    if (this.current && !this.switching) {
      this.current.update(dt);
      this.current.render();
    }
  };

  // Ajusta renderer y cámara al tamaño de la ventana.
  private resize = (): void => {
    const cssWidth = window.innerWidth;
    const cssHeight = window.innerHeight;
    this.renderer.setSize(cssWidth, cssHeight);

    const pr = this.renderer.getPixelRatio();
    this.width = Math.round(cssWidth * pr);
    this.height = Math.round(cssHeight * pr);

    // Cámara ortográfica en espacio de píxeles del drawing buffer.
    // Origen arriba-izquierda (y crece hacia abajo) para coincidir con los punteros.
    // OJO: top=0 < bottom=height invierte el eje Y, lo que invierte el winding de
    // las caras. Las experiencias con geometría plana deben usar side: DoubleSide
    // (o invertir el winding) para no quedar back-face culled. Ver PlaceholderExperience.
    this.camera.left = 0;
    this.camera.right = this.width;
    this.camera.top = 0;
    this.camera.bottom = this.height;
    this.camera.updateProjectionMatrix();

    this.current?.onResize?.(this.width, this.height);
  };

  destroy(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.resize);
    this.current?.destroy();
    this.current = null;
    this.admin.destroy();
    this.inactivity.destroy();
    this.pointers.destroy();
    this.rtPool.disposeAll();
    this.renderer.dispose();
  }

  // Expuesto por si alguna utilidad externa necesita un puntero puntual.
  getPointer(id: number): Pointer | undefined {
    return this.pointers.pointers.get(id);
  }
}
