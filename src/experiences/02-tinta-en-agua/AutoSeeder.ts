// ===========================================================================
// AutoSeeder.ts — ciclo de reset automático y semillas para attract mode.
//
// Para que la simulación nunca se sature, cada cierto tiempo SIN interacción se
// hace un "reset orgánico":
//   1) se atenúa f (feed) hacia 0 durante resetFadeDuration → los patrones se
//      desvanecen solos (no es un corte abrupto),
//   2) al terminar el fade se siembra de nuevo con un preset distinto.
//
// Esta clase solo lleva la cuenta del tiempo y produce las semillas/preset; la
// experiencia aplica el fFactor a f y ejecuta el sembrado.
// ===========================================================================

import { TINTA_CONSTANTS, INK_PALETTE, type PresetName } from './constants.ts';
import type { InjectPoint } from './InkInjector.ts';

const C = TINTA_CONSTANTS;

export interface ResetInfo {
  presetName: PresetName;
  seeds: InjectPoint[];
}

export class AutoSeeder {
  private timer = 0; // ms desde el último cambio de preset/interacción
  private dripTimer = 0; // ms desde el último goteo en attract
  private presetIndex: number;

  constructor() {
    const i = C.presets.indexOf(C.defaultPreset);
    this.presetIndex = i >= 0 ? i : 0;
  }

  // Avanza el ciclo. Como la tinta ya tiene vida finita (se limpia sola), NO se
  // hace fade-a-negro: la rotación de preset es SIN CORTE (cambia parámetros y
  // añade gotas de forma aditiva). isAttract alarga el intervalo (3 vs 4 min) y
  // habilita el goteo que mantiene vivo el lienzo.
  tick(dt: number, isAttract: boolean): { reset: ResetInfo | null; drip: InjectPoint[] | null } {
    const ms = dt * 1000;

    // Goteo de attract: gotas nuevas periódicas (lluvia sobre el agua).
    let drip: InjectPoint[] | null = null;
    if (isAttract) {
      this.dripTimer += ms;
      if (this.dripTimer >= C.attractDripInterval) {
        this.dripTimer = 0;
        drip = [this.makeSeed()];
      }
    } else {
      this.dripTimer = 0;
    }

    // Rotación de preset (variedad), sin vaciar la pantalla.
    let reset: ResetInfo | null = null;
    this.timer += ms;
    const interval = isAttract ? C.resetIntervalIdle : C.resetIntervalActive;
    if (this.timer >= interval) {
      this.timer = 0;
      reset = { presetName: this.advancePreset(), seeds: this.makeSeeds() };
    }
    return { reset, drip };
  }

  // La interacción reinicia el reloj del cambio de preset.
  notifyInteraction(): void {
    this.timer = 0;
  }

  // Preset inicial (el por defecto).
  get initialPreset(): PresetName {
    return C.presets[this.presetIndex] ?? C.defaultPreset;
  }

  // Semillas iniciales para arrancar la experiencia.
  makeInitialSeeds(): InjectPoint[] {
    return this.makeSeeds();
  }

  private advancePreset(): PresetName {
    this.presetIndex = (this.presetIndex + 1) % C.presets.length;
    return C.presets[this.presetIndex]!;
  }

  // Genera seedCount gotas en posiciones aleatorias (lejos de los bordes).
  private makeSeeds(): InjectPoint[] {
    const seeds: InjectPoint[] = [];
    for (let i = 0; i < C.seedCount; i++) seeds.push(this.makeSeed());
    return seeds;
  }

  // Una gota aleatoria (lejos de los bordes), color de la paleta al azar.
  private makeSeed(): InjectPoint {
    return {
      u: 0.15 + Math.random() * 0.7,
      v: 0.15 + Math.random() * 0.7,
      radius: C.holdRadius,
      colorIndex: Math.floor(Math.random() * INK_PALETTE.length),
    };
  }
}
