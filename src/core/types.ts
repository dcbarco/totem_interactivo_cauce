// ===========================================================================
// types.ts — interfaces y tipos compartidos por el núcleo y las experiencias
// ===========================================================================

import type { OrthographicCamera, Scene, WebGLRenderer } from 'three';
import type { ThemeTokens } from './Theme.ts';
import type { RenderTargetPool } from './RenderTargetPool.ts';

// Un puntero táctil activo, en coordenadas de píxeles del canvas.
export interface Pointer {
  id: number;
  x: number; // coordenadas en píxeles (espacio del canvas)
  y: number;
  startX: number;
  startY: number;
  startTime: number;
  isActive: boolean;
}

// Contexto que el núcleo entrega a cada experiencia en su init().
export interface ExperienceContext {
  scene: Scene;
  camera: OrthographicCamera;
  renderer: WebGLRenderer;
  pointers: Map<number, Pointer>;
  width: number;
  height: number;
  theme: ThemeTokens;
  rtPool: RenderTargetPool;
}

// Contrato que toda experiencia intercambiable debe cumplir.
export interface Experience {
  id: string;
  displayName: string;

  // Ciclo de vida
  init(ctx: ExperienceContext): Promise<void>;
  update(dt: number): void;
  render(): void;
  destroy(): void;

  // Eventos de puntero (opcionales)
  onPointerDown?(pointer: Pointer): void;
  onPointerMove?(pointer: Pointer): void;
  onPointerUp?(pointer: Pointer): void;

  // Modo atracción (inactividad)
  onAttractEnter?(): void;
  onAttractExit?(): void;

  // Cambios de tamaño de la ventana
  onResize?(width: number, height: number): void;
}

// Re-export por conveniencia para que las experiencias importen todo desde aquí.
export type { ThemeTokens } from './Theme.ts';
