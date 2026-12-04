import * as THREE from 'three';
import { createRNG } from '../utils/easing.js';

/**
 * Atmospheric Stardust, Optical Bokeh Dynamic Snowfall & 3D Hand Fairy-Light Cursor
 * ("星尘和动态降雪" + 实时手势空间光点反馈)
 */
export class SnowAndDustSystem {
  constructor(isMobile = false) {
    this.group = new THREE.Group();
    this.uniforms = {
      uTime: { value: 0 },
      uIntroAtmosphere: { value: 0 },
      uMorph: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
    };

    this._buildDynamicSnowfall(isMobile ? 2400 : 4400);
    this._buildFloatingStardust(isMobile ? 1600 : 3000);
    this._buildHandLightCursor();
  }

  /**
   * Multi-depth 3D snowfall with foreground shallow Depth-of-Field Bokeh circles
   */
  _buildDynamicSnowfall(count) {
    const rand = createRNG(881225);
    const positions = new Float32Array(count * 3);
    const params = new Float32Array(count * 4); // x = fallSpeed, y = size, z = swayPhase, w = driftAmp

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 32.0;
      positions[i * 3 + 1] = (rand() - 0.5) * 24.0;
      positions[i * 3 + 2] = (rand() - 0.5) * 32.0;

      params[i * 4] = 0.45 + rand() * 0.95;
      params[i * 4 + 1] = 0.8 + Math.pow(rand(), 2.2) * 2.8;
      params[i * 4 + 2] = rand() * Math.PI * 2;
      params[i * 4 + 3] = 0.25 + rand() * 0.65;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aParams', new THREE.BufferAttribute(params, 4));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aParams;
        uniform float uTime;
        uniform float uIntroAtmosphere;
        uniform float uMorph;
        uniform float uPixelRatio;

        varying float vAlpha;
        varying float vNearBokeh;

        void main() {
          float speed = aParams.x * mix(1.0, 0.35, uMorph);
          float size = aParams.y;
          float phase = aParams.z;
          float amp = aParams.w;

          vec3 p = position;
          // Continuous seamless vertical wrap in [-12, +12]
          float fallOffset = uTime * speed;
          p.y = mod(p.y - fallOffset + 12.0, 24.0) - 12.0;

          // Gentle organic winter breeze curl
          p.x += sin(uTime * 0.55 + phase + p.y * 0.25) * amp;
          p.z += cos(uTime * 0.48 + phase * 1.3 + p.y * 0.22) * amp;

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float dist = max(1.0, -mv.z);

          // Foreground flakes close to camera lens become soft cinema bokeh circles
          vNearBokeh = 1.0 - smoothstep(2.2, 7.5, dist);

          // Fade smoothly at top/bottom boundaries of the snow volume
          float heightFade = smoothstep(-12.0, -9.0, p.y) * (1.0 - smoothstep(9.0, 12.0, p.y));
          vAlpha = uIntroAtmosphere * heightFade * mix(0.36, 0.14, vNearBokeh) * (1.0 - uMorph * 0.35);

          float finalSize = size * (1.0 + vNearBokeh * 1.8) * uPixelRatio * (56.0 / dist);
          gl_PointSize = clamp(finalSize, 1.0, 38.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vNearBokeh;

        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;

          float crispFlake = exp(-d * d * 16.0);
          // Out-of-focus optical bokeh ring/disc for near-camera flakes
          float bokehDisc = (1.0 - smoothstep(0.38, 0.5, d)) * (0.65 + 0.35 * smoothstep(0.15, 0.42, d));
          float shape = mix(crispFlake, bokehDisc, vNearBokeh);

          vec3 snowColor = vec3(0.97, 0.96, 0.93);
          gl_FragColor = vec4(snowColor, shape * vAlpha);
        }
      `
    });

    this.snowPoints = new THREE.Points(geo, mat);
    this.group.add(this.snowPoints);
  }

  /**
   * Rising champagne-gold & emerald stardust motes around the installation
   */
  _buildFloatingStardust(count) {
    const rand = createRNG(992026);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const params = new Float32Array(count * 3); // x = riseSpeed, y = size, z = phase

    const gold = new THREE.Color('#f4d896');
    const warmWhite = new THREE.Color('#fff4dc');
    const emerald = new THREE.Color('#34a076');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = 1.2 + Math.pow(rand(), 0.75) * 14.5;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = (rand() - 0.5) * 16.0;
      positions[i * 3 + 2] = Math.sin(a) * r;

      const pick = rand();
      if (pick < 0.62) tmp.copy(gold);
      else if (pick < 0.88) tmp.copy(warmWhite);
      else tmp.copy(emerald);

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;

      params[i * 3] = 0.14 + rand() * 0.36;
      params[i * 3 + 1] = 0.7 + rand() * 1.9;
      params[i * 3 + 2] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aParams', new THREE.BufferAttribute(params, 3));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute vec3 aParams;
        uniform float uTime;
        uniform float uIntroAtmosphere;
        uniform float uPixelRatio;

        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * aParams.x + 8.0, 16.0) - 8.0;

          float swirl = uTime * 0.06 + aParams.z * 0.2;
          float c = cos(swirl), s = sin(swirl);
          p.xz = mat2(c, -s, s, c) * p.xz;

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float twinkle = 0.35 + 0.65 * sin(uTime * 2.1 + aParams.z);
          float vFade = smoothstep(-8.0, -5.5, p.y) * (1.0 - smoothstep(5.5, 8.0, p.y));

          vColor = aColor;
          vAlpha = uIntroAtmosphere * twinkle * vFade * 0.38;

          gl_PointSize = clamp(aParams.y * uPixelRatio * (44.0 / max(1.5, -mv.z)), 1.0, 16.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float g = exp(-d * d * 20.0) + exp(-d * d * 5.0) * 0.3;
          gl_FragColor = vec4(vColor, g * vAlpha);
        }
      `
    });

    this.stardustPoints = new THREE.Points(geo, mat);
    this.group.add(this.stardustPoints);
  }

  /**
   * Ethereal golden wisp representing the user's tracked hand in 3D space
   */
  _buildHandLightCursor() {
    this.handOrbGroup = new THREE.Group();
    this.handOrbGroup.visible = false;

    const spriteMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uOpacity: { value: 0 },
        uPinch: { value: 0 }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv - 0.5;
          vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mv.xy += position.xy;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform float uPinch;
        varying vec2 vUv;
        void main() {
          float d = length(vUv) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 28.0);
          float ringRadius = mix(0.42, 0.20, uPinch);
          float ring = exp(-pow((d - ringRadius) * 16.0, 2.0)) * 0.55;
          vec3 col = mix(vec3(0.95, 0.80, 0.46), vec3(1.0, 0.98, 0.88), uPinch);
          gl_FragColor = vec4(col, (core + ring) * uOpacity);
        }
      `
    });

    this.handOrbQuad = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), spriteMat);
    this.handOrbQuad.renderOrder = 25;
    this.handOrbGroup.add(this.handOrbQuad);
    this.group.add(this.handOrbGroup);
  }

  update(elapsed, introAtmosphere, morph, handWorld, handActive = 0, isPinching = false) {
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uIntroAtmosphere.value = introAtmosphere;
    this.uniforms.uMorph.value = morph;

    if (handActive > 0.02 && handWorld) {
      this.handOrbGroup.visible = true;
      this.handOrbGroup.position.copy(handWorld);
      this.handOrbQuad.material.uniforms.uOpacity.value = handActive * 0.85;
      this.handOrbQuad.material.uniforms.uPinch.value = isPinching ? 1.0 : 0.0;
    } else {
      this.handOrbGroup.visible = false;
    }
  }
}
