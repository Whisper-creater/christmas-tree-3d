import * as THREE from 'three';
import { createRNG } from '../utils/easing.js';

/**
 * Creates a procedural luxury studio + cosmic golden reflection environment map
 * so crystal spheres, metallic gold ribbons, snowflakes, and frames sparkle naturally
 * with zero external HDR network fetches.
 */
export function createLuxuryEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x020409);

  // Overhead warm champagne skylight dome
  const skyGeo = new THREE.SphereGeometry(20, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = normalize(wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        float y = vWorldPos.y * 0.5 + 0.5;
        vec3 abyss = vec3(0.01, 0.015, 0.03);
        vec3 emeraldRim = vec3(0.02, 0.11, 0.08) * smoothstep(0.3, 0.65, y);
        vec3 goldCrown = vec3(0.55, 0.42, 0.20) * pow(max(0.0001, vWorldPos.y), 4.0);
        gl_FragColor = vec4(abyss + emeraldRim + goldCrown, 1.0);
      }
    `
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // Studio softbox panels for crisp champagne-gold & ivory specular glints on crystal spheres
  const panelGeo = new THREE.PlaneGeometry(6, 12);
  const warmGoldPanel = new THREE.MeshBasicMaterial({
    color: new THREE.Color(3.2, 2.55, 1.55),
    side: THREE.DoubleSide
  });
  const ivoryPanel = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 2.45, 2.15),
    side: THREE.DoubleSide
  });
  const emeraldPanel = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.25, 0.95, 0.68),
    side: THREE.DoubleSide
  });

  const p1 = new THREE.Mesh(panelGeo, warmGoldPanel);
  p1.position.set(10, 6, 10);
  p1.lookAt(0, 0, 0);
  envScene.add(p1);

  const p2 = new THREE.Mesh(panelGeo, ivoryPanel);
  p2.position.set(-11, 8, 7);
  p2.lookAt(0, 0, 0);
  envScene.add(p2);

  const p3 = new THREE.Mesh(panelGeo, warmGoldPanel);
  p3.position.set(3, -5, -12);
  p3.lookAt(0, 0, 0);
  envScene.add(p3);

  const p4 = new THREE.Mesh(panelGeo, emeraldPanel);
  p4.position.set(-8, -3, -9);
  p4.lookAt(0, 0, 0);
  envScene.add(p4);

  const renderTarget = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  skyGeo.dispose();
  skyMat.dispose();
  panelGeo.dispose();

  return renderTarget.texture;
}

/**
 * Deep obsidian cosmic backdrop + distant twinkling 3D starfield + soft floor reflection glow
 */
export class CosmicEnvironment {
  constructor(isMobile = false) {
    this.group = new THREE.Group();
    this.uniforms = {
      uTime: { value: 0 },
      uIntroStarlight: { value: 0 },
      uMorph: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
    };

    this._buildCosmicDome();
    this._buildDistantStarfield(isMobile ? 2000 : 3600);
    this._buildSubtleGroundHalo();
  }

  _buildCosmicDome() {
    const geo = new THREE.SphereGeometry(160, 48, 32);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntroStarlight;
        uniform float uMorph;
        varying vec3 vDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float noise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }

        float fbm(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = p * 2.04 + vec3(0.17, -0.11, 0.23);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vDir);
          float horizon = 1.0 - abs(d.y);

          // Deep obsidian cosmos base
          vec3 baseColor = mix(vec3(0.006, 0.009, 0.020), vec3(0.014, 0.022, 0.038), pow(max(0.0001, horizon), 2.2));

          // Subtle drifting emerald & champagne nebula clouds (intensifies gently in Nebula mode)
          vec3 q = d * 2.6 + vec3(uTime * 0.008, -uTime * 0.005, uTime * 0.006);
          float n1 = fbm(q);
          float n2 = fbm(q * 1.9 + vec3(n1 * 1.4));

          float nebulaMask = smoothstep(0.46, 0.88, n2) * (0.45 + 0.55 * horizon);
          vec3 emeraldMist = vec3(0.009, 0.038, 0.028) * nebulaMask;
          vec3 champagneVeil = vec3(0.042, 0.030, 0.014) * smoothstep(0.56, 0.92, n1 * n2 * 1.6);

          float nebulaBoost = mix(0.45, 1.35, uMorph) * uIntroStarlight;
          vec3 col = baseColor + (emeraldMist + champagneVeil) * nebulaBoost;

          // Anti-banding dither
          float dither = (hash(d * 437.0 + fract(uTime)) - 0.5) / 255.0;
          gl_FragColor = vec4(max(vec3(0.0), col + dither), 1.0);
        }
      `
    });
    const dome = new THREE.Mesh(geo, mat);
    dome.renderOrder = -10;
    this.group.add(dome);
  }

  _buildDistantStarfield(count) {
    const rand = createRNG(90125);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    const palette = [
      new THREE.Color('#fff6e5'), // warm ivory
      new THREE.Color('#f4d898'), // champagne gold
      new THREE.Color('#dce9ff'), // faint celestial silver-blue
      new THREE.Color('#a8e0cb')  // faint emerald starlight
    ];

    for (let i = 0; i < count; i++) {
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 55 + rand() * 92;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = palette[Math.floor(Math.pow(rand(), 1.5) * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      scales[i] = 0.5 + Math.pow(rand(), 3.0) * 2.4;
      phases[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aScale;
        attribute float aPhase;
        uniform float uTime;
        uniform float uIntroStarlight;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float twinkle = 0.58 + 0.42 * sin(uTime * (1.1 + aScale * 0.65) + aPhase);
          float staggeredReveal = smoothstep(aPhase / 6.28318 * 0.55, aPhase / 6.28318 * 0.55 + 0.45, uIntroStarlight);

          vColor = aColor;
          vAlpha = twinkle * staggeredReveal * 0.9;

          gl_PointSize = aScale * uPixelRatio * (135.0 / max(20.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;

          float core = exp(-d * d * 28.0);
          float halo = exp(-d * d * 7.0) * 0.35;
          float strength = core + halo;

          gl_FragColor = vec4(vColor * (1.0 + core * 0.5), strength * vAlpha);
        }
      `
    });

    this.starfield = new THREE.Points(geo, mat);
    this.group.add(this.starfield);
  }

  _buildSubtleGroundHalo() {
    // Soft reflective winter floor mist beneath the Christmas tree (fades out in Nebula mode)
    const geo = new THREE.PlaneGeometry(26, 26);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv - 0.5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntroStarlight;
        uniform float uMorph;
        varying vec2 vUv;

        void main() {
          float r = length(vUv) * 2.0;
          if (r > 1.0) discard;

          float ring = exp(-pow((r - 0.34) * 5.2, 2.0)) * 0.12;
          float glow = exp(-r * r * 5.5) * 0.22;
          float pulse = 0.9 + 0.1 * sin(uTime * 1.4);

          vec3 col = mix(vec3(0.06, 0.26, 0.18), vec3(0.85, 0.68, 0.36), exp(-r * 3.2));
          float alpha = (glow + ring) * pulse * uIntroStarlight * (1.0 - uMorph * 0.85);
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    const floor = new THREE.Mesh(geo, mat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.95;
    this.group.add(floor);
  }

  update(elapsed, introStarlight, morph) {
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uIntroStarlight.value = introStarlight;
    this.uniforms.uMorph.value = morph;
    if (this.starfield) {
      this.starfield.rotation.y = elapsed * 0.009;
    }
  }
}
