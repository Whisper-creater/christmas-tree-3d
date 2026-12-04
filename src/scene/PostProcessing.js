import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Luxury Cinema Post-Processing Pipeline:
 * - 16-bit HalfFloat HDR EffectComposer (zero dark cosmos gradient banding)
 * - Restrained UnrealBloomPass (silky champagne halation, zero cheap neon blowout)
 * - Custom CinematicLensPass (Optical Tilt-Shift / Radial Depth-of-Field Bokeh,
 *   ACES Filmic tone mapping + sRGB conversion, subtle edge chromatic dispersion,
 *   vignette & micro film grain)
 */
const CinematicLensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uTime: { value: 0 },
    uDofStrength: { value: 1.0 },
    uSpotlightDim: { value: 0.0 },
    uExposure: { value: 0.88 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uDofStrength;
    uniform float uSpotlightDim;
    uniform float uExposure;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec3 safeSample(vec2 uv) {
      vec3 c = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
      return clamp(c, vec3(0.0), vec3(32.0));
    }

    // Narkowicz ACES Filmic Tone Mapping for rich cinema highlights
    vec3 acesFilmic(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 linearToSRGB(vec3 linearRGB) {
      vec3 higher = pow(max(linearRGB, vec3(0.0001)), vec3(1.0 / 2.4)) * 1.055 - 0.055;
      vec3 lower = linearRGB * 12.92;
      return mix(higher, lower, step(linearRGB, vec3(0.0031308)));
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float aspect = uResolution.x / max(1.0, uResolution.y);
      vec2 aspectUv = vec2(centered.x * aspect, centered.y);
      float radialDist = length(aspectUv);

      // Optical peripheral Depth-of-Field mask (center stays razor-sharp)
      float dofMask = smoothstep(0.34, 0.90, radialDist) * (1.0 - uSpotlightDim * 0.55);
      float blurRadius = dofMask * 0.0030 * uDofStrength;

      vec3 acc = safeSample(vUv) * 1.4;
      float totalWeight = 1.4;

      if (blurRadius > 0.00015) {
        vec2 texelScale = vec2(1.0 / aspect, 1.0) * blurRadius;
        for (int i = 0; i < 8; i++) {
          float fi = float(i);
          float angle = fi * 2.3999632;
          float r = sqrt((fi + 0.5) / 8.0);
          vec2 offset = vec2(cos(angle), sin(angle)) * r * texelScale;
          vec3 sampleCol = safeSample(vUv + offset);
          float luma = dot(sampleCol, vec3(0.2126, 0.7152, 0.0722));
          float w = 1.0 + smoothstep(0.6, 1.5, luma) * 0.85;
          acc += sampleCol * w;
          totalWeight += w;
        }
      }

      vec3 col = acc / totalWeight;

      // Subtle optical chromatic dispersion near outer lens rim
      float cLen = length(centered);
      float caOffset = smoothstep(0.30, 0.92, radialDist) * 0.0008;
      if (caOffset > 0.00005 && cLen > 0.0001) {
        vec2 dir = (centered / cLen) * caOffset;
        col.r = mix(col.r, safeSample(vUv + dir).r, 0.42);
        col.b = mix(col.b, safeSample(vUv - dir).b, 0.42);
      }

      // ACES Filmic tone mapping with deep obsidian toe & silky champagne highlights
      col = acesFilmic(col * uExposure);
      col = pow(max(col, vec3(0.0001)), vec3(0.88));

      // Subtle cinema vignette
      float vignette = 1.0 - smoothstep(0.40, 1.12, radialDist) * 0.36;
      col *= vignette;

      // Micro film grain to eliminate dark gradient banding
      float grain = (hash12(vUv * uResolution + fract(uTime * 17.3)) - 0.5) * 0.013;
      col += grain;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};

export class PostProcessingPipeline {
  constructor(renderer, scene, camera, isMobile = false) {
    this.renderer = renderer;
    const size = renderer.getSize(new THREE.Vector2());
    const dpr = renderer.getPixelRatio();
    const dw = Math.max(1, Math.floor(size.x * dpr));
    const dh = Math.max(1, Math.floor(size.y * dpr));

    const renderTarget = new THREE.WebGLRenderTarget(dw, dh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter
    });

    this.composer = new EffectComposer(renderer, renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(size.x, size.y);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Restrained, romantic champagne halation (avoids cheap neon glow or whiteout)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(dw, dh),
      isMobile ? 0.24 : 0.30, // strength
      0.46,                   // radius
      0.88                    // threshold
    );
    this.composer.addPass(this.bloomPass);

    this.lensPass = new ShaderPass(CinematicLensShader);
    this.lensPass.uniforms.uResolution.value.set(dw, dh);
    this.composer.addPass(this.lensPass);
  }

  setSize(width, height, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    const dw = Math.max(1, Math.floor(width * pixelRatio));
    const dh = Math.max(1, Math.floor(height * pixelRatio));
    this.bloomPass.resolution.set(dw, dh);
    this.lensPass.uniforms.uResolution.value.set(dw, dh);
  }

  render(elapsed, spotlightAmount = 0) {
    this.lensPass.uniforms.uTime.value = elapsed;
    this.lensPass.uniforms.uSpotlightDim.value = spotlightAmount;
    this.bloomPass.strength = 0.30 * (1.0 - spotlightAmount * 0.45);
    this.composer.render();
  }
}
