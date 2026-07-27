// ===========================================================================
// RenderTargetPool.ts — pool reutilizable de WebGLRenderTarget
//
// Crítico para el budget de GPU: la SAT TK555V2 tiene Intel UHD integrada y
// pantalla 4K. Las experiencias pesadas (fluido, reacción-difusión) renderizan
// a media resolución hacia un render target y luego hacen upscale al canvas.
// Reutilizar los targets evita asignar/liberar memoria de GPU cada frame.
// ===========================================================================

import { WebGLRenderTarget } from 'three';
import type { RenderTargetOptions } from 'three';

// Resolución máxima de simulación: aunque la pantalla sea 4K (2160×3840),
// las simulaciones corren como máximo a FHD vertical (1080×1920).
const MAX_SIM_WIDTH = 1080;
const MAX_SIM_HEIGHT = 1920;

interface PooledTarget {
  rt: WebGLRenderTarget;
  inUse: boolean;
  key: string;
}

export class RenderTargetPool {
  private pool: PooledTarget[] = [];

  // Limita las dimensiones solicitadas al techo de simulación (FHD).
  static clampSize(width: number, height: number): { width: number; height: number } {
    return {
      width: Math.min(width, MAX_SIM_WIDTH),
      height: Math.min(height, MAX_SIM_HEIGHT),
    };
  }

  // Construye una clave estable para agrupar targets compatibles.
  private buildKey(width: number, height: number, options: RenderTargetOptions): string {
    return [
      width,
      height,
      options.type ?? 'default',
      options.format ?? 'default',
      options.minFilter ?? 'default',
      options.magFilter ?? 'default',
      options.depthBuffer ?? 'default',
    ].join('|');
  }

  // Obtiene un render target libre con las dimensiones/opciones pedidas.
  // Reutiliza uno existente compatible o crea uno nuevo.
  acquire(width: number, height: number, options: RenderTargetOptions = {}): WebGLRenderTarget {
    const { width: w, height: h } = RenderTargetPool.clampSize(width, height);
    const key = this.buildKey(w, h, options);

    const free = this.pool.find((p) => !p.inUse && p.key === key);
    if (free) {
      free.inUse = true;
      return free.rt;
    }

    const rt = new WebGLRenderTarget(w, h, options);
    this.pool.push({ rt, inUse: true, key });
    return rt;
  }

  // Marca un render target como libre para que pueda reutilizarse.
  release(rt: WebGLRenderTarget): void {
    const entry = this.pool.find((p) => p.rt === rt);
    if (entry) {
      entry.inUse = false;
    }
  }

  // Libera la memoria de GPU de todos los targets. Llamar al cambiar de
  // experiencia o al destruir la app.
  disposeAll(): void {
    for (const p of this.pool) {
      p.rt.dispose();
    }
    this.pool = [];
  }
}
