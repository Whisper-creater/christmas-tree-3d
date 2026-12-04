import * as THREE from 'three';
import { clamp, createRNG, easeOutCubic, lerp, smoothstep } from '../utils/easing.js';

/**
 * Instanced Luxury Tree Ornaments ("点缀水晶球、雪花和微型礼物"):
 * 1. Crystal Spheres (水晶球) + Golden Crown Caps
 * 2. 3D Crystalline Dendritic Snowflakes (立体雪花)
 * 3. Miniature Gift Boxes wrapped in Champagne-Gold Ribbons (微型礼物)
 *
 * Every ornament smoothly morphs between its Christmas Tree bough anchor
 * and weightless 3D Cosmic Nebula orbit.
 */
export class OrnamentsSystem {
  constructor(ornamentAnchors = []) {
    this.group = new THREE.Group();
    this.anchors = ornamentAnchors;
    this._dummy = new THREE.Object3D();
    this._posA = new THREE.Vector3();
    this._posB = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._scale = new THREE.Vector3();

    this.sphereItems = [];
    this.snowflakeItems = [];
    this.giftItems = [];

    this._buildCrystalSpheres(68);
    this._buildCrystallineSnowflakes(52);
    this._buildMiniatureGifts(36);
  }

  _pickNebulaOrbit(rand, index, total) {
    const angle = (index / total) * Math.PI * 2 + (rand() - 0.5) * 0.8;
    const radius = 3.2 + rand() * 11.8;
    const y = (rand() - 0.5) * 6.2;
    return {
      nebRadius: radius,
      nebAngle: angle,
      nebY: y,
      spinSpeed: (rand() - 0.5) * 1.4,
      bobPhase: rand() * Math.PI * 2
    };
  }

  /**
   * 1. Refractive / High-Clearcoat Crystal Spheres + Metallic Gold Caps
   */
  _buildCrystalSpheres(count) {
    const rand = createRNG(202601);
    const sphereGeo = new THREE.SphereGeometry(0.135, 24, 20);
    const capGeo = new THREE.CylinderGeometry(0.036, 0.044, 0.042, 12);
    capGeo.translate(0, 0.142, 0);

    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      metalness: 0.16,
      roughness: 0.05,
      transparent: true,
      opacity: 0.86,
      reflectivity: 0.98,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.8
    });

    const goldCapMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ebd08f'),
      metalness: 0.94,
      roughness: 0.18,
      envMapIntensity: 2.0
    });

    this.crystalMesh = new THREE.InstancedMesh(sphereGeo, crystalMat, count);
    this.capMesh = new THREE.InstancedMesh(capGeo, goldCapMat, count);

    const tints = [
      new THREE.Color('#fff9ed'), // Pure warm rock crystal
      new THREE.Color('#f7dca0'), // Champagne gold quartz
      new THREE.Color('#8be0bf'), // Translucent emerald crystal
      new THREE.Color('#e6eefc'), // Icy diamond crystal
      new THREE.Color('#f0c4a8')  // Subtle warm rose-champagne crystal
    ];

    for (let i = 0; i < count; i++) {
      const anchor = this.anchors[(i * 3) % Math.max(1, this.anchors.length)];
      const treePos = anchor
        ? anchor.position.clone().add(new THREE.Vector3(0, -0.14, 0))
        : new THREE.Vector3(Math.cos(i) * 2.0, (rand() - 0.5) * 6.0, Math.sin(i) * 2.0);

      const scale = (0.78 + rand() * 0.52) * (anchor ? 1.0 - anchor.tierFrac * 0.28 : 1.0);
      this.crystalMesh.setColorAt(i, tints[Math.floor(rand() * tints.length)]);

      this.sphereItems.push({
        treePos,
        scale,
        introDelay: 0.22 + rand() * 0.55,
        ...this._pickNebulaOrbit(rand, i, count)
      });
    }

    if (this.crystalMesh.instanceColor) {
      this.crystalMesh.instanceColor.needsUpdate = true;
    }

    this.group.add(this.crystalMesh);
    this.group.add(this.capMesh);
  }

  /**
   * 2. Custom 6-Fold Dendritic 3D Crystalline Snowflakes
   */
  _createSnowflakeGeometry() {
    // Build one 6-arm snowflake from merged slender hexagonal crystal bars
    const positions = [];
    const normals = [];

    const pushBox = (len, width, depth, cx, cy, angleZ) => {
      const box = new THREE.BoxGeometry(len, width, depth);
      box.rotateZ(angleZ);
      box.translate(cx, cy, 0);
      const posAttr = box.attributes.position;
      const normAttr = box.attributes.normal;
      const idx = box.index;
      for (let i = 0; i < idx.count; i++) {
        const vi = idx.getX(i);
        positions.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
        normals.push(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
      }
      box.dispose();
    };

    const armLen = 0.26;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);

      // Main radial crystal arm
      pushBox(armLen, 0.016, 0.014, cosA * (armLen * 0.5), sinA * (armLen * 0.5), a);

      // Two symmetrical V-chevron dendritic branches along each arm
      for (const dist of [0.11, 0.185]) {
        const subLen = dist === 0.11 ? 0.085 : 0.062;
        for (const side of [-1, 1]) {
          const branchAngle = a + side * (Math.PI / 3);
          const bx = cosA * dist + Math.cos(branchAngle) * (subLen * 0.5);
          const by = sinA * dist + Math.sin(branchAngle) * (subLen * 0.5);
          pushBox(subLen, 0.012, 0.011, bx, by, branchAngle);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geo;
  }

  _buildCrystallineSnowflakes(count) {
    const rand = createRNG(202602);
    const flakeGeo = this._createSnowflakeGeometry();
    const flakeMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#fffaf0'),
      emissive: new THREE.Color('#d6c69e'),
      emissiveIntensity: 0.28,
      metalness: 0.45,
      roughness: 0.12,
      clearcoat: 1.0,
      envMapIntensity: 2.2
    });

    this.snowflakeMesh = new THREE.InstancedMesh(flakeGeo, flakeMat, count);

    for (let i = 0; i < count; i++) {
      const anchor = this.anchors[(i * 2 + 1) % Math.max(1, this.anchors.length)];
      const outward = anchor
        ? anchor.position.clone().multiplyScalar(1.05)
        : new THREE.Vector3(Math.cos(i) * 2.2, (rand() - 0.5) * 6.0, Math.sin(i) * 2.2);

      const scale = 0.68 + rand() * 0.52;
      this.snowflakeItems.push({
        treePos: outward,
        scale,
        introDelay: 0.28 + rand() * 0.55,
        ...this._pickNebulaOrbit(rand, i, count)
      });
    }

    this.group.add(this.snowflakeMesh);
  }

  /**
   * 3. Miniature Luxury Gift Boxes (Velvet Box + Crossed Champagne-Gold Ribbon & Top Bow)
   */
  _createGiftRibbonGeometry() {
    const positions = [];
    const normals = [];

    const appendGeo = (g) => {
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const idx = g.index;
      for (let i = 0; i < idx.count; i++) {
        const vi = idx.getX(i);
        positions.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
        normals.push(norm.getX(vi), norm.getY(vi), norm.getZ(vi));
      }
      g.dispose();
    };

    // Crossed vertical & horizontal gold ribbons hugging a 0.22 cube
    appendGeo(new THREE.BoxGeometry(0.228, 0.228, 0.036));
    appendGeo(new THREE.BoxGeometry(0.036, 0.228, 0.228));

    // Delicate double bow loops on top
    const loop1 = new THREE.TorusGeometry(0.042, 0.011, 8, 16);
    loop1.rotateY(Math.PI / 4);
    loop1.rotateZ(0.35);
    loop1.translate(-0.028, 0.132, 0);
    appendGeo(loop1);

    const loop2 = new THREE.TorusGeometry(0.042, 0.011, 8, 16);
    loop2.rotateY(-Math.PI / 4);
    loop2.rotateZ(-0.35);
    loop2.translate(0.028, 0.132, 0);
    appendGeo(loop2);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geo;
  }

  _buildMiniatureGifts(count) {
    const rand = createRNG(202603);
    const boxGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    const ribbonGeo = this._createGiftRibbonGeometry();

    const boxMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      metalness: 0.28,
      roughness: 0.36,
      envMapIntensity: 1.4
    });

    const ribbonMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f4da99'),
      emissive: new THREE.Color('#8a6826'),
      emissiveIntensity: 0.18,
      metalness: 0.92,
      roughness: 0.18,
      envMapIntensity: 2.2
    });

    this.giftBoxMesh = new THREE.InstancedMesh(boxGeo, boxMat, count);
    this.giftRibbonMesh = new THREE.InstancedMesh(ribbonGeo, ribbonMat, count);

    const luxuryWrapColors = [
      new THREE.Color('#0c4430'), // Velvet Emerald
      new THREE.Color('#151a24'), // Midnight Obsidian Satin
      new THREE.Color('#661824'), // Deep Bordeaux Velvet
      new THREE.Color('#d8bc7c'), // Champagne Matte Foil
      new THREE.Color('#195840')  // Imperial Pine
    ];

    for (let i = 0; i < count; i++) {
      let treePos;
      if (i < 10) {
        // First 10 gifts arranged artistically around the plush base skirt of the tree
        const a = (i / 10) * Math.PI * 2 + (rand() - 0.5) * 0.28;
        const r = 2.6 + rand() * 1.45;
        treePos = new THREE.Vector3(Math.cos(a) * r, -4.68 + rand() * 0.16, Math.sin(a) * r);
      } else {
        // Remaining gifts nestled onto boughs
        const anchor = this.anchors[(i * 4 + 2) % Math.max(1, this.anchors.length)];
        treePos = anchor
          ? anchor.position.clone().multiplyScalar(0.94).add(new THREE.Vector3(0, 0.05, 0))
          : new THREE.Vector3(Math.cos(i) * 2.0, (rand() - 0.5) * 5.0, Math.sin(i) * 2.0);
      }

      const scale = (i < 10 ? 1.25 + rand() * 0.55 : 0.76 + rand() * 0.42);
      this.giftBoxMesh.setColorAt(i, luxuryWrapColors[i % luxuryWrapColors.length]);

      this.giftItems.push({
        treePos,
        scale,
        rotY: rand() * Math.PI * 2,
        tiltZ: (rand() - 0.5) * 0.24,
        introDelay: 0.3 + rand() * 0.55,
        ...this._pickNebulaOrbit(rand, i, count)
      });
    }

    if (this.giftBoxMesh.instanceColor) {
      this.giftBoxMesh.instanceColor.needsUpdate = true;
    }

    this.group.add(this.giftBoxMesh);
    this.group.add(this.giftRibbonMesh);
  }

  update(elapsed, introTree, morph) {
    const m = smoothstep(0.0, 1.0, morph);

    // 1. Update Crystal Spheres & Caps
    for (let i = 0; i < this.sphereItems.length; i++) {
      const it = this.sphereItems[i];
      const reveal = easeOutCubic(clamp((introTree - it.introDelay) / (1.0 - it.introDelay), 0, 1));

      this._posA.copy(it.treePos);
      this._posA.y += Math.sin(elapsed * 1.4 + it.bobPhase) * 0.025;

      const nebAngle = it.nebAngle + elapsed * 0.08;
      this._posB.set(
        Math.cos(nebAngle) * it.nebRadius,
        it.nebY + Math.sin(elapsed * 0.9 + it.bobPhase) * 0.28,
        Math.sin(nebAngle) * it.nebRadius
      );

      this._dummy.position.lerpVectors(this._posA, this._posB, m);
      this._dummy.rotation.set(
        Math.sin(elapsed * 1.1 + it.bobPhase) * 0.08 * (1 + m * 3),
        elapsed * it.spinSpeed * 0.4,
        Math.cos(elapsed * 1.2 + it.bobPhase) * 0.08 * (1 + m * 3)
      );
      this._dummy.scale.setScalar(Math.max(0.0001, it.scale * reveal));
      this._dummy.updateMatrix();

      this.crystalMesh.setMatrixAt(i, this._dummy.matrix);
      this.capMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.crystalMesh.instanceMatrix.needsUpdate = true;
    this.capMesh.instanceMatrix.needsUpdate = true;

    // 2. Update 3D Snowflakes
    for (let i = 0; i < this.snowflakeItems.length; i++) {
      const it = this.snowflakeItems[i];
      const reveal = easeOutCubic(clamp((introTree - it.introDelay) / (1.0 - it.introDelay), 0, 1));

      this._posA.copy(it.treePos);
      this._posA.y += Math.sin(elapsed * 1.6 + it.bobPhase) * 0.035;

      const nebAngle = it.nebAngle + elapsed * 0.095;
      this._posB.set(
        Math.cos(nebAngle) * it.nebRadius,
        it.nebY + Math.cos(elapsed * 0.8 + it.bobPhase) * 0.35,
        Math.sin(nebAngle) * it.nebRadius
      );

      this._dummy.position.lerpVectors(this._posA, this._posB, m);
      // Face outward from tree center + gentle crystalline spin
      const faceAngle = Math.atan2(this._dummy.position.x, this._dummy.position.z);
      this._dummy.rotation.set(
        Math.sin(elapsed * 0.8 + it.bobPhase) * 0.25,
        faceAngle + elapsed * (0.45 + it.spinSpeed * 0.3),
        elapsed * 0.22 * m
      );
      this._dummy.scale.setScalar(Math.max(0.0001, it.scale * reveal));
      this._dummy.updateMatrix();

      this.snowflakeMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.snowflakeMesh.instanceMatrix.needsUpdate = true;

    // 3. Update Miniature Gift Boxes + Golden Ribbons
    for (let i = 0; i < this.giftItems.length; i++) {
      const it = this.giftItems[i];
      const reveal = easeOutCubic(clamp((introTree - it.introDelay) / (1.0 - it.introDelay), 0, 1));

      this._posA.copy(it.treePos);
      if (i >= 10) {
        this._posA.y += Math.sin(elapsed * 1.2 + it.bobPhase) * 0.022;
      }

      const nebAngle = it.nebAngle + elapsed * 0.07;
      this._posB.set(
        Math.cos(nebAngle) * it.nebRadius,
        it.nebY + Math.sin(elapsed * 0.75 + it.bobPhase) * 0.3,
        Math.sin(nebAngle) * it.nebRadius
      );

      this._dummy.position.lerpVectors(this._posA, this._posB, m);
      this._dummy.rotation.set(
        m * elapsed * it.spinSpeed * 0.5,
        it.rotY + m * elapsed * 0.35,
        lerp(it.tiltZ, elapsed * 0.28, m)
      );
      this._dummy.scale.setScalar(Math.max(0.0001, it.scale * reveal));
      this._dummy.updateMatrix();

      this.giftBoxMesh.setMatrixAt(i, this._dummy.matrix);
      this.giftRibbonMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.giftBoxMesh.instanceMatrix.needsUpdate = true;
    this.giftRibbonMesh.instanceMatrix.needsUpdate = true;
  }
}
