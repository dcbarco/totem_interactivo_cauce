// ===========================================================================
// InactivityWatcher.ts — vigilante de inactividad (attract mode)
//
// Observa el PointerManager. Si no hay punteros activos durante más que el
// threshold, dispara onIdle() (entrar en modo atracción). Cuando vuelve a
// haber actividad tras estar idle, dispara onActive(). Inicia en estado idle.
// ===========================================================================

import type { PointerManager } from './PointerManager.ts';

export class InactivityWatcher {
  private readonly pointers: PointerManager;
  private readonly threshold: number;

  private idle = true; // inicia en idle (attract mode)
  private lastActivity = performance.now();
  private rafId = 0;
  private running = false;

  // Callbacks que el núcleo asigna.
  onIdle: () => void = () => {};
  onActive: () => void = () => {};

  constructor(pointers: PointerManager, thresholdMs: number) {
    this.pointers = pointers;
    this.threshold = thresholdMs;

    // Cualquier pointerdown cuenta como actividad inmediata.
    this.pointers.onPointerDown(this.markActivity);
    this.pointers.onPointerMove(this.markActivity);
  }

  private markActivity = (): void => {
    this.lastActivity = performance.now();
    if (this.idle) {
      this.idle = false;
      this.onActive();
    }
  };

  // Arranca el bucle de chequeo.
  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastActivity = performance.now();
    this.tick();
  }

  private tick = (): void => {
    if (!this.running) return;
    const now = performance.now();
    const hasActive = this.pointers.activeCount > 0;

    if (hasActive) {
      this.lastActivity = now;
      if (this.idle) {
        this.idle = false;
        this.onActive();
      }
    } else if (!this.idle && now - this.lastActivity >= this.threshold) {
      this.idle = true;
      this.onIdle();
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  get isIdle(): boolean {
    return this.idle;
  }

  destroy(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }
}
