// ===========================================================================
// KnowledgeCards.ts — palabras de conocimiento CREADAS POR EL USUARIO al tocar.
//
// SIN recuadros: cada palabra (tipografía Space Grotesk) nace bajo el dedo que
// toca el agua, dentro de un halo de luz difuso y orgánico. Emerge (fade-in), se
// ilumina un instante mostrando su descripción (Jakarta Sans) y luego CAE en
// cascada siguiendo la corriente del río (hacia abajo), balanceándose. Al caer
// fuera de pantalla se desvanece. Al tocar una palabra existente se re-ilumina.
// Cada palabra alimenta el mapa de relaciones (ConceptConnections). Todo en px
// CSS.
// ===========================================================================

import { RIO_CONSTANTS, KNOWLEDGE_CARDS } from './constants.ts';
import { ConceptConnections, nodeColor, type ConceptNode, type FlowPulse } from './ConceptConnections.ts';

const C = RIO_CONSTANTS;
// Fuentes del proyecto: Space Grotesk (principal) + Plus Jakarta Sans (secundaria).
const FONT_TITLE = `'Space Grotesk', system-ui, sans-serif`;
const FONT_BODY = `'Plus Jakarta Sans', system-ui, sans-serif`;

export interface CardPointer {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface Word {
  el: HTMLDivElement;
  halo: HTMLDivElement;
  titleEl: HTMLDivElement;
  descEl: HTMLDivElement;
  uid: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  idx: number;
  depth: number;
  scale: number;
  baseOpacity: number;
  opacity: number;
  swayPhase: number;
  bornMs: number;
  illuminated: boolean;
  illumUntil: number;
  expanded: boolean; // estado DOM (halo grande + descripción visible)
  baseDesc: string; // descripción propia (cuando no tiene relación)
  curText: string; // texto objetivo actual (para no reescribir el DOM cada frame)
  animTarget: string; // texto que se está "escribiendo" (animación de enlace)
  animStart: number; // ms de inicio de la animación de escritura
  animActive: boolean;
  tags: readonly string[];
  color: readonly [number, number, number];
}

export class KnowledgeCards {
  private readonly container: HTMLDivElement;
  private readonly words: Word[] = [];
  private width: number;
  private height: number;
  private nextIdx = Math.floor(Math.random() * KNOWLEDGE_CARDS.length);
  private uidSeq = 1;
  private readonly connections: ConceptConnections;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;

    this.container = document.createElement('div');
    this.container.style.cssText = `
      position: fixed; inset: 0; z-index: 15; pointer-events: none; overflow: hidden;
    `;
    document.body.appendChild(this.container);
    // Corrientes de relación (canvas 2D por debajo del texto).
    this.connections = new ConceptConnections(width, height);
    // Nace vacío: no hay palabras hasta que el usuario toque el agua.
  }

  // Pulsos de las corrientes de relación del último frame (px CSS) para que la
  // experiencia pueda iluminar el AGUA a su paso.
  getConnectionPulses(): ReadonlyArray<FlowPulse> {
    return this.connections.getPulses();
  }

  // Crea una palabra bajo el punto tocado (coordenadas en px CSS). Es el corazón
  // de la interacción: el usuario "hace brotar" saberes al tocar.
  spawnAt(cssX: number, cssY: number, nowMs: number): void {
    // No amontonar por encima del tope: recicla (desvanece rápido) la más vieja.
    if (this.words.length >= C.maxOnScreen) {
      const oldest = this.words.shift();
      if (oldest) this.fadeAndRemove(oldest);
    }

    const w = this.createWord();
    w.idx = this.nextIdx;
    this.nextIdx = (this.nextIdx + 1) % KNOWLEDGE_CARDS.length;
    this.applyContent(w);

    // Posición: bajo el dedo, con un pequeño margen para no recortar el bloque.
    const mx = this.width * 0.16;
    const my = this.height * 0.1;
    w.x = Math.min(this.width - mx, Math.max(mx, cssX));
    w.y = Math.min(this.height - my, Math.max(my, cssY));
    w.bornMs = nowMs;
    // Empieza a caer con la corriente (cascada).
    w.vy = C.wordFallSpeed;
    w.opacity = 0;
    w.el.style.opacity = '0';

    this.words.push(w);
    // Se ilumina al nacer: muestra su descripción un momento (recompensa).
    this.illuminate(w, nowMs);
  }

  private createWord(): Word {
    const el = document.createElement('div');
    el.style.cssText = `
      position: absolute; left: 0; top: 0; text-align: center;
      display: flex; flex-direction: column; align-items: center;
      padding: 16px 28px; pointer-events: auto;
      will-change: transform, opacity;
    `;

    // Halo de luz orgánico que CONTIENE la palabra (no rígido): un blob difuso
    // de luz cian-blanca, bien presente pero de bordes suaves e irregulares.
    const halo = document.createElement('div');
    const hw = Math.round(C.wordFontSize * 6.0);
    const hh = Math.round(C.wordFontSize * 4.2);
    halo.style.cssText = `
      position: absolute; left: 50%; top: 46%; width: ${hw}px; height: ${hh}px;
      transform: translate(-50%, -50%); pointer-events: none; z-index: 0;
      background: radial-gradient(ellipse 58% 54% at 50% 48%,
        rgba(120,185,255,0.80) 0%, rgba(70,140,245,0.46) 32%,
        rgba(45,100,220,0.18) 54%, rgba(40,90,200,0.0) 75%);
      border-radius: 52% 46% 55% 48% / 47% 56% 44% 53%;
      filter: blur(11px);
      transition: opacity 0.6s ease, transform 0.6s cubic-bezier(0.34,1.56,0.64,1);
    `;

    const titleEl = document.createElement('div');
    titleEl.style.cssText = `
      position: relative; z-index: 1; pointer-events: none;
      font-family: ${FONT_TITLE}; font-weight: 300; font-size: ${C.wordFontSize}px;
      letter-spacing: 0.01em; line-height: 1.1; color: ${C.wordColor};
      text-shadow: 0 0 16px rgba(160,225,255,0.55), 0 0 40px rgba(120,200,255,0.35),
                   0 2px 8px rgba(6,20,40,0.7);
    `;
    const descEl = document.createElement('div');
    descEl.style.cssText = `
      position: relative; z-index: 1; pointer-events: none; margin-top: 4px;
      font-family: ${FONT_BODY}; font-weight: 300;
      font-size: 13px; color: #bfe2f0; letter-spacing: 0.02em;
      max-width: 260px; line-height: 1.25;
      max-height: 0; opacity: 0; overflow: hidden; transform: translateY(-4px);
      text-shadow: 0 1px 8px rgba(10,30,60,0.7);
      transition: max-height 0.6s ease, opacity 0.6s ease, transform 0.6s ease;
    `;

    el.appendChild(halo);
    el.appendChild(titleEl);
    el.appendChild(descEl);

    const depth = 0.55 + Math.random() * 0.45;
    const w: Word = {
      el, halo, titleEl, descEl,
      uid: this.uidSeq++,
      x: 0, y: 0, vx: 0, vy: 0, idx: 0,
      depth, scale: 0.8 + depth * 0.2, baseOpacity: 0.55 + depth * 0.45, opacity: 0,
      swayPhase: Math.random() * Math.PI * 2,
      bornMs: 0,
      illuminated: false, illumUntil: 0,
      expanded: false, baseDesc: '', curText: '',
      animTarget: '', animStart: 0, animActive: false,
      tags: [], color: [120, 220, 255],
    };

    // Tocar una palabra existente la re-ilumina y renueva su vida.
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      w.bornMs = performance.now(); // renueva su tiempo de vida
      this.illuminate(w, performance.now());
    });

    this.container.appendChild(el);
    return w;
  }

  private applyContent(w: Word): void {
    const content = KNOWLEDGE_CARDS[w.idx]!;
    w.titleEl.textContent = content.title; // una sola palabra
    w.baseDesc = content.desc;
    w.descEl.textContent = content.desc;
    w.curText = content.desc;
    w.tags = content.tags;
    w.color = nodeColor(content.tags);
  }

  // Toque: enciende la palabra un rato (muestra su descripción / relación).
  private illuminate(w: Word, nowMs: number): void {
    w.illuminated = true;
    w.illumUntil = nowMs + C.wordExpandDuration;
    this.setExpanded(w, true);
  }

  // Estado DOM de "expandida": halo grande + texto visible. Se usa tanto para el
  // toque como para cuando la palabra tiene una relación activa.
  private setExpanded(w: Word, on: boolean): void {
    if (w.expanded === on) return;
    w.expanded = on;
    if (on) {
      w.halo.style.opacity = '1.6';
      w.halo.style.transform = 'translate(-50%, -50%) scale(1.35)';
      w.descEl.style.maxHeight = '80px';
      w.descEl.style.opacity = '1';
      w.descEl.style.transform = 'translateY(0)';
    } else {
      w.halo.style.opacity = '1';
      w.halo.style.transform = 'translate(-50%, -50%) scale(1)';
      w.descEl.style.maxHeight = '0';
      w.descEl.style.opacity = '0';
      w.descEl.style.transform = 'translateY(-4px)';
    }
  }

  // Desvanece y elimina el elemento (sin dejarlo en el array). Lento y suave.
  private fadeAndRemove(w: Word): void {
    w.el.style.transition = 'opacity 1.2s ease';
    w.el.style.opacity = '0';
    window.setTimeout(() => w.el.remove(), 1250);
  }

  update(dt: number, pointers: ReadonlyArray<CardPointer>, nowMs: number): void {
    const frameScale = Math.min(dt, 0.05) * 60;
    const influence2 = C.wordPointerInfluence * C.wordPointerInfluence;
    const margin = C.wordRecycleMargin;

    const nodes: ConceptNode[] = [];

    for (let i = this.words.length - 1; i >= 0; i--) {
      const w = this.words[i]!;
      const age = nowMs - w.bornMs;

      // Fin de vida: cae fuera de pantalla (abajo) o agota su vida máxima.
      if (age >= C.wordLifeMs || w.y > this.height + margin) {
        this.fadeAndRemove(w);
        this.words.splice(i, 1);
        continue;
      }

      // Empuje de pointers + turbulencia del agua.
      for (const p of pointers) {
        const dx = w.x - p.x;
        const dy = w.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < influence2) {
          const falloff = 1 - Math.sqrt(d2) / C.wordPointerInfluence;
          w.vx += p.vx * C.wordPushStrength * falloff;
          w.vy += p.vy * C.wordPushStrength * falloff;
        }
      }

      w.vx *= C.wordFriction;

      // CASCADA: cae siguiendo la corriente (hacia abajo), acelerando hasta una
      // velocidad terminal. Si muestra texto (relación o toque), cae MUCHO más
      // lento para poder leerla. El empuje del agua (w.vy) se suma.
      const fall = w.expanded ? C.wordFallSlow : C.wordMaxFall;
      w.vy += (fall - w.vy) * Math.min(1, C.wordFallAccel * frameScale);
      // La CORRIENTE serpentea y arrastra la palabra lateralmente (coherente con
      // el flujo del fondo): deriva en X que varía con la profundidad y el tiempo.
      const currentX =
        Math.sin(w.y * C.wordCurrentFreqY + nowMs * C.wordCurrentFreqT + w.swayPhase) *
        C.wordCurrentAmp * (w.illuminated ? 0.3 : 1);
      w.x += (w.vx + currentX) * frameScale;
      w.y += w.vy * frameScale;

      // MÁRGENES: la palabra no cruza los bordes laterales (el texto no se pierde).
      // Rebota suave al llegar al margen.
      const mx = this.width * C.wordMarginFrac;
      if (w.x < mx) { w.x = mx; if (w.vx < 0) w.vx *= -0.4; }
      else if (w.x > this.width - mx) { w.x = this.width - mx; if (w.vx > 0) w.vx *= -0.4; }

      // Balanceo lateral suave (la corriente mece la caída).
      const sway = Math.sin(w.y * 0.008 + w.swayPhase);
      const swayX = sway * C.wordSwayAmp;
      const renderRot = sway * C.wordSwayRot;

      // Opacidad: fade-in al nacer + fade-out al acercarse al borde inferior.
      const fadeIn = smoothstep(0, C.wordFadeInMs, age);
      const exit = 1 - smoothstep(this.height * 0.9, this.height + margin, w.y);
      w.opacity = w.baseOpacity * fadeIn * exit;
      w.el.style.opacity = String(w.opacity);

      w.el.style.transform =
        `translate(-50%, -50%) translate(${(w.x + swayX).toFixed(1)}px, ${w.y.toFixed(1)}px)` +
        ` rotate(${renderRot.toFixed(2)}deg) scale(${w.scale.toFixed(3)})`;

      // Nodo para el mapa de relaciones (centro visual = x + balanceo).
      nodes.push({
        uid: w.uid, title: w.titleEl.textContent ?? '', x: w.x + swayX, y: w.y,
        alpha: w.opacity, tags: w.tags, color: w.color,
      });
    }

    // Dibuja/anima las corrientes de relación entre palabras afines.
    this.connections.update(nodes, nowMs);

    // Sincroniza el TEXTO de cada palabra con su relación: si se unió a otra, su
    // descripción pasa a expresar ESE vínculo con el término al que se unió (y se
    // mantiene encendida mientras dure la relación). Así los textos cambian según
    // qué conexiones existan.
    for (const w of this.words) {
      const rel = this.connections.getRelation(w.uid);
      const tapActive = w.illuminated && nowMs < w.illumUntil;
      if (!tapActive) w.illuminated = false;

      const wantText = rel ? `↔ ${rel.partnerTitle} · ${rel.phrase}` : w.baseDesc;
      // Al cambiar (p.ej. al formarse un enlace), el texto no aparece de golpe:
      // arranca una animación de "escritura/decodificación".
      if (wantText !== w.curText) {
        w.curText = wantText;
        w.animTarget = wantText;
        w.animStart = nowMs;
        w.animActive = true;
      }
      if (w.animActive) {
        const p = (nowMs - w.animStart) / C.wordTextAnimMs;
        if (p >= 1) {
          w.descEl.textContent = w.animTarget;
          w.animActive = false;
        } else {
          w.descEl.textContent = typeText(w.animTarget, p, nowMs);
        }
      }
      this.setExpanded(w, tapActive || rel !== undefined);
    }
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.connections.resize(width, height);
  }

  destroy(): void {
    this.connections.destroy();
    this.container.remove();
    this.words.length = 0;
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Tipeo limpio: el texto se ESCRIBE de izquierda a derecha (sin glifos), con un
// cursor parpadeante al final mientras se escribe. Nada de "glitch".
function typeText(target: string, p: number, nowMs: number): string {
  const revealed = Math.min(target.length, Math.floor(p * target.length) + 1);
  const shown = target.slice(0, revealed);
  const cursor = Math.floor(nowMs / 250) % 2 === 0 ? '▌' : ' ';
  return shown + cursor;
}
