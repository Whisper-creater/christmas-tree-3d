import * as THREE from 'three';
import { createRNG, lerp } from '../utils/easing.js';

/**
 * Core Sculptural 3D Christmas Tree System:
 * 1. 48,000+ GPU Bough & Breathing Fairy-Light Particles (10 cascading sculptural pine tiers)
 * 2. 12,000+ GPU Golden Silk Ribbon Stardust Particles
 * 3. Swept 3D Champagne-Gold Parametric Silk Ribbon Mesh
 * 4. Soft Volumetric God-Ray Cones radiating from the Apex Star
 *
 * Smoothly interpolates between:
 * - Cosmic Intro Inflow (uIntroProgress: 0 -> 1)
 * - Sculptural Christmas Tree (uMorph: 0) <-> Vast Swirling Cosmic Nebula (uMorph: 1)
 */
export class ChristmasTreeSystem {
  constructor(isMobile = false) {
    this.group = new THREE.Group();
    this.treeHeight = 9.4;
    this.treeBottomY = -4.65;
    this.treeTopY = this.treeBottomY + this.treeHeight; // +4.75

    // Shared shader uniforms across tree subsystems
    this.uniforms = {
      uTime: { value: 0 },
      uIntroTree: { value: 0 },
      uRibbonReveal: { value: 0 },
      uVolumetricIntensity: { value: 0 },
      uMorph: { value: 0 },
      uAudioPulse: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uHandWorld: { value: new THREE.Vector3(0, 999, 0) },
      uHandActive: { value: 0 }
    };

    // Exported anchor points on boughs for ornaments (Crystal spheres, snowflakes, gifts)
    this.ornamentAnchors = [];

    const boughCount = isMobile ? 28000 : 48000;
    const ribbonParticleCount = isMobile ? 7500 : 12500;

    this._buildLayeredBoughParticles(boughCount);
    this._buildGoldenSilkRibbonMesh();
    this._buildRibbonParticles(ribbonParticleCount);
    this._buildVolumetricLightCones();
  }

  /**
   * Computes a sculptural 10-tier pine bough position and generates ornament anchors
   */
  _buildLayeredBoughParticles(count) {
    const rand = createRNG(12252026);

    const treePositions = new Float32Array(count * 3);
    const nebulaPositions = new Float32Array(count * 3);
    const introDirs = new Float32Array(count * 4); // xyz = start offset, w = arrival delay (0..1)
    const colors = new Float32Array(count * 3);
    const params = new Float32Array(count * 4); // x = size, y = phase, z = freq, w = sparkleType

    // Luxury restrained color palette (rich Cartier emerald + champagne gold + warm ivory)
    const colDeepPine = new THREE.Color('#0a4a33');
    const colEmerald = new THREE.Color('#167552');
    const colLushJade = new THREE.Color('#289c70');
    const colChampagne = new THREE.Color('#eccb82');
    const colBrightGold = new THREE.Color('#ffe8af');
    const colWarmIvory = new THREE.Color('#fff7e6');
    const colAmberCandle = new THREE.Color('#f5be6b');
    const tempCol = new THREE.Color();

    const numTiers = 10;

    // Pre-generate tier metadata
    const tiers = [];
    for (let t = 0; t < numTiers; t++) {
      const tierFrac = t / (numTiers - 1); // 0 = bottom, 1 = crown
      const yMin = lerp(this.treeBottomY, this.treeTopY - 0.65, Math.pow(tierFrac, 0.94));
      const yMax = lerp(this.treeBottomY + 1.35, this.treeTopY + 0.05, Math.pow(tierFrac, 0.92));
      const maxRadius = lerp(3.92, 0.34, Math.pow(tierFrac, 0.88));
      const branches = Math.max(6, Math.round(lerp(13, 6, tierFrac)));
      const azimuthOffset = t * 2.3999632; // Golden angle stagger
      tiers.push({ tierFrac, yMin, yMax, maxRadius, branches, azimuthOffset });

      // Save branch-tip anchor points for physical ornaments
      for (let b = 0; b < branches; b++) {
        const branchAngle = azimuthOffset + (b / branches) * Math.PI * 2 + (rand() - 0.5) * 0.16;
        const tipFrac = 0.72 + rand() * 0.24;
        const r = maxRadius * tipFrac;
        const droop = -0.26 * Math.pow(tipFrac, 1.45) * (1.0 - tierFrac * 0.45);
        const y = lerp(yMax, yMin, tipFrac * 0.78) + droop;
        this.ornamentAnchors.push({
          tier: t,
          tierFrac,
          angle: branchAngle,
          radius: r,
          position: new THREE.Vector3(Math.cos(branchAngle) * r, y, Math.sin(branchAngle) * r)
        });
      }
    }

    for (let i = 0; i < count; i++) {
      // Weight lower tiers with more particles because their circumference/volume is larger
      const uTier = 1.0 - Math.pow(rand(), 0.62);
      const tIdx = Math.min(numTiers - 1, Math.floor(uTier * numTiers));
      const tier = tiers[tIdx];

      // Choose a branch on this tier or inner trunk/foliage core
      const branchIdx = Math.floor(rand() * tier.branches);
      const baseBranchAngle = tier.azimuthOffset + (branchIdx / tier.branches) * Math.PI * 2;

      // Radial distance along branch (0 = inner trunk core, 1 = outer frosted tip)
      const alongBranch = Math.pow(rand(), 0.68);
      // Scalloped bough fan spread around the branch spine
      const angularSpread = (rand() - 0.5) * ((Math.PI * 1.65) / tier.branches) * (0.35 + 0.85 * alongBranch);
      const angle = baseBranchAngle + angularSpread;

      // Sub-twig fluffiness
      const fluffR = (rand() - 0.5) * 0.26 * (1.0 - tier.tierFrac * 0.5);
      const r = Math.max(0.03, tier.maxRadius * alongBranch + fluffR);

      // Organic pine bough profile: slopes downward from trunk, droops slightly, curls gently up at very tip
      const slopeY = lerp(tier.yMax, tier.yMin, alongBranch * 0.84);
      const droopY = -0.28 * Math.pow(alongBranch, 1.5) + 0.09 * Math.pow(alongBranch, 4.0);
      const fluffY = (rand() - 0.5) * 0.28 * (1.0 - alongBranch * 0.35);
      const tx = Math.cos(angle) * r;
      const ty = slopeY + droopY + fluffY;
      const tz = Math.sin(angle) * r;

      treePositions[i * 3] = tx;
      treePositions[i * 3 + 1] = ty;
      treePositions[i * 3 + 2] = tz;

      // =========================================================
      // Nebula Target Position (3-Arm Spiral Galaxy + Celestial Halo)
      // =========================================================
      const armCount = 3;
      const armIndex = i % armCount;
      const galaxyU = Math.pow(rand(), 0.72);
      const nebRadius = 1.2 + galaxyU * 15.8;
      const spiralTwist = nebRadius * 0.52 + (armIndex / armCount) * Math.PI * 2;
      const armScatter = (rand() - 0.5) * (0.85 + galaxyU * 2.1);
      const nebAngle = spiralTwist + armScatter * 0.45;

      // Tilted cosmic disc + dreamy vertical nebula clouds
      const discThickness = (1.65 - galaxyU * 0.85) + Math.pow(rand(), 3.0) * 3.2;
      let nx = Math.cos(nebAngle) * nebRadius + (rand() - 0.5) * 0.8;
      let ny = (rand() - 0.5) * discThickness * 2.1 + Math.sin(nebAngle * 2.0) * 0.65;
      let nz = Math.sin(nebAngle) * nebRadius + (rand() - 0.5) * 0.8;

      // Gentle 22-degree galactic plane inclination for cinematic composition
      const tilt = 0.38;
      const rny = ny * Math.cos(tilt) - nz * Math.sin(tilt);
      const rnz = ny * Math.sin(tilt) + nz * Math.cos(tilt);

      nebulaPositions[i * 3] = nx;
      nebulaPositions[i * 3 + 1] = rny + 0.4;
      nebulaPositions[i * 3 + 2] = rnz;

      // =========================================================
      // Opening Cosmic Inflow Trajectory Seed
      // =========================================================
      const inTheta = rand() * Math.PI * 2;
      const inPhi = Math.acos(2 * rand() - 1);
      const inDist = 20.0 + rand() * 26.0;
      introDirs[i * 4] = Math.sin(inPhi) * Math.cos(inTheta) * inDist;
      introDirs[i * 4 + 1] = Math.cos(inPhi) * inDist * 0.75;
      introDirs[i * 4 + 2] = Math.sin(inPhi) * Math.sin(inTheta) * inDist;
      // Bottom tiers assemble slightly earlier, rising gracefully toward the crown
      const heightNorm = (ty - this.treeBottomY) / this.treeHeight;
      introDirs[i * 4 + 3] = Math.min(0.98, Math.max(0.0, heightNorm * 0.52 + rand() * 0.46));

      // =========================================================
      // Haute-Couture Emerald, Champagne Gold & Warm Ivory Palette
      // =========================================================
      const roleRoll = rand();
      const tipBias = Math.pow(alongBranch, 1.7);
      let size = 1.0;
      let sparkleType = 0.0; // 0 = velvety foliage, 1 = breathing fairy pearl, 2 = star-glint gold

      if (roleRoll < 0.62 - tipBias * 0.16) {
        // Deep Emerald & Lush Pine Needles (rich velvety emerald)
        tempCol.copy(colDeepPine).lerp(colEmerald, rand());
        if (rand() > 0.5) tempCol.lerp(colLushJade, rand() * 0.75);
        size = 0.72 + rand() * 0.68;
        sparkleType = 0.0;
      } else if (roleRoll < 0.87) {
        // Champagne Gold Frosted Needles & Dewdrops
        tempCol.copy(colChampagne).lerp(colBrightGold, rand() * 0.55);
        size = 0.78 + rand() * 0.92;
        sparkleType = rand() > 0.76 ? 2.0 : 1.0;
      } else if (roleRoll < 0.97) {
        // Warm Candlelight Ivory Breathing Lights
        tempCol.copy(colWarmIvory).lerp(colAmberCandle, rand() * 0.45);
        size = 0.95 + rand() * 1.15;
        sparkleType = 1.0;
      } else {
        // Rare Diamond-Gold Star Glints
        tempCol.setRGB(1.0, 0.95, 0.82);
        size = 1.35 + rand() * 1.15;
        sparkleType = 2.0;
      }

      colors[i * 3] = tempCol.r;
      colors[i * 3 + 1] = tempCol.g;
      colors[i * 3 + 2] = tempCol.b;

      params[i * 4] = size;
      params[i * 4 + 1] = rand() * Math.PI * 2; // breathing phase
      params[i * 4 + 2] = 0.8 + rand() * 2.2;   // breathing speed
      params[i * 4 + 3] = sparkleType;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(treePositions, 3));
    geo.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPositions, 3));
    geo.setAttribute('aIntro', new THREE.BufferAttribute(introDirs, 4));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aParams', new THREE.BufferAttribute(params, 4));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aNebulaPos;
        attribute vec4 aIntro;
        attribute vec3 aColor;
        attribute vec4 aParams;

        uniform float uTime;
        uniform float uIntroTree;
        uniform float uMorph;
        uniform float uAudioPulse;
        uniform float uPixelRatio;
        uniform vec3 uHandWorld;
        uniform float uHandActive;

        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkleType;
        varying float vBokeh;

        float easeOutQuint(float x) {
          float t = clamp(x, 0.0, 1.0);
          float inv = 1.0 - t;
          return 1.0 - inv * inv * inv * inv * inv;
        }

        mat2 rot2D(float a) {
          float s = sin(a);
          float c = cos(a);
          return mat2(c, -s, s, c);
        }

        void main() {
          float size = aParams.x;
          float phase = aParams.y;
          float freq = aParams.z;
          vSparkleType = aParams.w;

          // 1. Tree state with subtle living pine breeze sway
          vec3 treePos = position;
          float wind = sin(uTime * 0.9 + treePos.y * 0.8 + phase) * 0.028 * (0.3 + length(treePos.xz) * 0.25);
          treePos.x += wind;
          treePos.z += cos(uTime * 0.75 + treePos.y * 0.7 + phase) * 0.024;

          // 2. Nebula state with slow galactic differential rotation
          vec3 nebPos = aNebulaPos;
          float galSpin = uTime * (0.08 / (1.0 + length(nebPos.xz) * 0.14));
          nebPos.xz = rot2D(galSpin) * nebPos.xz;
          nebPos.y += sin(uTime * 0.55 + phase) * 0.14;

          // Smooth morph interpolation with graceful spiral arc mid-transition
          float m = smoothstep(0.0, 1.0, uMorph);
          float swirlArc = sin(m * 3.14159265) * 0.85;
          vec3 morphedPos = mix(treePos, nebPos, m);
          morphedPos.xz = rot2D(swirlArc * (0.35 + 0.25 * sin(phase))) * morphedPos.xz;

          // 3. Opening animation: particles rush in from cosmic void along swirling vortex
          float localIntro = easeOutQuint((uIntroTree - aIntro.w * 0.52) / (1.0 - aIntro.w * 0.52));
          float vortexAngle = (1.0 - localIntro) * 3.6;
          vec3 startOffset = aIntro.xyz;
          startOffset.xz = rot2D(vortexAngle) * startOffset.xz;
          vec3 finalPos = mix(morphedPos + startOffset, morphedPos, localIntro);

          // 4. Subtle interactive ripple around 3D hand light cursor
          vec4 worldPos = modelMatrix * vec4(finalPos, 1.0);
          if (uHandActive > 0.01) {
            vec3 toParticle = worldPos.xyz - uHandWorld;
            float dist = length(toParticle);
            if (dist > 0.001) {
              float push = exp(-dist * dist * 0.42) * 0.42 * uHandActive;
              worldPos.xyz += (toParticle / dist) * push;
            }
          }

          vec4 mvPosition = viewMatrix * worldPos;
          float viewDist = max(1.5, -mvPosition.z);

          // Organic breathing luminance ("灯光如呼吸般闪烁")
          float breath = 0.56 + 0.44 * sin(uTime * freq + phase);
          float secondaryTwinkle = 0.82 + 0.18 * sin(uTime * (freq * 2.7) - phase * 1.7);
          float audioLift = 1.0 + uAudioPulse * (vSparkleType > 0.5 ? 0.42 : 0.12);

          // Simulate subtle optical Depth-of-Field circle of confusion (focal plane around viewDist ~ 15.0)
          float focalDiff = abs(viewDist - 15.0);
          vBokeh = smoothstep(4.5, 14.0, focalDiff);
          float dofScale = 1.0 + vBokeh * 0.42;

          // Calibrate additive energy so 48k layered particles show lush emerald boughs & crisp champagne gold
          float roleEnergy = (vSparkleType < 0.5) ? 0.42 : ((vSparkleType < 1.5) ? 0.36 : 0.55);
          float nebulaBoost = mix(1.0, 1.45, m);

          vColor = aColor * (0.65 + breath * 0.55) * secondaryTwinkle * audioLift;
          vAlpha = localIntro * roleEnergy * nebulaBoost * (0.52 + breath * 0.48) * (1.0 - vBokeh * 0.32);

          float pointScale = size * dofScale * (1.0 + m * 0.28 + uAudioPulse * 0.10);
          gl_PointSize = clamp(pointScale * uPixelRatio * (38.0 / viewDist), 1.0, 18.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSparkleType;
        varying float vBokeh;

        void main() {
          if (vAlpha <= 0.003) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;

          // Jewel-sharp core + delicate airy halo (prevents overlapping fog blowout)
          float sharpCore = exp(-d * d * 38.0);
          float softHalo = exp(-d * d * 10.5) * 0.22;
          float bokehDisc = (1.0 - smoothstep(0.34, 0.5, d)) * (0.55 + 0.45 * smoothstep(0.15, 0.44, d)) * 0.32;

          float shape = mix(sharpCore + softHalo, bokehDisc, vBokeh * 0.55);

          // Delicate 4-point star diffraction spikes ONLY on brightest gold accents
          if (vSparkleType > 1.5 && vBokeh < 0.45) {
            float crossX = exp(-abs(uv.y) * 40.0) * exp(-abs(uv.x) * 8.0);
            float crossY = exp(-abs(uv.x) * 40.0) * exp(-abs(uv.y) * 8.0);
            shape += (crossX + crossY) * 0.35;
          }

          vec3 outCol = vColor * (0.78 + sharpCore * 0.48);
          gl_FragColor = vec4(outCol, clamp(shape * vAlpha, 0.0, 1.0));
        }
      `
    });

    this.boughPoints = new THREE.Points(geo, mat);
    this.group.add(this.boughPoints);
  }

  /**
   * Parametric 3D Champagne-Gold Silk Ribbon spiraling gracefully around the tree
   */
  _buildGoldenSilkRibbonMesh() {
    const lengthSegs = 460;
    const widthSegs = 6;
    const turns = 5.4;
    const ribbonHalfWidth = 0.135;

    const vertCount = (lengthSegs + 1) * (widthSegs + 1);
    const positions = new Float32Array(vertCount * 3);
    const nebulaPositions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    for (let i = 0; i <= lengthSegs; i++) {
      const u = i / lengthSegs; // 0 = bottom skirt, 1 = near apex
      const y = lerp(this.treeBottomY + 0.25, this.treeTopY - 0.32, Math.pow(u, 0.95));
      const baseR = lerp(4.08, 0.32, Math.pow(u, 0.88));
      // Gentle scalloped wave so the silk drapes organically over boughs
      const waveR = baseR + Math.sin(u * turns * Math.PI * 2 * 3.0) * 0.08 * (1.0 - u * 0.7);
      const theta = u * turns * Math.PI * 2;

      const cx = Math.cos(theta) * waveR;
      const cz = Math.sin(theta) * waveR;

      // Outward radial & vertical binormal for twisted satin ribbon
      const radialX = Math.cos(theta);
      const radialZ = Math.sin(theta);
      const twist = Math.sin(u * Math.PI * 10.0) * 0.28;

      // Nebula expanded spiral orbit
      const nebR = 4.2 + u * 10.5;
      const nebTheta = u * Math.PI * 6.0;
      const ncx = Math.cos(nebTheta) * nebR;
      const ncy = (u - 0.5) * 4.5 + Math.sin(nebTheta * 2.0) * 0.9;
      const ncz = Math.sin(nebTheta) * nebR;

      for (let j = 0; j <= widthSegs; j++) {
        const v = j / widthSegs;
        const offset = (v - 0.5) * 2.0 * ribbonHalfWidth * (1.0 - u * 0.48);

        const idx = i * (widthSegs + 1) + j;
        positions[idx * 3] = cx + radialX * Math.sin(twist) * offset;
        positions[idx * 3 + 1] = y + Math.cos(twist) * offset;
        positions[idx * 3 + 2] = cz + radialZ * Math.sin(twist) * offset;

        nebulaPositions[idx * 3] = ncx + radialX * offset * 2.2;
        nebulaPositions[idx * 3 + 1] = ncy + offset * 2.2;
        nebulaPositions[idx * 3 + 2] = ncz + radialZ * offset * 2.2;

        normals[idx * 3] = radialX;
        normals[idx * 3 + 1] = 0.25;
        normals[idx * 3 + 2] = radialZ;

        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }

    for (let i = 0; i < lengthSegs; i++) {
      for (let j = 0; j < widthSegs; j++) {
        const a = i * (widthSegs + 1) + j;
        const b = a + widthSegs + 1;
        const c = a + 1;
        const d = b + 1;
        indices.push(a, b, c, c, b, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPositions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aNebulaPos;
        uniform float uTime;
        uniform float uMorph;
        varying vec2 vUv;
        varying vec3 vNormalDir;
        varying vec3 vViewDir;

        void main() {
          vUv = uv;
          float m = smoothstep(0.0, 1.0, uMorph);

          vec3 pos = mix(position, aNebulaPos, m);
          // Delicate silk flutter wave
          float flutter = sin(uTime * 2.1 - uv.x * 28.0) * 0.032 * (1.0 + m * 2.0);
          pos.y += flutter;

          vec4 worldPos = modelMatrix * vec4(pos, 1.0);
          vNormalDir = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - worldPos.xyz);

          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uRibbonReveal;
        uniform float uMorph;
        varying vec2 vUv;
        varying vec3 vNormalDir;
        varying vec3 vViewDir;

        void main() {
          // Progressive upward reveal from base to star during intro
          float revealMask = smoothstep(vUv.x - 0.08, vUv.x + 0.02, uRibbonReveal);
          float realMask = 1.0 - smoothstep(uRibbonReveal - 0.04, uRibbonReveal + 0.03, vUv.x);
          if (realMask <= 0.002) discard;

          // Satin edge sheen + soft center translucency
          float edgeDist = abs(vUv.y - 0.5) * 2.0;
          float edgeRim = pow(max(0.0001, edgeDist), 2.2) * 0.85;
          float centerSilk = (1.0 - edgeDist * edgeDist) * 0.36;

          // Flowing golden light wave travelling up the silk ribbon
          float flow1 = pow(max(0.0001, 0.5 + 0.5 * sin(vUv.x * 36.0 - uTime * 2.4)), 5.0);
          float flow2 = pow(max(0.0001, 0.5 + 0.5 * sin(vUv.x * 14.0 + uTime * 1.1)), 3.0);

          // Leading golden tip glow during reveal
          float tipGlow = exp(-pow((vUv.x - uRibbonReveal) * 24.0, 2.0)) * 1.6 * step(uRibbonReveal, 0.99);

          float fresnel = pow(max(0.0001, 1.0 - abs(dot(normalize(vNormalDir), normalize(vViewDir)))), 1.6);

          vec3 champagneBase = vec3(0.86, 0.68, 0.34);
          vec3 champagneHighlight = vec3(1.0, 0.93, 0.74);
          vec3 col = mix(champagneBase, champagneHighlight, clamp(flow1 * 0.65 + fresnel * 0.5 + tipGlow, 0.0, 1.0));

          // Taper gently at both ends of the ribbon & soften when dissolved into Nebula
          float endsFade = smoothstep(0.0, 0.05, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x));
          float alpha = (centerSilk + edgeRim + flow1 * 0.35 + flow2 * 0.15 + tipGlow)
                        * realMask * endsFade * mix(0.42, 0.14, uMorph);

          gl_FragColor = vec4(col * 0.85, clamp(alpha, 0.0, 0.65));
        }
      `
    });

    this.ribbonMesh = new THREE.Mesh(geo, mat);
    this.group.add(this.ribbonMesh);
  }

  /**
   * 12,500 fine golden stardust particles shimmering along the spiraling silk ribbon
   */
  _buildRibbonParticles(count) {
    const rand = createRNG(778899);
    const treePos = new Float32Array(count * 3);
    const nebPos = new Float32Array(count * 3);
    const meta = new Float32Array(count * 4); // x = uAlong, y = size, z = phase, w = radialScatter

    const turns = 5.4;
    for (let i = 0; i < count; i++) {
      const u = rand();
      const y = lerp(this.treeBottomY + 0.25, this.treeTopY - 0.3, Math.pow(u, 0.95));
      const baseR = lerp(4.08, 0.32, Math.pow(u, 0.88));
      const theta = u * turns * Math.PI * 2 + (rand() - 0.5) * 0.14;

      // Drifting golden dust hugging ribbon & gently trailing below it
      const spreadR = (rand() - 0.5) * 0.34 * (1.0 - u * 0.4);
      const spreadY = (rand() - 0.62) * 0.32;
      const r = baseR + spreadR;

      treePos[i * 3] = Math.cos(theta) * r;
      treePos[i * 3 + 1] = y + spreadY;
      treePos[i * 3 + 2] = Math.sin(theta) * r;

      // Nebula golden stardust ring
      const nebR = 3.2 + rand() * 14.0;
      const nebA = u * Math.PI * 8.0 + (rand() - 0.5) * 0.8;
      nebPos[i * 3] = Math.cos(nebA) * nebR;
      nebPos[i * 3 + 1] = (rand() - 0.5) * 3.4;
      nebPos[i * 3 + 2] = Math.sin(nebA) * nebR;

      meta[i * 4] = u;
      meta[i * 4 + 1] = 0.7 + Math.pow(rand(), 2.0) * 1.9;
      meta[i * 4 + 2] = rand() * Math.PI * 2;
      meta[i * 4 + 3] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebPos, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aNebulaPos;
        attribute vec4 aMeta;
        uniform float uTime;
        uniform float uRibbonReveal;
        uniform float uMorph;
        uniform float uPixelRatio;

        varying float vAlpha;
        varying float vWarmth;

        void main() {
          float uAlong = aMeta.x;
          float size = aMeta.y;
          float phase = aMeta.z;
          vWarmth = aMeta.w;

          float reveal = 1.0 - smoothstep(uRibbonReveal - 0.05, uRibbonReveal + 0.02, uAlong);

          vec3 tPos = position;
          tPos.y += sin(uTime * 1.8 + phase) * 0.05;

          vec3 nPos = aNebulaPos;
          float spin = uTime * 0.09;
          float c = cos(spin), s = sin(spin);
          nPos.xz = mat2(c, -s, s, c) * nPos.xz;

          vec3 pos = mix(tPos, nPos, smoothstep(0.0, 1.0, uMorph));
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);

          float shimmer = 0.45 + 0.55 * sin(uTime * 3.2 + phase - uAlong * 18.0);
          vAlpha = reveal * shimmer * 0.32;

          gl_PointSize = clamp(size * uPixelRatio * (34.0 / max(1.5, -mvPosition.z)), 1.0, 13.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vWarmth;

        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;

          float glow = exp(-d * d * 34.0) + exp(-d * d * 9.0) * 0.18;
          vec3 gold = mix(vec3(0.90, 0.72, 0.36), vec3(1.0, 0.94, 0.78), vWarmth);
          gl_FragColor = vec4(gold * 0.92, glow * vAlpha);
        }
      `
    });

    this.ribbonPoints = new THREE.Points(geo, mat);
    this.group.add(this.ribbonPoints);
  }

  /**
   * Volumetric God-Ray Cones ("加入体积光") streaming down from the apex star
   */
  _buildVolumetricLightCones() {
    this.volumetricGroup = new THREE.Group();

    const makeCone = (topR, bottomR, height, yCenter, opacityScale, speedSign) => {
      const geo = new THREE.CylinderGeometry(topR, bottomR, height, 48, 1, true);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: this.uniforms.uTime,
          uVolumetricIntensity: this.uniforms.uVolumetricIntensity,
          uMorph: this.uniforms.uMorph,
          uOpacityScale: { value: opacityScale },
          uSpeedSign: { value: speedSign }
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          varying vec3 vViewDir;

          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uVolumetricIntensity;
          uniform float uMorph;
          uniform float uOpacityScale;
          uniform float uSpeedSign;

          varying vec2 vUv;
          varying vec3 vWorldNormal;
          varying vec3 vViewDir;

          void main() {
            // Soft Fresnel silhouette falloff so cone edges never look polygonal
            float ndv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
            float edgeSoft = pow(max(0.0001, ndv), 1.9);

            // Vertical attenuation: radiant near apex star (vUv.y = 1), softly dissolving near ground (vUv.y = 0)
            float vy = clamp(vUv.y, 0.0001, 1.0);
            float vertical = pow(vy, 1.55) * smoothstep(0.0, 0.25, vy) * (1.0 - smoothstep(0.92, 1.0, vy));

            // Animated shafts of volumetric light
            float angle = vUv.x * 6.2831853;
            float rays = 0.55
              + 0.25 * sin(angle * 7.0 + uTime * 0.28 * uSpeedSign)
              + 0.20 * sin(angle * 13.0 - uTime * 0.42 * uSpeedSign);

            vec3 warmShaft = mix(vec3(0.18, 0.46, 0.34), vec3(0.96, 0.80, 0.48), pow(vy, 0.75));
            float alpha = edgeSoft * vertical * rays * uOpacityScale * uVolumetricIntensity * (1.0 - uMorph * 0.72);

            gl_FragColor = vec4(warmShaft, alpha);
          }
        `
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = yCenter;
      return mesh;
    };

    // Subtle gossamer atmospheric volumetric god-rays (restrained so cosmos stays deep black)
    this.volumetricGroup.add(makeCone(0.12, 4.6, 9.8, 0.1, 0.018, 1.0));
    this.volumetricGroup.add(makeCone(0.06, 2.8, 9.2, 0.3, 0.022, -1.2));
    this.group.add(this.volumetricGroup);
  }

  update(elapsed, { introTree, ribbonReveal, volumetricIntensity, morph, audioPulse, handWorld, handActive }) {
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uIntroTree.value = introTree;
    this.uniforms.uRibbonReveal.value = ribbonReveal;
    this.uniforms.uVolumetricIntensity.value = volumetricIntensity;
    this.uniforms.uMorph.value = morph;
    this.uniforms.uAudioPulse.value = audioPulse;
    if (handWorld) {
      this.uniforms.uHandWorld.value.copy(handWorld);
    }
    this.uniforms.uHandActive.value = handActive || 0;
  }
}
