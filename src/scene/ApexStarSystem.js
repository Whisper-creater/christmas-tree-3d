import * as THREE from 'three';
import { clamp, createRNG, easeOutCubic, easeOutQuint, lerp, smoothstep } from '../utils/easing.js';

/**
 * Celestial Golden Star at the Treetop + Ascending Golden Light Beam ("最后一束金色光芒升向树顶，凝聚成星星")
 */
export class ApexStarSystem {
  constructor() {
    this.group = new THREE.Group();
    this.starY = 5.02;

    this.starGroup = new THREE.Group();
    this.starGroup.position.set(0, this.starY, 0);
    this.group.add(this.starGroup);

    this.uniforms = {
      uTime: { value: 0 },
      uStarBurst: { value: 0 }, // Flash at condensation moment
      uStarReveal: { value: 0 },
      uAscentProgress: { value: 0 },
      uAscentActive: { value: 0 },
      uMorph: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
    };

    this._buildFaceted3DStar();
    this._buildCoronaFlare();
    this._buildOrbitingHaloParticles();
    this._buildAscendingGoldenBeam();
  }

  /**
   * Builds a custom 3D beveled 8-pointed Bethlehem Star geometry
   */
  _buildFaceted3DStar() {
    const positions = [];
    const normals = [];

    const addTri = (a, b, c) => {
      const ab = new THREE.Vector3().subVectors(b, a);
      const ac = new THREE.Vector3().subVectors(c, a);
      const n = new THREE.Vector3().crossVectors(ab, ac).normalize();
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
    };

    const points = 8;
    const outerMajor = 0.62;
    const outerMinor = 0.39;
    const innerValley = 0.165;
    const frontApex = new THREE.Vector3(0, 0, 0.17);
    const backApex = new THREE.Vector3(0, 0, -0.17);

    const ring = [];
    for (let i = 0; i < points * 2; i++) {
      const angle = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
      let r = innerValley;
      if (i % 2 === 0) {
        const spikeIndex = i / 2;
        // Slightly elongated bottom & top cardinal rays like a classic finial star
        if (spikeIndex === 0) r = outerMajor * 1.12;
        else if (spikeIndex === 4) r = outerMajor * 1.22;
        else if (spikeIndex % 2 === 0) r = outerMajor;
        else r = outerMinor;
      }
      ring.push(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0));
    }

    for (let i = 0; i < ring.length; i++) {
      const curr = ring[i];
      const next = ring[(i + 1) % ring.length];
      addTri(frontApex, curr, next);
      addTri(backApex, next, curr);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));

    this.starMaterial = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f7df9c'),
      emissive: new THREE.Color('#e6b655'),
      emissiveIntensity: 0.95,
      metalness: 0.92,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 2.4
    });

    this.starMesh = new THREE.Mesh(geo, this.starMaterial);
    this.starGroup.add(this.starMesh);

    // Secondary miniature rotated cross-star on Z-axis for 360-degree 3D silhouette
    this.crossStarMesh = new THREE.Mesh(geo, this.starMaterial);
    this.crossStarMesh.rotation.y = Math.PI / 2;
    this.crossStarMesh.scale.setScalar(0.72);
    this.starGroup.add(this.crossStarMesh);

    // Warm radiant point light cast from the apex star onto ornaments below
    this.starLight = new THREE.PointLight(0xffdfa0, 3.2, 18, 1.5);
    this.starGroup.add(this.starLight);
  }

  /**
   * Camera-facing celestial corona & anamorphic cinema flare
   */
  _buildCoronaFlare() {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv - 0.5;
          // Billboarded quad in view space centered at starGroup origin
          vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.xy += position.xy;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uStarReveal;
        uniform float uStarBurst;
        varying vec2 vUv;

        void main() {
          if (uStarReveal <= 0.002) discard;
          float d = length(vUv) * 2.0;
          if (d > 1.0) discard;

          // Creamy radial corona
          float core = exp(-d * d * 26.0);
          float halo = exp(-d * d * 4.8) * 0.42;

          // Subtle cinema anamorphic horizontal streak + delicate vertical ray
          float anamorphicH = exp(-abs(vUv.y) * 42.0) * exp(-abs(vUv.x) * 4.5) * 0.65;
          float rayV = exp(-abs(vUv.x) * 46.0) * exp(-abs(vUv.y) * 5.8) * 0.45;
          float diag1 = exp(-abs(vUv.x - vUv.y) * 52.0) * exp(-d * 5.5) * 0.25;
          float diag2 = exp(-abs(vUv.x + vUv.y) * 52.0) * exp(-d * 5.5) * 0.25;

          float pulse = 0.92 + 0.08 * sin(uTime * 2.3);
          float burstBoost = 1.0 + uStarBurst * 2.2;

          float intensity = (core * 0.95 + halo * 0.45 + anamorphicH * 0.65 + rayV * 0.5 + diag1 * 0.35 + diag2 * 0.35)
                            * pulse * uStarReveal * burstBoost;
          vec3 col = mix(vec3(0.94, 0.74, 0.36), vec3(1.0, 0.97, 0.88), clamp(core + uStarBurst, 0.0, 1.0));

          gl_FragColor = vec4(col, clamp(intensity * 0.52, 0.0, 0.88));
        }
      `
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), mat);
    quad.renderOrder = 5;
    this.starGroup.add(quad);
  }

  /**
   * Delicate ring of golden stardust orbiting the apex star
   */
  _buildOrbitingHaloParticles() {
    const count = 260;
    const rand = createRNG(551225);
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count * 2);

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = 0.72 + (rand() - 0.5) * 0.28;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = (rand() - 0.5) * 0.18;
      positions[i * 3 + 2] = Math.sin(a) * r;
      phases[i * 2] = rand() * Math.PI * 2;
      phases[i * 2 + 1] = 0.7 + rand() * 1.3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 2));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec2 aPhase;
        uniform float uTime;
        uniform float uStarReveal;
        uniform float uPixelRatio;
        varying float vAlpha;

        void main() {
          vec3 p = position;
          float a = uTime * 0.65;
          float c = cos(a), s = sin(a);
          p.xz = mat2(c, -s, s, c) * p.xz;
          p.y += sin(uTime * 2.0 + aPhase.x) * 0.04;

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vAlpha = uStarReveal * (0.45 + 0.55 * sin(uTime * 3.1 + aPhase.x));
          gl_PointSize = aPhase.y * uPixelRatio * (68.0 / max(1.5, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float g = exp(-d * d * 22.0);
          gl_FragColor = vec4(vec3(1.0, 0.91, 0.68), g * vAlpha);
        }
      `
    });

    this.haloRing = new THREE.Points(geo, mat);
    this.haloRing.rotation.z = 0.28;
    this.haloRing.rotation.x = 0.22;
    this.starGroup.add(this.haloRing);
  }

  /**
   * Act III Intro Effect: "最后一束金色光芒升向树顶，凝聚成星星"
   * A spiraling golden light comet + trailing particles rising from tree base to starY
   */
  _buildAscendingGoldenBeam() {
    const count = 420;
    const trail = new Float32Array(count * 3); // x = trailLag (0..1), y = radialJitter, z = size
    const dummyPos = new Float32Array(count * 3);
    const rand = createRNG(334455);

    for (let i = 0; i < count; i++) {
      trail[i * 3] = i / count; // 0 = head of beam, 1 = tail
      trail[i * 3 + 1] = (rand() - 0.5) * 0.18;
      trail[i * 3 + 2] = (1.0 - (i / count) * 0.72) * (1.4 + rand() * 1.8);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('aTrail', new THREE.BufferAttribute(trail, 3));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aTrail;
        uniform float uAscentProgress;
        uniform float uAscentActive;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying float vHead;

        void main() {
          float lag = aTrail.x * 0.28;
          float t = clamp(uAscentProgress - lag, 0.0, 1.0);

          // Graceful spiral tightening to 0 radius right as t -> 1.0 at the apex star
          float tighten = pow(max(0.0001, 1.0 - t), 1.35);
          float radius = 1.65 * tighten + aTrail.y * tighten;
          float angle = t * 14.0;

          vec3 pos;
          pos.x = cos(angle) * radius;
          pos.z = sin(angle) * radius;
          pos.y = mix(-4.8, 5.02, smoothstep(0.0, 1.0, t));

          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          vHead = max(0.0001, 1.0 - aTrail.x);
          float visibleWindow = step(0.001, t) * (1.0 - smoothstep(0.92, 1.0, uAscentProgress - lag * 0.25));
          vAlpha = uAscentActive * visibleWindow * pow(vHead, 1.25);

          gl_PointSize = aTrail.z * (1.0 + pow(vHead, 4.0) * 1.8) * uPixelRatio * (95.0 / max(1.5, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vHead;

        void main() {
          if (vAlpha <= 0.003) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float g = exp(-d * d * 18.0) + exp(-d * d * 4.5) * 0.4;
          vec3 col = mix(vec3(0.95, 0.74, 0.34), vec3(1.0, 0.98, 0.90), pow(max(0.0001, vHead), 2.0));
          gl_FragColor = vec4(col * 1.25, clamp(g * vAlpha, 0.0, 1.0));
        }
      `
    });

    this.ascentComet = new THREE.Points(geo, mat);
    this.group.add(this.ascentComet);
  }

  update(elapsed, { ascentProgress, starReveal, morph, audioPulse = 0 }) {
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uMorph.value = morph;

    const clampedAscent = clamp(ascentProgress, 0, 1);
    this.uniforms.uAscentProgress.value = easeOutCubic(clampedAscent);
    this.uniforms.uAscentActive.value =
      smoothstep(0.0, 0.08, ascentProgress) * (1.0 - smoothstep(0.95, 1.18, ascentProgress));

    const easedStar = easeOutQuint(clamp(starReveal, 0, 1));
    this.uniforms.uStarReveal.value = easedStar;

    // Subtle condensation flash right when starReveal crosses 0 -> 0.5
    const burst = Math.sin(clamp(starReveal, 0, 1) * Math.PI) * (1.0 - clamp(starReveal - 0.35, 0, 1));
    this.uniforms.uStarBurst.value = Math.max(0, burst);

    // Gentle levitation & slow royal spin
    const floatY = Math.sin(elapsed * 1.35) * 0.07;
    const nebulaLift = lerp(this.starY, 0.45, smoothstep(0.0, 1.0, morph));
    this.starGroup.position.y = nebulaLift + floatY;

    const starScale = Math.max(0.001, easedStar * (1.0 + morph * 0.32 + audioPulse * 0.08));
    this.starMesh.scale.setScalar(starScale);
    this.crossStarMesh.scale.setScalar(starScale * 0.72);

    this.starMesh.rotation.y = elapsed * 0.42;
    this.crossStarMesh.rotation.y = elapsed * 0.42 + Math.PI / 2;

    this.starMaterial.emissiveIntensity = (0.55 + 0.18 * Math.sin(elapsed * 2.2) + this.uniforms.uStarBurst.value * 1.2) * easedStar;
    this.starLight.intensity = 2.4 * easedStar * (1.0 - morph * 0.35);
  }
}
