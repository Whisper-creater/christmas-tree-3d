import './styles/main.css';
import * as THREE from 'three';

import { clamp, damp, smootherstep, smoothstep } from './utils/easing.js';
import { CosmicEnvironment, createLuxuryEnvMap } from './scene/CosmicEnvironment.js';
import { ChristmasTreeSystem } from './scene/ChristmasTreeSystem.js';
import { ApexStarSystem } from './scene/ApexStarSystem.js';
import { OrnamentsSystem } from './scene/OrnamentsSystem.js';
import { SnowAndDustSystem } from './scene/SnowAndDustSystem.js';
import { PhotoGallerySystem } from './scene/PhotoGallerySystem.js';
import { PostProcessingPipeline } from './scene/PostProcessing.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { HandGestureController } from './vision/HandGestureController.js';

class CelestialChristmasApp {
  constructor() {
    this.container = document.getElementById('canvas-container');
    this.isMobile = window.matchMedia('(max-width: 820px)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 1);

    // Core states
    this.hasEntered = false;
    this.introTime = 0; // Seconds since intro started
    this.starChimePlayed = false;
    this.greetingRevealed = false;

    // Morph state: 0.0 = Sculptural Christmas Tree, 1.0 = Vast Cosmic Nebula
    this.targetMorph = 0.0;
    this.currentMorph = 0.0;

    // Scene orbital rotation & camera rig
    this.rotY = 0;
    this.rotVelocity = 0.13;
    this.baseAutoSpin = 0.13;

    this.targetCamDist = this.isMobile ? 18.2 : 15.0;
    this.currentCamDist = this.targetCamDist + 2.8;
    this.targetCamElevation = 0.85;
    this.currentCamElevation = 0.85;

    // Pointer / Touch interaction state
    this.isDragging = false;
    this.pointerDownPos = new THREE.Vector2();
    this.lastPointerPos = new THREE.Vector2();
    this.pointerNDC = new THREE.Vector2(99, 99);
    this.pointerHoverCard = -1;
    this.activePointers = new Map();
    this.lastPinchSpread = 0;

    // 3D Hand cursor projection helpers
    this.handWorldPos = new THREE.Vector3(0, 999, 0);
    this.handActiveBlend = 0;
    this._handRay = new THREE.Raycaster();
    this._handPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this._handNdcVec = new THREE.Vector2();

    this.toastTimer = null;

    this._initThree();
    this._initSubsystems();
    this._initAudioAndVision();
    this._bindEvents();

    this.clock = new THREE.Clock();
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _initThree() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      powerPreference: 'high-performance',
      antialias: false,
      stencil: false,
      depth: true,
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020307);

    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 260);
    this.camera.position.set(0, 0.8, this.currentCamDist);
    this.camera.lookAt(0, 0.25, 0);

    // Procedural luxury reflections for crystal baubles, golden ribbon, star & photo frames
    this.envTexture = createLuxuryEnvMap(this.renderer);
    this.scene.environment = this.envTexture;

    // Restrained cinematic three-point lighting
    const ambient = new THREE.AmbientLight(0xfff3dc, 0.52);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffe6b3, 1.45);
    keyLight.position.set(6, 10, 8);
    this.scene.add(keyLight);

    const emeraldRim = new THREE.DirectionalLight(0x2ca87a, 0.65);
    emeraldRim.position.set(-8, 3, -7);
    this.scene.add(emeraldRim);
  }

  _initSubsystems() {
    // Rotating centerpiece stage (Tree + Ribbon + Ornaments + Star + Photo Orbital Anchors)
    this.stageGroup = new THREE.Group();
    this.stageGroup.position.y = -0.32;
    this.scene.add(this.stageGroup);

    this.cosmicEnv = new CosmicEnvironment(this.isMobile);
    this.scene.add(this.cosmicEnv.group);

    this.treeSystem = new ChristmasTreeSystem(this.isMobile);
    this.stageGroup.add(this.treeSystem.group);

    this.ornamentsSystem = new OrnamentsSystem(this.treeSystem.ornamentAnchors);
    this.stageGroup.add(this.ornamentsSystem.group);

    this.apexStar = new ApexStarSystem();
    this.stageGroup.add(this.apexStar.group);

    this.photoGallery = new PhotoGallerySystem(this.scene, this.camera);
    this.stageGroup.add(this.photoGallery.orbitalGroup);

    this.snowAndDust = new SnowAndDustSystem(this.isMobile);
    this.scene.add(this.snowAndDust.group);

    this.postProcessing = new PostProcessingPipeline(this.renderer, this.scene, this.camera, this.isMobile);
  }

  _initAudioAndVision() {
    this.soundEngine = new SoundEngine();

    this.gestureController = new HandGestureController({
      videoEl: document.getElementById('webcam-video'),
      canvasEl: document.getElementById('webcam-overlay'),
      onGestureChange: (gesture, payload) => this._handleGestureAction(gesture, payload),
      onStatusChange: (msg, isFallback) => this._updateCameraStatusUI(msg, isFallback)
    });
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._onResize());

    // Entry Veil buttons
    const btnEnterGesture = document.getElementById('btn-enter-gesture');
    const btnEnterPointer = document.getElementById('btn-enter-pointer');

    btnEnterGesture?.addEventListener('click', async () => {
      this._enterExperience();
      await this._toggleCamera(true);
    });

    btnEnterPointer?.addEventListener('click', () => {
      this._enterExperience();
      this._updateCameraStatusUI('鼠标 / 触控交互模式 · 可随时开启手势', true);
    });

    // Top HUD controls
    document.getElementById('btn-toggle-morph')?.addEventListener('click', () => {
      this.setMorphMode(this.targetMorph < 0.5 ? 1.0 : 0.0);
    });

    document.getElementById('btn-toggle-audio')?.addEventListener('click', () => {
      const playing = this.soundEngine.toggleMute();
      const label = document.getElementById('label-audio');
      if (label) label.textContent = playing ? '♪ 音乐：开' : '♪ 音乐：静音';
    });

    document.getElementById('btn-toggle-camera')?.addEventListener('click', async () => {
      await this._toggleCamera(!this.gestureController.isRunning);
    });

    document.getElementById('btn-snapshot')?.addEventListener('click', () => {
      this.captureSnapshot();
    });

    document.getElementById('btn-replay-intro')?.addEventListener('click', () => {
      this.replayIntro();
    });

    document.getElementById('btn-minimize-cam')?.addEventListener('click', () => {
      const dock = document.getElementById('camera-dock');
      const btn = document.getElementById('btn-minimize-cam');
      if (dock) {
        const collapsed = dock.classList.toggle('is-collapsed');
        if (btn) btn.textContent = collapsed ? '□' : '—';
      }
    });

    document.getElementById('btn-close-photo')?.addEventListener('click', () => {
      this._closeFocusedPhoto();
    });

    // Personal Photo Upload
    document.getElementById('input-photos')?.addEventListener('change', async (e) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        try {
          const count = await this.photoGallery.addUploadedPhotos(files);
          this._showToast(`已将 ${count} 张珍藏照片挂上圣诞星树 · 捏合或点击相框可放大欣赏`);
          this.soundEngine.playSparkleChime(true);
        } catch (err) {
          console.error(err);
          this._showToast('部分图片解析失败，请尝试 JPG / PNG / WebP 格式');
        }
        e.target.value = '';
      }
    });

    // Custom Background Music Upload
    document.getElementById('input-music')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        try {
          await this.soundEngine.loadCustomAudioFile(file);
          const label = document.getElementById('label-audio');
          if (label) label.textContent = '♪ 自定义音乐';
          this._showToast(`正在播放：${file.name.replace(/\.[^/.]+$/, '')}`);
        } catch (err) {
          console.error(err);
          this._showToast('音频加载失败，请尝试常见 MP3 / WAV / M4A 文件');
        }
        e.target.value = '';
      }
    });

    // Drag-and-drop convenience for photos or music
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      const files = Array.from(e.dataTransfer.files);
      const imgFiles = files.filter((f) => f.type.startsWith('image/'));
      const audioFile = files.find((f) => f.type.startsWith('audio/'));

      if (imgFiles.length > 0) {
        const count = await this.photoGallery.addUploadedPhotos(imgFiles);
        this._showToast(`已导入 ${count} 张照片至圣诞星树`);
      }
      if (audioFile) {
        await this.soundEngine.loadCustomAudioFile(audioFile);
        const label = document.getElementById('label-audio');
        if (label) label.textContent = '♪ 自定义音乐';
        this._showToast(`正在播放背景音乐：${audioFile.name}`);
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (!this.hasEntered) return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.setMorphMode(this.targetMorph < 0.5 ? 1.0 : 0.0);
      } else if (e.code === 'Escape') {
        this._closeFocusedPhoto();
      }
    });

    // Pointer & Multi-Touch Fallback Controls on Canvas
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.pointerDownPos.set(e.clientX, e.clientY);
        this.lastPointerPos.set(e.clientX, e.clientY);
      } else if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.lastPinchSpread = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    });

    window.addEventListener('pointermove', (e) => {
      // Update NDC for hover highlight
      this.pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;

      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const spread = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchSpread > 0) {
          const delta = this.lastPinchSpread - spread;
          this.targetCamDist = clamp(this.targetCamDist + delta * 0.035, 8.2, 22.0);
        }
        this.lastPinchSpread = spread;
        return;
      }

      if (!this.isDragging) {
        if (this.hasEntered && this.introTime > 4.0) {
          this.pointerHoverCard = this.photoGallery.pickCardAtNDC(this.pointerNDC);
          this.container.style.cursor = this.pointerHoverCard >= 0 ? 'pointer' : 'grab';
        }
        return;
      }

      const dx = e.clientX - this.lastPointerPos.x;
      const dy = e.clientY - this.lastPointerPos.y;
      this.lastPointerPos.set(e.clientX, e.clientY);

      this.rotVelocity = -dx * 0.0065 * 60;
      this.rotY -= dx * 0.0055;
      this.targetCamElevation = clamp(this.targetCamElevation + dy * 0.012, -2.2, 4.2);
    });

    const endPointer = (e) => {
      if (this.activePointers.size === 1 && this.isDragging) {
        const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
        if (moveDist < 7 && this.hasEntered && this.introTime > 3.0) {
          this._handleCanvasClick(e);
        }
      }
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size === 0) {
        this.isDragging = false;
        this.lastPinchSpread = 0;
      }
    };

    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    dom.addEventListener('dblclick', () => {
      if (!this.hasEntered) return;
      this.setMorphMode(this.targetMorph < 0.5 ? 1.0 : 0.0);
    });

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.targetCamDist = clamp(this.targetCamDist + e.deltaY * 0.008, 8.2, 22.0);
      },
      { passive: false }
    );
  }

  _enterExperience() {
    if (this.hasEntered) return;
    this.hasEntered = true;

    document.getElementById('intro-veil')?.classList.add('is-dismissed');
    document.getElementById('hud-top')?.classList.remove('hud-hidden');
    document.getElementById('hud-bottom')?.classList.remove('hud-hidden');

    this.soundEngine.start();
    this.replayIntro();
  }

  captureSnapshot() {
    const elapsed = this.clock.elapsedTime;
    const spotlightAmt = this.photoGallery.getSpotlightAmount();
    this.postProcessing.render(elapsed, spotlightAmt);

    const glCanvas = this.renderer.domElement;
    const out = document.createElement('canvas');
    out.width = glCanvas.width;
    out.height = glCanvas.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(glCanvas, 0, 0);

    if (this.greetingRevealed && spotlightAmt < 0.2) {
      const scale = out.width / Math.max(320, window.innerWidth);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `${Math.round(64 * scale)}px "Great Vibes", cursive, serif`;
      ctx.fillStyle = '#f5dea3';
      ctx.shadowColor = 'rgba(235, 198, 120, 0.45)';
      ctx.shadowBlur = 22 * scale;
      ctx.fillText('Merry Christmas', out.width / 2, out.height - 132 * scale);

      ctx.shadowBlur = 0;
      ctx.font = `${Math.round(11 * scale)}px "Cinzel", serif`;
      ctx.fillStyle = 'rgba(246, 232, 198, 0.78)';
      ctx.fillText('NOËL CÉLESTE  ·  MAY STARLIGHT & WARMTH EMBRACE YOUR WINTER', out.width / 2, out.height - 96 * scale);
      ctx.restore();
    }

    const url = out.toDataURL('image/png');
    const link = document.createElement('a');
    const modeTag = this.currentMorph > 0.5 ? 'Nebula' : 'Tree';
    link.download = `Noel-Celeste-${modeTag}.png`;
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    this._showToast('已保存当前 3D 圣诞画面纪念海报');
  }

  replayIntro() {
    this.introTime = 0;
    this.starChimePlayed = false;
    this.greetingRevealed = false;
    this.targetMorph = 0.0;
    this.currentMorph = 0.0;
    this._closeFocusedPhoto();
    this._syncMorphButtonUI();

    const greeting = document.getElementById('hero-greeting');
    greeting?.classList.remove('is-visible', 'is-dimmed');

    this.currentCamDist = (this.isMobile ? 18.2 : 15.0) + 3.0;
    this._setStatusText('星光自深空浮现…');
  }

  async _toggleCamera(enable) {
    const camBtn = document.getElementById('btn-toggle-camera');
    const camLabel = document.getElementById('label-camera');
    const dock = document.getElementById('camera-dock');
    const miniBtn = document.getElementById('btn-minimize-cam');

    if (enable) {
      if (camLabel) camLabel.textContent = '手势：连接中…';
      const ok = await this.gestureController.start();
      if (ok) {
        camBtn?.classList.add('is-active');
        if (camLabel) camLabel.textContent = '✦ 手势：开启';
        dock?.classList.remove('is-collapsed');
        if (miniBtn) miniBtn.textContent = '—';
        this._showToast('实时手势已启动：握拳聚树 · 张掌化星云 · 移动旋转 · 捏合放大照片');
      } else {
        camBtn?.classList.remove('is-active');
        if (camLabel) camLabel.textContent = '手势：不可用';
        dock?.classList.add('is-collapsed');
        this._showToast('未能开启摄像头，已自动启用鼠标与触屏交互模式');
      }
    } else {
      this.gestureController.stop(true);
      camBtn?.classList.remove('is-active');
      if (camLabel) camLabel.textContent = '手势：已关闭';
      dock?.classList.add('is-collapsed');
      if (miniBtn) miniBtn.textContent = '□';
    }
  }

  _updateCameraStatusUI(msg) {
    const readout = document.getElementById('gesture-readout');
    if (readout) readout.textContent = msg;
  }

  _handleGestureAction(gesture, payload) {
    this._highlightGestureChip(gesture);

    if (gesture === 'fist') {
      this._closeFocusedPhoto();
      if (this.targetMorph > 0.5) {
        this.setMorphMode(0.0, '✊ 握拳：星尘重新汇聚为圣诞树');
      }
      this._updateCameraStatusUI('识别手势：✊ 握拳（凝聚圣诞树）');
    } else if (gesture === 'palm') {
      this._closeFocusedPhoto();
      if (this.targetMorph < 0.5) {
        this.setMorphMode(1.0, '🖐 张开手掌：圣诞树化为浩瀚星云');
      }
      this._updateCameraStatusUI('识别手势：🖐 张开手掌（浩瀚星云）');
    } else if (gesture === 'pinch_start') {
      const ndcX = payload ? payload.ndcX : 0;
      const ndcY = payload ? payload.ndcY : 0;
      const targetIdx = this.photoGallery.findNearestVisibleCardToNDC(ndcX, ndcY);
      if (targetIdx >= 0) {
        this._openFocusedPhoto(targetIdx, '松开拇指与食指即可放回照片');
        this.soundEngine.playSparkleChime(true);
      }
      this._updateCameraStatusUI('识别手势：🤏 捏合（放大悬浮照片）');
    } else if (gesture === 'pinch_end') {
      this._closeFocusedPhoto();
      this._updateCameraStatusUI('手势识别运行中 · 请展示手势');
    }
  }

  _highlightGestureChip(gesture) {
    const mapKey = gesture.startsWith('pinch') ? 'pinch' : gesture;
    document.querySelectorAll('.gesture-chip').forEach((chip) => {
      chip.classList.toggle('is-triggered', chip.getAttribute('data-gesture') === mapKey);
    });
  }

  setMorphMode(target, toastText = null) {
    const next = target > 0.5 ? 1.0 : 0.0;
    if (Math.abs(this.targetMorph - next) < 0.01) return;
    this.targetMorph = next;
    this._syncMorphButtonUI();
    this.soundEngine.playSparkleChime(next > 0.5);

    if (toastText) {
      this._showToast(toastText);
    }
    this._setStatusText(next > 0.5 ? '形态：浩瀚星云 · 握拳或空格键凝聚星树' : '形态：流金圣诞树 · 张掌或空格键散作星云');
  }

  _syncMorphButtonUI() {
    const label = document.getElementById('label-morph-mode');
    const btn = document.getElementById('btn-toggle-morph');
    if (label) {
      label.textContent = this.targetMorph > 0.5 ? '凝聚圣诞树' : '散作星云';
    }
    btn?.classList.toggle('is-active', this.targetMorph > 0.5);
  }

  _handleCanvasClick(e) {
    this.pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;

    const hitIdx = this.photoGallery.pickCardAtNDC(this.pointerNDC);
    if (this.photoGallery.focusedIndex >= 0) {
      if (hitIdx === this.photoGallery.focusedIndex || hitIdx === -1) {
        this._closeFocusedPhoto();
      } else {
        this._openFocusedPhoto(hitIdx, '点击空白处或按 Esc 返回星树');
        this.soundEngine.playSparkleChime(true);
      }
    } else if (hitIdx >= 0) {
      this._openFocusedPhoto(hitIdx, '点击空白处或按 Esc 返回星树');
      this.soundEngine.playSparkleChime(true);
    }
  }

  _openFocusedPhoto(index, hintText) {
    const card = this.photoGallery.focusCard(index);
    if (!card) return;

    const bar = document.getElementById('photo-spotlight-bar');
    const titleEl = document.getElementById('photo-spotlight-title');
    const hintEl = document.getElementById('photo-spotlight-hint');
    const greeting = document.getElementById('hero-greeting');

    if (titleEl) titleEl.textContent = card.title;
    if (hintEl && hintText) hintEl.textContent = hintText;
    bar?.classList.add('is-active');
    greeting?.classList.add('is-dimmed');
  }

  _closeFocusedPhoto() {
    if (this.photoGallery.focusedIndex === -1) return;
    this.photoGallery.clearFocus();
    document.getElementById('photo-spotlight-bar')?.classList.remove('is-active');
    if (this.greetingRevealed) {
      document.getElementById('hero-greeting')?.classList.remove('is-dimmed');
    }
  }

  _setStatusText(text) {
    const el = document.getElementById('status-badge');
    if (el) el.textContent = text;
  }

  _showToast(message) {
    const toast = document.getElementById('toast-message');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 3200);
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.isMobile = w < 820;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.postProcessing.setSize(w, h, dpr);

    this.cosmicEnv.uniforms.uPixelRatio.value = dpr;
    this.treeSystem.uniforms.uPixelRatio.value = dpr;
    this.apexStar.uniforms.uPixelRatio.value = dpr;
    this.snowAndDust.uniforms.uPixelRatio.value = dpr;
  }

  _animate() {
    requestAnimationFrame(this._animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // =========================================================
    // 1. Choreographed 4-Act Cinematic Intro Sequence
    // =========================================================
    let introStarlight = 0.45;
    let introTree = 0.0;
    let ribbonReveal = 0.0;
    let ascentProgress = 0.0;
    let starReveal = 0.0;
    let volumetricIntensity = 0.0;

    if (!this.hasEntered) {
      // Gentle pre-entry cosmic starlight behind the glass veil
      introStarlight = smoothstep(0.0, 2.2, elapsed) * 0.85;
    } else {
      this.introTime += dt;
      const t = this.introTime;

      // Act I (0.0s – 1.8s): Starlight emerges from deep cosmos darkness
      introStarlight = smootherstep(0.0, 1.8, t);

      // Act II (0.9s – 4.9s): Tens of thousands of particles stream in from all directions to form the tree
      introTree = smootherstep(0.9, 4.9, t);
      ribbonReveal = smootherstep(1.8, 5.1, t);

      if (t > 1.0 && t < 4.7) {
        this._setStatusText('流光粒子正从四面八方汇聚成星树…');
      }

      // Act III (4.6s – 6.4s): Final golden beam ascends to treetop & condenses into the Golden Star
      ascentProgress = clamp((t - 4.55) / 1.45, 0.0, 1.25);
      starReveal = smootherstep(5.75, 6.75, t);
      volumetricIntensity = smootherstep(5.85, 7.2, t);

      if (t >= 5.75 && !this.starChimePlayed) {
        this.starChimePlayed = true;
        this.soundEngine.playSparkleChime(true);
        this._setStatusText('金芒登顶凝星 · Merry Christmas');
      }

      // Act IV (6.3s+): Elegantly reveal "Merry Christmas" typography
      if (t >= 6.35 && !this.greetingRevealed) {
        this.greetingRevealed = true;
        document.getElementById('hero-greeting')?.classList.add('is-visible');
      }
    }

    // =========================================================
    // 2. Hand Gesture Tracking & Smooth Camera / Rotation Control
    // =========================================================
    const handState = this.gestureController.update();
    let handNDCForGallery = null;

    if (handState && handState.handPresent) {
      this.handActiveBlend = damp(this.handActiveBlend, 1.0, 8.0, dt);
      handNDCForGallery = { x: handState.ndcX, y: handState.ndcY };

      // Move palm -> Smoothly control scene rotation direction & gentle vertical camera parallax
      if (!handState.isPinching) {
        const steerTorque = -handState.deltaX * 26.0 - handState.ndcX * 0.55;
        this.rotVelocity = damp(this.rotVelocity, steerTorque, 5.5, dt);
        this.targetCamElevation = damp(this.targetCamElevation, 0.75 + handState.ndcY * 1.65, 3.5, dt);

        if (Math.abs(handState.deltaX) > 0.008 || Math.abs(handState.ndcX) > 0.35) {
          this._highlightGestureChip('move');
        }
      }

      // Project hand NDC onto a camera-facing plane near z=0 for 3D particle interaction
      this._handNdcVec.set(handState.ndcX, handState.ndcY);
      this._handRay.setFromCamera(this._handNdcVec, this.camera);
      this._handPlane.setFromNormalAndCoplanarPoint(
        this.camera.getWorldDirection(new THREE.Vector3()).negate(),
        new THREE.Vector3(0, 0.2, 0)
      );
      this._handRay.ray.intersectPlane(this._handPlane, this.handWorldPos);
    } else {
      this.handActiveBlend = damp(this.handActiveBlend, 0.0, 5.0, dt);
      if (!this.isDragging) {
        // Decay smoothly back to serene slow auto-rotation ("圣诞树缓慢旋转")
        const spotlightSlowdown = this.photoGallery.focusedIndex >= 0 ? 0.015 : this.baseAutoSpin;
        this.rotVelocity = damp(this.rotVelocity, spotlightSlowdown, 2.4, dt);
      }
    }

    // Smoothly damp Tree <-> Nebula morph
    this.currentMorph = damp(this.currentMorph, this.targetMorph, 3.2, dt);

    // Advance stage rotation
    this.rotY += this.rotVelocity * dt;
    this.stageGroup.rotation.y = this.rotY;

    // Smooth camera dolly & parallax
    const nebulaZoomOut = this.currentMorph * 2.4;
    this.currentCamDist = damp(this.currentCamDist, this.targetCamDist + nebulaZoomOut, 3.6, dt);
    this.currentCamElevation = damp(this.currentCamElevation, this.targetCamElevation, 3.6, dt);

    this.camera.position.set(0, this.currentCamElevation, this.currentCamDist);
    this.camera.lookAt(0, 0.38, 0);

    // =========================================================
    // 3. Update All Visual & Audio-Reactive Subsystems
    // =========================================================
    const audioPulse = this.soundEngine.getAudioPulse();

    this.cosmicEnv.update(elapsed, introStarlight, this.currentMorph);

    this.treeSystem.update(elapsed, {
      introTree,
      ribbonReveal,
      volumetricIntensity,
      morph: this.currentMorph,
      audioPulse,
      handWorld: this.handWorldPos,
      handActive: this.handActiveBlend
    });

    this.ornamentsSystem.update(elapsed, introTree, this.currentMorph);

    this.apexStar.update(elapsed, {
      ascentProgress,
      starReveal,
      morph: this.currentMorph,
      audioPulse
    });

    this.photoGallery.update(
      dt,
      elapsed,
      introTree,
      this.currentMorph,
      this.pointerHoverCard,
      handNDCForGallery
    );

    this.snowAndDust.update(
      elapsed,
      introStarlight,
      this.currentMorph,
      this.handWorldPos,
      this.handActiveBlend,
      Boolean(handState && handState.isPinching)
    );

    // Render with HDR HalfFloat Bloom & Depth-of-Field Bokeh
    const spotlightAmt = this.photoGallery.getSpotlightAmount();
    this.postProcessing.render(elapsed, spotlightAmt);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__celestialApp = new CelestialChristmasApp();
});
