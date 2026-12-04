import * as THREE from 'three';
import { clamp, damp, easeOutCubic, lerp, smoothstep } from '../utils/easing.js';
import { buildDefaultPhotoEntries, createGalleryCardTexture } from '../utils/defaultPhotos.js';

/**
 * Floating 3D Luxury Photo Memories Gallery:
 * - Suspended along a golden spiral around the Christmas tree; expands into an orbital gallery in Nebula mode
 * - Supports Thumb + Index Pinch selection & magnification ("拇指与食指捏合：选中并放大悬浮照片")
 * - Supports Mouse Click / Tap selection & magnification
 * - Supports unlimited user-uploaded personal photos
 */
export class PhotoGallerySystem {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    // Group rotating with the tree/nebula for orbital slots
    this.orbitalGroup = new THREE.Group();
    // Root group in scene space so focused photo detaches cleanly from scene spin
    this.cards = [];

    this.hoveredIndex = -1;
    this.focusedIndex = -1;
    this.raycaster = new THREE.Raycaster();

    this._tmpWorldPos = new THREE.Vector3();
    this._tmpWorldQuat = new THREE.Quaternion();
    this._tmpProj = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._spotTargetPos = new THREE.Vector3();
    this._spotTargetQuat = new THREE.Quaternion();
    this._lookMat = new THREE.Matrix4();

    // Shared materials for brushed champagne-gold frames & velvet backs
    this.frameMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e8ca84'),
      metalness: 0.9,
      roughness: 0.22,
      envMapIntensity: 2.0
    });

    this.backMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#0c121b'),
      metalness: 0.45,
      roughness: 0.48,
      envMapIntensity: 1.1
    });

    this.frameGeo = new THREE.BoxGeometry(0.86, 1.06, 0.032);
    this.photoPlaneGeo = new THREE.PlaneGeometry(0.80, 1.00);
    this.haloGeo = new THREE.PlaneGeometry(1.16, 1.36);

    const defaults = buildDefaultPhotoEntries();
    this._populateCards(defaults);
  }

  _createHaloMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uHighlight: { value: 0 }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv - 0.5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uHighlight;
        varying vec2 vUv;
        void main() {
          if (uHighlight <= 0.01) discard;
          vec2 d = abs(vUv) - vec2(0.32, 0.33);
          float boxDist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
          float planeEdgeFade = 1.0 - smoothstep(0.38, 0.495, max(abs(vUv.x), abs(vUv.y)));
          float glow = exp(-max(0.0, boxDist) * 16.0) * (1.0 - step(boxDist, -0.02)) * planeEdgeFade;
          gl_FragColor = vec4(vec3(1.0, 0.88, 0.56), glow * uHighlight * 0.78);
        }
      `
    });
  }

  _populateCards(entries) {
    // Clean up existing cards
    for (const c of this.cards) {
      this.scene.remove(c.mesh);
      this.orbitalGroup.remove(c.anchor);
      if (c.photoMat.map) c.photoMat.map.dispose();
      c.photoMat.dispose();
      c.haloMat.dispose();
    }
    this.cards = [];
    this.focusedIndex = -1;
    this.hoveredIndex = -1;

    const total = entries.length;
    for (let i = 0; i < total; i++) {
      const entry = entries[i];
      const frac = total === 1 ? 0.5 : i / total;

      // Orbital anchor inside tree/nebula coordinate system
      const anchor = new THREE.Object3D();
      this.orbitalGroup.add(anchor);

      // Actual visible card lives directly in world scene so it can smoothly fly to camera center!
      const cardRoot = new THREE.Group();

      const frameMesh = new THREE.Mesh(this.frameGeo, this.frameMaterial);
      cardRoot.add(frameMesh);

      const photoMat = new THREE.MeshBasicMaterial({
        map: entry.texture,
        toneMapped: false
      });
      const frontMesh = new THREE.Mesh(this.photoPlaneGeo, photoMat);
      frontMesh.position.z = 0.018;
      cardRoot.add(frontMesh);

      const haloMat = this._createHaloMaterial();
      const haloMesh = new THREE.Mesh(this.haloGeo, haloMat);
      haloMesh.position.z = -0.02;
      cardRoot.add(haloMesh);

      // Tag for raycasting
      frameMesh.userData.cardIndex = i;
      frontMesh.userData.cardIndex = i;

      this.scene.add(cardRoot);

      // Tree spiral coordinates
      const treeY = lerp(-3.35, 2.75, (i + 0.5) / total);
      const heightFrac = (treeY + 4.65) / 9.4;
      const treeRadius = lerp(4.15, 0.85, Math.pow(clamp(heightFrac, 0, 1), 0.86)) + 0.36;
      const treeAngle = frac * Math.PI * 2 * 1.65 + 0.4;

      // Nebula panoramic ring coordinates
      const nebRadius = 5.8 + (i % 2) * 1.35;
      const nebAngle = frac * Math.PI * 2;
      const nebY = Math.sin(nebAngle * 2.0) * 1.35;

      this.cards.push({
        index: i,
        title: entry.title,
        anchor,
        mesh: cardRoot,
        frontMesh,
        frameMesh,
        photoMat,
        haloMat,
        treePos: new THREE.Vector3(Math.cos(treeAngle) * treeRadius, treeY, Math.sin(treeAngle) * treeRadius),
        nebPos: new THREE.Vector3(Math.cos(nebAngle) * nebRadius, nebY, Math.sin(nebAngle) * nebRadius),
        bobPhase: i * 1.17,
        focusBlend: 0,
        highlightBlend: 0,
        initialized: false
      });
    }
  }

  /**
   * Loads user-uploaded FileList / File[] into framed 3D cards
   */
  async addUploadedPhotos(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return 0;

    const loadedEntries = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const img = await this._loadImageFromFile(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      const tex = createGalleryCardTexture({
        image: img,
        title: cleanName || `美好瞬间 #${i + 1}`,
        seed: i + 10
      });
      loadedEntries.push({
        title: cleanName || `美好瞬间 #${i + 1}`,
        texture: tex
      });
    }

    // If user uploaded fewer than 5 photos, keep a few complementary art cards so the tree stays balanced,
    // or if >= 4 photos, showcase purely the user's personal memories (repeated if needed to grace the spiral)
    if (loadedEntries.length < 4) {
      const defaults = buildDefaultPhotoEntries().slice(0, 6 - loadedEntries.length);
      this._populateCards([...loadedEntries, ...defaults]);
    } else {
      this._populateCards(loadedEntries.slice(0, 16));
    }

    return loadedEntries.length;
  }

  _loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  /**
   * Raycast check for mouse/touch click or hover (ndc in [-1, 1])
   */
  pickCardAtNDC(ndcVec2) {
    const targets = [];
    for (const c of this.cards) {
      targets.push(c.frontMesh, c.frameMesh);
    }
    this.raycaster.setFromCamera(ndcVec2, this.camera);
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0 && typeof hits[0].object.userData.cardIndex === 'number') {
      return hits[0].object.userData.cardIndex;
    }
    return -1;
  }

  /**
   * Finds the front-facing floating photo closest to a screen NDC point (used for effortless Pinch targeting!)
   */
  findNearestVisibleCardToNDC(ndcX, ndcY) {
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      card.mesh.getWorldPosition(this._tmpProj);
      const worldZDist = this._tmpProj.distanceTo(this.camera.position);
      this._tmpProj.project(this.camera);

      // Ignore cards behind camera
      if (this._tmpProj.z > 1.0) continue;

      const dx = this._tmpProj.x - ndcX;
      const dy = this._tmpProj.y - ndcY;
      // Bias slightly toward cards on the front hemisphere closer to viewer
      const screenDist = Math.hypot(dx, dy) + worldZDist * 0.015;
      if (screenDist < bestDist && Math.hypot(dx, dy) < 0.68) {
        bestDist = screenDist;
        bestIdx = i;
      }
    }

    // Fallback: if hand pinches anywhere, pick whichever card is closest to screen center
    if (bestIdx === -1) {
      for (let i = 0; i < this.cards.length; i++) {
        const card = this.cards[i];
        card.mesh.getWorldPosition(this._tmpProj);
        this._tmpProj.project(this.camera);
        if (this._tmpProj.z > 1.0) continue;
        const d = Math.hypot(this._tmpProj.x, this._tmpProj.y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    }

    return bestIdx;
  }

  focusCard(index) {
    if (index >= 0 && index < this.cards.length) {
      this.focusedIndex = index;
      return this.cards[index];
    }
    this.focusedIndex = -1;
    return null;
  }

  clearFocus() {
    this.focusedIndex = -1;
  }

  getFocusedCard() {
    return this.focusedIndex >= 0 ? this.cards[this.focusedIndex] : null;
  }

  getSpotlightAmount() {
    let maxFocus = 0;
    for (const c of this.cards) {
      if (c.focusBlend > maxFocus) maxFocus = c.focusBlend;
    }
    return maxFocus;
  }

  update(dt, elapsed, introProgress, morph, pointerHoverIdx = -1, handNDC = null) {
    const m = smoothstep(0, 1, morph);
    const introScale = easeOutCubic(clamp((introProgress - 0.35) / 0.65, 0, 1));

    // Determine candidate hovered card (either from hand tracking NDC or mouse pointer)
    if (this.focusedIndex === -1) {
      if (handNDC) {
        this.hoveredIndex = this.findNearestVisibleCardToNDC(handNDC.x, handNDC.y);
      } else {
        this.hoveredIndex = pointerHoverIdx;
      }
    } else {
      this.hoveredIndex = this.focusedIndex;
    }

    // Precompute camera-front spotlight position & orientation
    this.camera.getWorldDirection(this._camDir);
    this._camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const isPortrait = window.innerWidth < window.innerHeight;
    const focusDist = isPortrait ? 3.85 : 3.15;

    this._spotTargetPos
      .copy(this.camera.position)
      .addScaledVector(this._camDir, focusDist)
      .addScaledVector(this._camUp, -0.05);

    this._lookMat.lookAt(this.camera.position, this._spotTargetPos, this._camUp);
    // Plane front is +Z, lookAt points +Z from eye->target or target->eye:
    this._spotTargetQuat.copy(this.camera.quaternion);

    // Ensure orbitalGroup world matrices are current
    this.orbitalGroup.updateMatrixWorld(true);

    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      const isFocused = i === this.focusedIndex;
      const isHovered = i === this.hoveredIndex;

      card.focusBlend = damp(card.focusBlend, isFocused ? 1.0 : 0.0, 6.5, dt);
      card.highlightBlend = damp(card.highlightBlend, isFocused || isHovered ? 1.0 : 0.0, 8.0, dt);
      card.haloMat.uniforms.uHighlight.value = card.highlightBlend;

      // Update orbital anchor local transform
      card.anchor.position.lerpVectors(card.treePos, card.nebPos, m);
      card.anchor.position.y += Math.sin(elapsed * 1.3 + card.bobPhase) * 0.075;

      // Face outward radially from Y axis with gentle artistic tilt
      const outAngle = Math.atan2(card.anchor.position.x, card.anchor.position.z);
      card.anchor.rotation.set(
        Math.sin(elapsed * 0.9 + card.bobPhase) * 0.06,
        outAngle,
        Math.cos(elapsed * 0.85 + card.bobPhase) * 0.045
      );
      card.anchor.updateMatrixWorld(true);

      card.anchor.getWorldPosition(this._tmpWorldPos);
      card.anchor.getWorldQuaternion(this._tmpWorldQuat);

      // Blend smoothly between orbital world slot and magnified camera-front spotlight!
      const fb = smoothstep(0, 1, card.focusBlend);
      const baseScale = lerp(0.64, 0.88, m) * introScale * (1.0 + (isHovered && !isFocused ? 0.12 : 0.0));
      const spotScale = isPortrait ? 1.28 : 1.38;
      const targetScale = lerp(baseScale, spotScale, fb);

      if (!card.initialized) {
        card.mesh.position.copy(this._tmpWorldPos);
        card.mesh.quaternion.copy(this._tmpWorldQuat);
        card.mesh.scale.setScalar(Math.max(0.0001, targetScale));
        card.initialized = true;
      } else {
        this._tmpWorldPos.lerp(this._spotTargetPos, fb);
        this._tmpWorldQuat.slerp(this._spotTargetQuat, fb);

        const posLambda = isFocused || card.focusBlend > 0.02 ? 9.5 : 14.0;
        card.mesh.position.x = damp(card.mesh.position.x, this._tmpWorldPos.x, posLambda, dt);
        card.mesh.position.y = damp(card.mesh.position.y, this._tmpWorldPos.y, posLambda, dt);
        card.mesh.position.z = damp(card.mesh.position.z, this._tmpWorldPos.z, posLambda, dt);
        card.mesh.quaternion.slerp(this._tmpWorldQuat, 1 - Math.exp(-posLambda * dt));
        card.mesh.scale.setScalar(Math.max(0.0001, damp(card.mesh.scale.x, targetScale, 9.0, dt)));
      }

      card.mesh.renderOrder = card.focusBlend > 0.1 ? 30 : 2;
    }
  }
}
