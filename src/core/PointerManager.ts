// ===========================================================================
// PointerManager.ts — gestión de punteros táctiles
//
// Escucha los eventos pointer* sobre el canvas, mantiene un mapa de punteros
// activos y suaviza las coordenadas con un One Euro Filter (el IR touch sobre
// vidrio tiene jitter notable). Convierte coordenadas de pantalla a píxeles del
// canvas considerando devicePixelRatio.
// ===========================================================================

import type { Pointer } from './types.ts';

// --- One Euro Filter -------------------------------------------------------
// Filtro adaptativo: suaviza mucho cuando el dedo está quieto (mata jitter) y
// poco cuando se mueve rápido (mantiene baja latencia).
// Referencia: Casiez, Roussel & Vogel, 2012.

class LowPassFilter {
  private hasLast = false;
  private lastValue = 0;
  private lastFiltered = 0;

  filter(value: number, alpha: number): number {
    if (!this.hasLast) {
      this.hasLast = true;
      this.lastFiltered = value;
    } else {
      this.lastFiltered = alpha * value + (1 - alpha) * this.lastFiltered;
    }
    this.lastValue = value;
    return this.lastFiltered;
  }

  get last(): number {
    return this.lastValue;
  }

  get initialized(): boolean {
    return this.hasLast;
  }
}

class OneEuroFilter {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private readonly xFilter = new LowPassFilter();
  private readonly dxFilter = new LowPassFilter();
  private lastTime = -1;

  constructor(minCutoff = 1.0, beta = 0.015, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(value: number, timestamp: number): number {
    let dt = 1 / 60;
    if (this.lastTime >= 0 && timestamp > this.lastTime) {
      dt = (timestamp - this.lastTime) / 1000;
    }
    this.lastTime = timestamp;

    const prev = this.xFilter.initialized ? this.xFilter.last : value;
    const dx = (value - prev) / dt;
    const edx = this.dxFilter.filter(dx, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, this.alpha(cutoff, dt));
  }
}

// --- Estado interno por puntero --------------------------------------------

interface PointerState {
  pointer: Pointer;
  filterX: OneEuroFilter;
  filterY: OneEuroFilter;
}

type PointerCallback = (pointer: Pointer) => void;

export class PointerManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly states = new Map<number, PointerState>();

  // Mapa público de punteros activos (lo consume el ExperienceContext).
  readonly pointers = new Map<number, Pointer>();

  // Suscriptores
  private downCallbacks: PointerCallback[] = [];
  private moveCallbacks: PointerCallback[] = [];
  private upCallbacks: PointerCallback[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.canvas.addEventListener('pointerdown', this.handleDown);
    this.canvas.addEventListener('pointermove', this.handleMove);
    this.canvas.addEventListener('pointerup', this.handleUp);
    this.canvas.addEventListener('pointercancel', this.handleUp);
    // Evita el menú contextual del long-press en pantallas táctiles.
    this.canvas.addEventListener('contextmenu', this.preventDefault);
  }

  // --- Suscripción de la experiencia activa ---
  onPointerDown(cb: PointerCallback): void {
    this.downCallbacks.push(cb);
  }
  onPointerMove(cb: PointerCallback): void {
    this.moveCallbacks.push(cb);
  }
  onPointerUp(cb: PointerCallback): void {
    this.upCallbacks.push(cb);
  }

  // Limpia todos los suscriptores. El núcleo lo llama al cambiar de experiencia
  // para que la experiencia anterior no siga recibiendo eventos.
  clearSubscribers(): void {
    this.downCallbacks = [];
    this.moveCallbacks = [];
    this.upCallbacks = [];
  }

  // Convierte coordenadas de cliente a píxeles del drawing buffer del canvas.
  // Escala por la razón entre el tamaño REAL del buffer (canvas.width/height) y
  // el tamaño en CSS (rect): así el mapeo es correcto sin importar el
  // devicePixelRatio ni si el CSS estira el canvas (p. ej. modo responsive).
  private toCanvasPixels(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = rect.width > 0 ? this.canvas.width / rect.width : 1;
    const sy = rect.height > 0 ? this.canvas.height / rect.height : 1;
    const x = (clientX - rect.left) * sx;
    const y = (clientY - rect.top) * sy;
    return { x, y };
  }

  private handleDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture?.(e.pointerId);
    const { x, y } = this.toCanvasPixels(e.clientX, e.clientY);
    const pointer: Pointer = {
      id: e.pointerId,
      x,
      y,
      startX: x,
      startY: y,
      startTime: performance.now(),
      isActive: true,
    };
    const state: PointerState = {
      pointer,
      filterX: new OneEuroFilter(),
      filterY: new OneEuroFilter(),
    };
    // Inicializa los filtros con la primera muestra.
    pointer.x = state.filterX.filter(x, e.timeStamp);
    pointer.y = state.filterY.filter(y, e.timeStamp);
    pointer.startX = pointer.x;
    pointer.startY = pointer.y;

    this.states.set(e.pointerId, state);
    this.pointers.set(e.pointerId, pointer);
    this.emit(this.downCallbacks, pointer);
  };

  private handleMove = (e: PointerEvent): void => {
    const state = this.states.get(e.pointerId);
    if (!state) return;
    const { x, y } = this.toCanvasPixels(e.clientX, e.clientY);
    state.pointer.x = state.filterX.filter(x, e.timeStamp);
    state.pointer.y = state.filterY.filter(y, e.timeStamp);
    this.emit(this.moveCallbacks, state.pointer);
  };

  private handleUp = (e: PointerEvent): void => {
    const state = this.states.get(e.pointerId);
    if (!state) return;
    state.pointer.isActive = false;
    this.emit(this.upCallbacks, state.pointer);
    this.states.delete(e.pointerId);
    this.pointers.delete(e.pointerId);
    this.canvas.releasePointerCapture?.(e.pointerId);
  };

  private preventDefault = (e: Event): void => {
    e.preventDefault();
  };

  private emit(callbacks: PointerCallback[], pointer: Pointer): void {
    for (const cb of callbacks) cb(pointer);
  }

  // Número de punteros activos actualmente.
  get activeCount(): number {
    return this.pointers.size;
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.handleDown);
    this.canvas.removeEventListener('pointermove', this.handleMove);
    this.canvas.removeEventListener('pointerup', this.handleUp);
    this.canvas.removeEventListener('pointercancel', this.handleUp);
    this.canvas.removeEventListener('contextmenu', this.preventDefault);
    this.clearSubscribers();
    this.states.clear();
    this.pointers.clear();
  }
}
