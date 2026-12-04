import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision';
import { clamp, lerp } from '../utils/easing.js';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

/**
 * Local MediaPipe Hand Gesture Recognition Engine
 * - Uses localized WASM (`./mediapipe/wasm`) and localized `.task` model (`./mediapipe/models/gesture_recognizer.task`)
 * - Zero overseas CDN calls at runtime
 * - Recognizes:
 *   1. Closed Fist (握拳) -> Converge to Christmas Tree
 *   2. Open Palm (张开手掌) -> Dissolve to Cosmic Nebula
 *   3. Palm Movement (移动手掌) -> Smoothly steer scene rotation & tilt
 *   4. Thumb + Index Pinch (拇指与食指捏合) -> Select & magnify floating photo
 */
export class HandGestureController {
  constructor({ videoEl, canvasEl, onGestureChange, onStatusChange }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.onGestureChange = onGestureChange;
    this.onStatusChange = onStatusChange;

    this.recognizer = null;
    this.stream = null;
    this.isRunning = false;
    this.lastVideoTime = -1;

    // Smoothed hand tracking state
    this.handPresent = false;
    this.smoothedX = 0; // Mirrored NDC [-1, +1]
    this.smoothedY = 0; // NDC [-1, +1]
    this.prevX = 0;
    this.prevY = 0;
    this.deltaX = 0;
    this.deltaY = 0;

    this.pinchRatio = 1.0;
    this.isPinching = false;
    this.pinchHoldFrames = 0;
    this.currentDiscreteGesture = 'none'; // 'fist' | 'palm' | 'pinch' | 'move' | 'none'
    this.fistFrames = 0;
    this.palmFrames = 0;
  }

  async _ensureModelLoaded() {
    if (this.recognizer) return;

    this._emitStatus('正在加载本地手势模型…');
    const baseUrl = import.meta.env.BASE_URL || './';
    const wasmRoot = `${baseUrl}mediapipe/wasm`.replace(/\/+/g, '/');
    const modelPath = `${baseUrl}mediapipe/models/gesture_recognizer.task`.replace(/\/+/g, '/');

    const vision = await FilesetResolver.forVisionTasks(wasmRoot);

    try {
      this.recognizer = await GestureRecognizer.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelPath,
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.52
      });
    } catch (gpuErr) {
      console.warn('MediaPipe GPU delegate fallback to CPU:', gpuErr);
      this.recognizer = await GestureRecognizer.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelPath,
          delegate: 'CPU'
        },
        runningMode: 'VIDEO',
        numHands: 1
      });
    }
  }

  async start() {
    if (this.isRunning) return true;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this._emitStatus('当前环境不支持摄像头，已启用鼠标/触控交互', true);
      return false;
    }

    try {
      await this._ensureModelLoaded();
      this._emitStatus('正在请求本地摄像头权限…');

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 }
        },
        audio: false
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      if (this.canvasEl) {
        this.canvasEl.width = this.videoEl.videoWidth || 320;
        this.canvasEl.height = this.videoEl.videoHeight || 240;
      }

      this.isRunning = true;
      this.lastVideoTime = -1;
      this._emitStatus('手势识别运行中 · 请在镜头前展示手掌');
      return true;
    } catch (err) {
      console.warn('Webcam initialization skipped or denied:', err);
      const reason =
        err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
          ? '摄像头权限未开启 · 已切换为鼠标/触控模式'
          : '未检测到可用摄像头 · 已切换为鼠标/触控模式';
      this._emitStatus(reason, true);
      this.stop(false);
      return false;
    }
  }

  stop(notify = true) {
    this.isRunning = false;
    this.handPresent = false;
    this.isPinching = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    if (this.ctx && this.canvasEl) {
      this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    }
    if (notify) {
      this._emitStatus('手势已关闭 · 鼠标/触控模式');
    }
  }

  _emitStatus(msg, isFallback = false) {
    if (this.onStatusChange) {
      this.onStatusChange(msg, isFallback);
    }
  }

  /**
   * Called once per animation frame from main loop
   */
  update() {
    if (!this.isRunning || !this.recognizer || !this.videoEl || this.videoEl.readyState < 2) {
      this.handPresent = false;
      this.deltaX *= 0.85;
      this.deltaY *= 0.85;
      return null;
    }

    const videoTime = this.videoEl.currentTime;
    if (videoTime !== this.lastVideoTime) {
      this.lastVideoTime = videoTime;
      const nowMs = performance.now();
      let result = null;
      try {
        result = this.recognizer.recognizeForVideo(this.videoEl, nowMs);
      } catch (_) {
        return null;
      }
      this._processResult(result);
    }

    return {
      handPresent: this.handPresent,
      ndcX: this.smoothedX,
      ndcY: this.smoothedY,
      deltaX: this.deltaX,
      deltaY: this.deltaY,
      isPinching: this.isPinching,
      gesture: this.currentDiscreteGesture
    };
  }

  _dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  _processResult(result) {
    if (this.ctx && this.canvasEl) {
      this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    }

    if (!result || !result.landmarks || result.landmarks.length === 0) {
      this.handPresent = false;
      this.fistFrames = 0;
      this.palmFrames = 0;
      this.pinchHoldFrames = 0;
      if (this.isPinching) {
        this.isPinching = false;
        if (this.onGestureChange) this.onGestureChange('pinch_end');
      }
      this.currentDiscreteGesture = 'none';
      this.deltaX *= 0.82;
      this.deltaY *= 0.82;
      return;
    }

    const lm = result.landmarks[0];
    const topCategory =
      result.gestures && result.gestures[0] && result.gestures[0][0]
        ? result.gestures[0][0]
        : { categoryName: 'None', score: 0 };

    // 1. Palm center in mirrored normalized device coordinates [-1, +1]
    const palmCenterX = (1.0 - lm[9].x) * 2.0 - 1.0;
    const palmCenterY = -(lm[9].y * 2.0 - 1.0);

    if (!this.handPresent) {
      this.smoothedX = palmCenterX;
      this.smoothedY = palmCenterY;
      this.prevX = palmCenterX;
      this.prevY = palmCenterY;
      this.handPresent = true;
    } else {
      this.prevX = this.smoothedX;
      this.prevY = this.smoothedY;
      this.smoothedX = lerp(this.smoothedX, palmCenterX, 0.28);
      this.smoothedY = lerp(this.smoothedY, palmCenterY, 0.28);
    }

    this.deltaX = clamp(this.smoothedX - this.prevX, -0.15, 0.15);
    this.deltaY = clamp(this.smoothedY - this.prevY, -0.15, 0.15);

    // 2. Palm reference scale (wrist 0 to middle MCP 9)
    const palmScale = Math.max(0.04, this._dist2D(lm[0], lm[9]));

    // Check extension ratios of fingers (tip distance to wrist / MCP distance to wrist)
    const middleExt = this._dist2D(lm[12], lm[0]) / palmScale;
    const ringExt = this._dist2D(lm[16], lm[0]) / palmScale;
    const pinkyExt = this._dist2D(lm[20], lm[0]) / palmScale;
    const indexExt = this._dist2D(lm[8], lm[0]) / palmScale;

    const curledCount =
      (indexExt < 1.25 ? 1 : 0) +
      (middleExt < 1.25 ? 1 : 0) +
      (ringExt < 1.22 ? 1 : 0) +
      (pinkyExt < 1.18 ? 1 : 0);

    const extendedOtherFingers =
      (middleExt > 1.42 ? 1 : 0) +
      (ringExt > 1.35 ? 1 : 0) +
      (pinkyExt > 1.28 ? 1 : 0);

    // 3. Thumb (4) + Index (8) Pinch Detection with hysteresis & Fist disambiguation
    const rawPinch = this._dist2D(lm[4], lm[8]) / palmScale;
    this.pinchRatio = lerp(this.pinchRatio, rawPinch, 0.45);

    // Only allow pinch entry when NOT making a closed 4-finger fist!
    const isFullFistShape = curledCount >= 4 && topCategory.categoryName === 'Closed_Fist';

    if (!this.isPinching) {
      if (this.pinchRatio < 0.36 && !isFullFistShape && extendedOtherFingers >= 1) {
        this.pinchHoldFrames++;
        if (this.pinchHoldFrames >= 3) {
          this.isPinching = true;
          this.currentDiscreteGesture = 'pinch';
          if (this.onGestureChange) {
            // Use midpoint of thumb+index in mirrored NDC for accurate photo selection!
            const pinchNdcX = (1.0 - (lm[4].x + lm[8].x) * 0.5) * 2.0 - 1.0;
            const pinchNdcY = -(((lm[4].y + lm[8].y) * 0.5) * 2.0 - 1.0);
            this.onGestureChange('pinch_start', { ndcX: pinchNdcX, ndcY: pinchNdcY });
          }
        }
      } else {
        this.pinchHoldFrames = 0;
      }
    } else if (this.pinchRatio > 0.52) {
      this.isPinching = false;
      this.pinchHoldFrames = 0;
      if (this.onGestureChange) {
        this.onGestureChange('pinch_end');
      }
    }

    // 4. Closed Fist (握拳 -> Tree) vs Open Palm (张开手掌 -> Nebula)
    if (!this.isPinching) {
      const fistDetected =
        (topCategory.categoryName === 'Closed_Fist' && topCategory.score > 0.5) ||
        curledCount >= 4;

      const palmDetected =
        (topCategory.categoryName === 'Open_Palm' && topCategory.score > 0.48) ||
        (extendedOtherFingers === 3 && indexExt > 1.48 && this.pinchRatio > 0.58);

      if (fistDetected) {
        this.fistFrames++;
        this.palmFrames = 0;
        if (this.fistFrames === 4) {
          this.currentDiscreteGesture = 'fist';
          if (this.onGestureChange) this.onGestureChange('fist');
        }
      } else if (palmDetected) {
        this.palmFrames++;
        this.fistFrames = 0;
        if (this.palmFrames === 4) {
          this.currentDiscreteGesture = 'palm';
          if (this.onGestureChange) this.onGestureChange('palm');
        }
      } else {
        this.fistFrames = Math.max(0, this.fistFrames - 1);
        this.palmFrames = Math.max(0, this.palmFrames - 1);
        if (Math.hypot(this.deltaX, this.deltaY) > 0.006) {
          this.currentDiscreteGesture = 'move';
        }
      }
    } else {
      this.currentDiscreteGesture = 'pinch';
    }

    // 5. Render Champagne-Gold Hand Skeleton Overlay in Local Preview Dock
    this._drawHandSkeleton(lm);
  }

  _drawHandSkeleton(lm) {
    if (!this.ctx || !this.canvasEl) return;
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;

    ctx.save();
    ctx.strokeStyle = this.isPinching ? 'rgba(255, 248, 214, 0.95)' : 'rgba(235, 208, 148, 0.72)';
    ctx.lineWidth = 2.0;

    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.beginPath();
      ctx.moveTo(lm[a].x * w, lm[a].y * h);
      ctx.lineTo(lm[b].x * w, lm[b].y * h);
      ctx.stroke();
    }

    for (let i = 0; i < lm.length; i++) {
      const isPinchTip = i === 4 || i === 8;
      ctx.beginPath();
      ctx.arc(lm[i].x * w, lm[i].y * h, isPinchTip ? 4.2 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = isPinchTip && this.isPinching ? '#ffffff' : '#f5dca0';
      ctx.fill();
    }

    if (this.isPinching) {
      const mx = ((lm[4].x + lm[8].x) * 0.5) * w;
      const my = ((lm[4].y + lm[8].y) * 0.5) * h;
      ctx.beginPath();
      ctx.arc(mx, my, 10, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 242, 196, 0.92)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }
}
