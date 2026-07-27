// ===========================================================================
// ConceptConnections.ts — "Corrientes de sentido"
//
// Dibuja las RELACIONES entre palabras de saber como filamentos vivos que
// ondulan con la corriente (como algas bajo el agua), no como líneas rectas. Por
// cada filamento viajan pulsos de luz bidireccionales ("paquetes de significado")
// y, al nacer una relación, un barrido luminoso la recorre. La fuerza de la
// relación (tags compartidos) controla grosor, brillo y cantidad de pulsos.
//
// Todo se pinta en un canvas 2D superpuesto (por encima del agua, por debajo del
// texto), en px CSS. Expone además las posiciones de los pulsos para que la
// experiencia pueda iluminar el AGUA a lo largo del filamento (el saber fluye
// por el río).
// ===========================================================================

import { CONNECTIONS as K, TAG_COLORS, REL_PHRASES, TAG_PRIORITY } from './constants.ts';

export interface ConceptNode {
  uid: number;
  title: string; // nombre del concepto (para describir la relación del vecino)
  x: number; // px CSS (centro de la palabra)
  y: number;
  alpha: number; // opacidad de la palabra (0..1) → atenúa sus relaciones
  tags: readonly string[];
  color: readonly [number, number, number];
}

// Relación primaria de una palabra: con quién se unió y qué frase la describe.
export interface Relation {
  partnerTitle: string;
  phrase: string;
  strength: number;
}

// Pulso en el mundo (px CSS) que la experiencia puede inyectar en el fluido.
export interface FlowPulse {
  x: number;
  y: number;
  strength: number;
  fresh: boolean; // recién nacido (barrido de formación) → más intenso
}

interface Vec {
  x: number;
  y: number;
}

// Color primario de un nodo según su primer tag (cae a un cian por defecto).
export function nodeColor(tags: readonly string[]): readonly [number, number, number] {
  for (const t of tags) {
    const c = TAG_COLORS[t];
    if (c) return c;
  }
  return [120, 220, 255];
}

export class ConceptConnections {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width: number;
  private height: number;
  private scale: number;

  // Relaciones activas: key "menorUid_mayorUid" → instante de nacimiento.
  private readonly born = new Map<string, number>();
  // Pulsos de este frame (para inyectar en el fluido).
  private pulses: FlowPulse[] = [];
  // Relación primaria por palabra (uid → con quién se unió y su frase). Se
  // reconstruye cada frame para que los textos cambien según las variables.
  private relations = new Map<number, Relation>();

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.scale = Math.min(window.devicePixelRatio || 1, 1.5);

    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = `
      position: fixed; inset: 0; z-index: 14; pointer-events: none;
    `;
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.applySize();
  }

  private applySize(): void {
    this.canvas.width = Math.round(this.width * this.scale);
    this.canvas.height = Math.round(this.height * this.scale);
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.applySize();
  }

  // Punto de una curva cúbica de Bézier.
  private static cubic(p0: Vec, c1: Vec, c2: Vec, p1: Vec, u: number): Vec {
    const m = 1 - u;
    const a = m * m * m;
    const b = 3 * m * m * u;
    const c = 3 * m * u * u;
    const d = u * u * u;
    return {
      x: a * p0.x + b * c1.x + c * c2.x + d * p1.x,
      y: a * p0.y + b * c1.y + c * c2.y + d * p1.y,
    };
  }

  // Recalcula relaciones a partir de los nodos vivos y las dibuja.
  update(nodes: ReadonlyArray<ConceptNode>, nowMs: number): void {
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    this.pulses = [];

    // Índice de nodos por uid para limpiar relaciones muertas.
    const alive = new Set<number>();
    for (const n of nodes) alive.add(n.uid);

    // Purga relaciones cuyos nodos ya no existen.
    for (const key of [...this.born.keys()]) {
      const [a, b] = key.split('_');
      if (!alive.has(Number(a)) || !alive.has(Number(b))) this.born.delete(key);
    }

    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    // Relación primaria por palabra: se reconstruye cada frame.
    this.relations = new Map();

    const t = nowMs * 0.001;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        const tag = primarySharedTag(a.tags, b.tags);
        if (tag === null) continue;
        const strength = sharedTags(a.tags, b.tags);

        const key = a.uid < b.uid ? `${a.uid}_${b.uid}` : `${b.uid}_${a.uid}`;
        let bornMs = this.born.get(key);
        if (bornMs === undefined) {
          bornMs = nowMs;
          this.born.set(key, bornMs);
        }

        // Registra la relación (la primaria de cada palabra = la más fuerte;
        // en empate, la más reciente). Así el texto describe su mejor vínculo.
        const phrase = REL_PHRASES[tag] ?? 'se reconocen';
        this.considerRelation(a.uid, { partnerTitle: b.title, phrase, strength }, bornMs);
        this.considerRelation(b.uid, { partnerTitle: a.title, phrase, strength }, bornMs);

        this.drawConnection(a, b, strength, key, bornMs, nowMs, t);
      }
    }

    ctx.globalCompositeOperation = 'source-over';
  }

  // Guarda la relación de una palabra si es mejor que la ya registrada.
  private readonly relBorn = new Map<number, number>();
  private considerRelation(uid: number, rel: Relation, bornMs: number): void {
    const cur = this.relations.get(uid);
    if (!cur) {
      this.relations.set(uid, rel);
      this.relBorn.set(uid, bornMs);
      return;
    }
    const curBorn = this.relBorn.get(uid) ?? 0;
    if (rel.strength > cur.strength || (rel.strength === cur.strength && bornMs > curBorn)) {
      this.relations.set(uid, rel);
      this.relBorn.set(uid, bornMs);
    }
  }

  // Relación primaria actual de una palabra (o undefined si no tiene ninguna).
  getRelation(uid: number): Relation | undefined {
    return this.relations.get(uid);
  }

  private drawConnection(
    a: ConceptNode, b: ConceptNode, strength: number,
    key: string, bornMs: number, nowMs: number, t: number,
  ): void {
    const ctx = this.ctx;
    const p0: Vec = { x: a.x, y: a.y };
    const p1: Vec = { x: b.x, y: b.y };
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    // Perpendicular unitaria (para el ondular lateral).
    const px = -dy / len;
    const py = dx / len;

    // Fase estable por relación (a partir del key) para que cada una ondule
    // distinto.
    const phase = hashPhase(key);
    const amp = Math.min(K.undulateMaxAmp, len * K.undulateAmpFrac);
    const s1 = Math.sin(t * K.undulateSpeed + phase) * amp;
    const s2 = Math.sin(t * K.undulateSpeed * 1.3 + phase + 2.1) * amp;

    // Dos puntos de control desfasados → forma de alga (S) que ondea.
    const c1: Vec = { x: p0.x + dx * 0.33 + px * s1, y: p0.y + dy * 0.33 + py * s1 };
    const c2: Vec = { x: p0.x + dx * 0.66 - px * s2, y: p0.y + dy * 0.66 - py * s2 };

    // Opacidad: atenuada por la opacidad de ambas palabras y por la formación.
    const age = nowMs - bornMs;
    const appear = Math.min(1, age / 350);
    const baseA = Math.min(a.alpha, b.alpha) * appear * K.maxOpacity;
    if (baseA <= 0.01) return;

    // Color: mezcla de los colores de ambos nodos.
    const cr = (a.color[0] + b.color[0]) * 0.5;
    const cg = (a.color[1] + b.color[1]) * 0.5;
    const cb = (a.color[2] + b.color[2]) * 0.5;
    const col = (al: number) => `rgba(${cr | 0},${cg | 0},${cb | 0},${al})`;

    const w = K.lineWidthBase * strength;

    // Glow por capas (más barato que shadowBlur): ancho tenue → núcleo brillante.
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y);
    ctx.strokeStyle = col(baseA * 0.10);
    ctx.lineWidth = w * 5;
    ctx.stroke();
    ctx.strokeStyle = col(baseA * 0.22);
    ctx.lineWidth = w * 2.2;
    ctx.stroke();
    ctx.strokeStyle = `rgba(220,250,255,${baseA * 0.6})`;
    ctx.lineWidth = Math.max(0.75, w * 0.7);
    ctx.stroke();

    // Pulsos que viajan (paquetes de significado), bidireccionales.
    const nPulses = Math.max(1, Math.round(strength * K.pulsesPerStrength));
    for (let k = 0; k < nPulses; k++) {
      const dir = k % 2 === 0 ? 1 : -1;
      let u = (t * K.pulseSpeed + k / nPulses) % 1;
      if (dir < 0) u = 1 - u;
      const q = ConceptConnections.cubic(p0, c1, c2, p1, u);
      const pr = K.pulseRadius * (0.8 + 0.4 * strength / 2);
      const grad = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, pr * 3);
      grad.addColorStop(0, `rgba(230,252,255,${baseA})`);
      grad.addColorStop(0.4, col(baseA * 0.7));
      grad.addColorStop(1, col(0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(q.x, q.y, pr * 3, 0, Math.PI * 2);
      ctx.fill();
      this.pulses.push({ x: q.x, y: q.y, strength, fresh: false });
    }

    // Barrido de formación: un pulso grande y brillante recorre la relación una
    // vez al nacer, e ilumina el agua a su paso.
    if (age < K.formationMs) {
      const u = age / K.formationMs;
      const q = ConceptConnections.cubic(p0, c1, c2, p1, u);
      const fr = K.pulseRadius * 3.2;
      const glow = 1 - u;
      const grad = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, fr * 2.5);
      grad.addColorStop(0, `rgba(255,255,255,${0.9 * glow})`);
      grad.addColorStop(0.5, col(0.7 * glow));
      grad.addColorStop(1, col(0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(q.x, q.y, fr * 2.5, 0, Math.PI * 2);
      ctx.fill();
      this.pulses.push({ x: q.x, y: q.y, strength: strength + 2, fresh: true });
    }
  }

  // Pulsos del último frame (px CSS) para que la experiencia ilumine el fluido.
  getPulses(): ReadonlyArray<FlowPulse> {
    return this.pulses;
  }

  destroy(): void {
    this.canvas.remove();
    this.born.clear();
    this.pulses = [];
  }
}

function sharedTags(a: readonly string[], b: readonly string[]): number {
  let n = 0;
  for (const t of a) if (b.includes(t)) n++;
  return n;
}

// Tag compartido de mayor prioridad (define la frase de la relación), o null.
function primarySharedTag(a: readonly string[], b: readonly string[]): string | null {
  let best: string | null = null;
  let bestRank = Infinity;
  for (const t of a) {
    if (!b.includes(t)) continue;
    const rank = TAG_PRIORITY.indexOf(t);
    const r = rank < 0 ? 999 : rank;
    if (r < bestRank) { bestRank = r; best = t; }
  }
  return best;
}

// Fase pseudo-aleatoria estable a partir del key de la relación.
function hashPhase(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return (Math.abs(h) % 1000) / 1000 * Math.PI * 2;
}
