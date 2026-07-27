// ===========================================================================
// DyeRenderer.ts — render final del fluido + agua bioluminiscente.
//
// Quad a pantalla completa con display.frag: agua azul saturada, cáusticas
// brillantes, tinte de los toques, vórtice central iridiscente, logo integrado
// y ondas de luz de los toques. La experiencia lo monta en su escena (bloom).
// ===========================================================================

import {
  Color,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Texture,
} from 'three';

import passthrough from './shaders/passthrough.vert?raw';
import displayFrag from './shaders/display.frag?raw';
import { RIO_CONSTANTS } from './constants.ts';

const C = RIO_CONSTANTS;
const MAX_RIPPLES = C.maxRipples;

export interface Ripple {
  x: number; // UV
  y: number; // UV
  age: number; // 0..1
}

export class DyeRenderer {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly ripples: Vector3[] = [];

  constructor(logo: Texture, logoAspect: number, aspect: number) {
    for (let i = 0; i < MAX_RIPPLES; i++) this.ripples.push(new Vector3());

    const top = new Color(C.waterColorTop[0], C.waterColorTop[1], C.waterColorTop[2]);
    const bottom = new Color(C.waterColorBottom[0], C.waterColorBottom[1], C.waterColorBottom[2]);
    const caustic = new Color(C.causticColor[0], C.causticColor[1], C.causticColor[2]);

    this.material = new ShaderMaterial({
      vertexShader: passthrough,
      fragmentShader: displayFrag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uDye: { value: null },
        uVelocity: { value: null },
        uLogo: { value: logo },
        uTime: { value: 0 },
        uAspect: { value: aspect },
        uWaterTop: { value: top },
        uWaterBottom: { value: bottom },
        uCaustic: { value: caustic },
        uCausticIntensity: { value: C.causticIntensity },
        uSpeedMax: { value: C.speedHighlightMax },
        uVortex: { value: new Vector2(C.vortexCenterX, C.vortexCenterY) },
        uLogoAspect: { value: logoAspect },
        uLogoSize: { value: C.logoSize },
        uLogoOpacity: { value: C.logoOpacityAttract },
        uRippleCount: { value: 0 },
        uRipples: { value: this.ripples },
      },
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0;
  }

  setTextures(dye: Texture, velocity: Texture): void {
    this.material.uniforms.uDye!.value = dye;
    this.material.uniforms.uVelocity!.value = velocity;
  }

  setTime(seconds: number): void {
    this.material.uniforms.uTime!.value = seconds;
  }

  setAspect(aspect: number): void {
    this.material.uniforms.uAspect!.value = aspect;
  }

  setLogoOpacity(o: number): void {
    this.material.uniforms.uLogoOpacity!.value = o;
  }

  setRipples(list: ReadonlyArray<Ripple>): void {
    const n = Math.min(list.length, MAX_RIPPLES);
    for (let i = 0; i < n; i++) {
      this.ripples[i]!.set(list[i]!.x, list[i]!.y, list[i]!.age);
    }
    this.material.uniforms.uRippleCount!.value = n;
  }

  destroy(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
