// ===========================================================================
// AdminPanel.ts — panel de administración oculto
//
// Se activa con un gesto secreto: 4 toques rápidos (en < 2s) dentro de la
// esquina superior izquierda (zona de 100×100 px). Muestra un overlay con la
// lista de experiencias (botones grandes tocables), un botón "Cerrar" y el FPS
// actual. Se cierra con "Cerrar" o tras 60s sin interacción.
//
// No persiste nada (requisito: kiosko público sin almacenamiento).
// ===========================================================================

import { THEME } from './Theme.ts';
import type { ExperienceRegistry } from './ExperienceRegistry.ts';

// Parámetros del gesto secreto.
const SECRET_CORNER = 100; // px de la esquina superior izquierda
const SECRET_TAPS = 4;
const SECRET_WINDOW = 2000; // ms para completar los toques
const AUTO_CLOSE = 60000; // ms de inactividad antes de cerrar

interface AdminCallbacks {
  // Cambia a la experiencia indicada.
  onSwitch: (id: string) => void;
  // Devuelve el FPS actual para mostrarlo en el panel.
  getFps: () => number;
}

export class AdminPanel {
  private readonly registry: ExperienceRegistry;
  private readonly callbacks: AdminCallbacks;

  private overlay: HTMLDivElement | null = null;
  private fpsLabel: HTMLSpanElement | null = null;

  private tapTimes: number[] = [];
  private autoCloseTimer = 0;
  private fpsInterval = 0;
  private open = false;

  constructor(registry: ExperienceRegistry, callbacks: AdminCallbacks) {
    this.registry = registry;
    this.callbacks = callbacks;
    // El gesto secreto se escucha a nivel de ventana (captura) para funcionar
    // incluso si una experiencia consume los eventos del canvas.
    window.addEventListener('pointerdown', this.handleSecretTap, true);
  }

  // --- Detección del gesto secreto ---
  private handleSecretTap = (e: PointerEvent): void => {
    if (this.open) return;
    if (e.clientX > SECRET_CORNER || e.clientY > SECRET_CORNER) {
      this.tapTimes = [];
      return;
    }
    const now = performance.now();
    this.tapTimes.push(now);
    // Conserva solo los toques dentro de la ventana temporal.
    this.tapTimes = this.tapTimes.filter((t) => now - t <= SECRET_WINDOW);
    if (this.tapTimes.length >= SECRET_TAPS) {
      this.tapTimes = [];
      this.show();
    }
  };

  // --- Construcción y apertura del overlay ---
  private show(): void {
    if (this.open) return;
    this.open = true;

    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 9999;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 24px; padding: 48px;
      background: rgba(13, 61, 61, 0.95);
      font-family: ${THEME.fonts.body};
      color: ${THEME.colors.cream};
    `;

    const title = document.createElement('h1');
    title.textContent = 'Panel de administración';
    title.style.cssText = `font-size: 32px; font-weight: 700; margin-bottom: 8px;`;
    overlay.appendChild(title);

    // Lista de experiencias como botones grandes.
    const list = document.createElement('div');
    list.style.cssText = `
      display: flex; flex-direction: column; gap: 16px;
      width: min(640px, 80vw);
    `;
    for (const exp of this.registry.list()) {
      const btn = document.createElement('button');
      btn.textContent = exp.displayName;
      btn.style.cssText = this.buttonStyle(THEME.colors.teal);
      btn.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        this.callbacks.onSwitch(exp.id);
        this.hide();
      });
      list.appendChild(btn);
    }
    overlay.appendChild(list);

    // Indicador de FPS.
    const fps = document.createElement('div');
    fps.style.cssText = `font-size: 18px; opacity: 0.85;`;
    const fpsLabel = document.createElement('span');
    fpsLabel.textContent = '—';
    fps.append('FPS: ', fpsLabel);
    this.fpsLabel = fpsLabel;
    overlay.appendChild(fps);

    // Botón cerrar.
    const close = document.createElement('button');
    close.textContent = 'Cerrar';
    close.style.cssText = this.buttonStyle(THEME.colors.orange) + 'width: min(320px, 60vw);';
    close.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      this.hide();
    });
    overlay.appendChild(close);

    // Cualquier interacción dentro del overlay reinicia el auto-cierre.
    overlay.addEventListener('pointerdown', this.resetAutoClose, true);

    document.body.appendChild(overlay);
    this.overlay = overlay;

    // Refresca el FPS cada 500ms mientras el panel está abierto.
    this.fpsInterval = window.setInterval(() => {
      if (this.fpsLabel) this.fpsLabel.textContent = String(Math.round(this.callbacks.getFps()));
    }, 500);

    this.resetAutoClose();
  }

  private hide(): void {
    if (!this.open) return;
    this.open = false;
    if (this.autoCloseTimer) window.clearTimeout(this.autoCloseTimer);
    if (this.fpsInterval) window.clearInterval(this.fpsInterval);
    this.overlay?.remove();
    this.overlay = null;
    this.fpsLabel = null;
  }

  private resetAutoClose = (): void => {
    if (this.autoCloseTimer) window.clearTimeout(this.autoCloseTimer);
    this.autoCloseTimer = window.setTimeout(() => this.hide(), AUTO_CLOSE);
  };

  private buttonStyle(bg: string): string {
    return `
      min-height: 80px; padding: 0 24px;
      border: none; border-radius: 12px;
      background: ${bg}; color: ${THEME.colors.cream};
      font-family: ${THEME.fonts.body}; font-size: 22px; font-weight: 600;
      cursor: pointer; touch-action: manipulation;
    `;
  }

  destroy(): void {
    window.removeEventListener('pointerdown', this.handleSecretTap, true);
    this.hide();
  }
}
