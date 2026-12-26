import { CONFIG } from './config.js';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function withTimeout(promise, ms, label) {
  let timerId = null;
  const timeout = new Promise((_, reject) => {
    timerId = setTimeout(() => reject(new Error(`Timeout after ${ms}ms (${label})`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timerId !== null) clearTimeout(timerId);
  });
}

export class HandTracker {
  constructor(videoEl, overlayCanvas) {
    this.videoEl = videoEl;
    this.overlayCanvas = overlayCanvas;
    this.ctx = overlayCanvas ? overlayCanvas.getContext('2d') : null;

    this.landmarker = null;
    this.stream = null;
    this.mode = 'idle'; // 'idle' | 'initializing' | 'camera' | 'fallback'
    this.fallbackReason = '';
    this.accentColor = CONFIG.palettes.champagne.uiAccent;

    this.lastVideoTime = -1;
    this.lastTimestamp = 0;
    this.lastDetectTime = 0;

    // Debounce & EMA smoothing state
    this.candidateGesture = 'NONE';
    this.candidateFrames = 0;
    this.committedGesture = 'NONE';
    this.missingFrames = 0;

    this.emaPalmX = 0.5;
    this.emaPalmY = 0.5;
    this.emaPointerX = 0.5;
    this.emaPointerY = 0.5;
    this.emaPinchRatio = 0.45;
    this.hasInitializedEma = false;

    this.emaOrbX = 0.5;
    this.emaOrbY = 0.5;
    this.emaOrbSpan = 0.25;
    this.hasOrbEma = false;

    this.state = {
      mode: 'idle',
      hasHand: false,
      handCount: 0,
      gesture: 'NONE', // 'NONE' | 'FIST' | 'OPEN_PALM' | 'PINCH' | 'POINTING' | 'GRAVITY_ORB' | 'TRACKING'
      palmX: 0.5,
      palmY: 0.5,
      pointerX: 0.5,
      pointerY: 0.5,
      pinchRatio: 0.45,
      morphCommand: null, // 0 | 1 | null
      orbActive: false,
      orbX: 0.5,
      orbY: 0.5,
      orbSpan: 0.25,
      orbSpreadBurst: false,
    };
  }

  setAccentColor(color) {
    this.accentColor = color;
  }

  async start() {
    if (this.mode === 'initializing' || this.mode === 'camera') {
      return { mode: this.mode, reason: this.fallbackReason };
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      return this.#enterFallback('no-media-devices');
    }

    this.mode = 'initializing';
    this.state.mode = 'initializing';

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          facingMode: 'user',
          frameRate: { ideal: 30 },
        },
        audio: false,
      });

      this.videoEl.srcObject = this.stream;
      await this.#waitForVideoReady();

      this.landmarker = await this.#createLandmarker();
      this.mode = 'camera';
      this.state.mode = 'camera';
      this.fallbackReason = '';
      return { mode: 'camera', reason: '' };
    } catch (err) {
      this.stopStream();
      const reason = err?.name === 'NotAllowedError' ? 'permission-denied' : 'camera-unavailable';
      return this.#enterFallback(reason);
    }
  }

  async #waitForVideoReady() {
    if (this.videoEl.readyState >= 2) {
      await withTimeout(this.videoEl.play(), CONFIG.mediapipe.videoTimeoutMs, 'video-play');
      return;
    }
    const readyPromise = new Promise((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = (e) => {
        cleanup();
        reject(e);
      };
      const cleanup = () => {
        this.videoEl.removeEventListener('loadeddata', onLoaded);
        this.videoEl.removeEventListener('error', onError);
      };
      this.videoEl.addEventListener('loadeddata', onLoaded, { once: true });
      this.videoEl.addEventListener('error', onError, { once: true });
    });
    await withTimeout(readyPromise, CONFIG.mediapipe.videoTimeoutMs, 'video-ready');
    await withTimeout(this.videoEl.play(), CONFIG.mediapipe.videoTimeoutMs, 'video-play');
  }

  async #createLandmarker() {
    const { FilesetResolver, HandLandmarker } = await withTimeout(
      import('@mediapipe/tasks-vision'),
      CONFIG.mediapipe.initTimeoutMs,
      'mediapipe-module'
    );

    let vision;
    try {
      vision = await withTimeout(
        FilesetResolver.forVisionTasks(CONFIG.mediapipe.wasmLocalPath),
        CONFIG.mediapipe.initTimeoutMs,
        'wasm-local'
      );
    } catch {
      vision = await withTimeout(
        FilesetResolver.forVisionTasks(CONFIG.mediapipe.wasmFallbackUrl),
        CONFIG.mediapipe.initTimeoutMs,
        'wasm-fallback'
      );
    }

    const primaryDelegate = CONFIG.mediapipe.delegate === 'GPU' ? 'GPU' : 'CPU';
    const secondaryDelegate = primaryDelegate === 'CPU' ? 'GPU' : 'CPU';
    const attempts = [
      { modelAssetPath: CONFIG.mediapipe.modelLocalPath, delegate: primaryDelegate },
      { modelAssetPath: CONFIG.mediapipe.modelLocalPath, delegate: secondaryDelegate },
      { modelAssetPath: CONFIG.mediapipe.modelFallbackUrl, delegate: primaryDelegate },
      { modelAssetPath: CONFIG.mediapipe.modelFallbackUrl, delegate: secondaryDelegate },
    ];

    let lastErr = null;
    for (const attempt of attempts) {
      try {
        return await withTimeout(
          HandLandmarker.createFromOptions(vision, {
            baseOptions: attempt,
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.6,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          }),
          CONFIG.mediapipe.initTimeoutMs,
          `landmarker-${attempt.delegate}`
        );
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Unable to initialize HandLandmarker');
  }

  #enterFallback(reason) {
    this.mode = 'fallback';
    this.fallbackReason = reason;
    this.state.mode = 'fallback';
    this.state.hasHand = false;
    this.state.handCount = 0;
    this.state.gesture = 'NONE';
    this.state.morphCommand = null;
    this.state.orbActive = false;
    this.state.orbSpreadBurst = false;
    this.#clearOverlay();
    return { mode: 'fallback', reason };
  }

  #computePalmCenter(lm) {
    const avgX = (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
    const avgY = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;
    return {
      x: clamp(1.0 - avgX, 0, 1),
      y: clamp(avgY, 0, 1),
      rawX: avgX,
      rawY: avgY,
    };
  }

  update() {
    this.state.orbSpreadBurst = false;

    if (this.mode !== 'camera' || !this.landmarker || !this.videoEl) {
      return this.state;
    }

    if (this.videoEl.readyState < 2 || this.videoEl.videoWidth === 0) {
      return this.state;
    }

    if (this.videoEl.currentTime === this.lastVideoTime) {
      return this.state;
    }

    const now = performance.now();
    if (now - this.lastDetectTime < CONFIG.mediapipe.detectIntervalMs) {
      return this.state;
    }
    this.lastVideoTime = this.videoEl.currentTime;
    this.lastDetectTime = now;

    const ts = Math.max(now, this.lastTimestamp + 1);
    this.lastTimestamp = ts;

    let result;
    try {
      result = this.landmarker.detectForVideo(this.videoEl, ts);
    } catch {
      return this.state;
    }

    const allHands = (result?.landmarks || []).filter((h) => h && h.length >= 21);
    if (allHands.length === 0) {
      this.missingFrames += 1;
      if (this.missingFrames >= 5) {
        this.#commitGesture('NONE');
        this.state.hasHand = false;
        this.state.handCount = 0;
        this.state.morphCommand = null;
        this.state.orbActive = false;
        this.hasInitializedEma = false;
        this.hasOrbEma = false;
        this.#clearOverlay();
      }
      return this.state;
    }

    this.missingFrames = 0;
    this.state.hasHand = true;
    this.state.handCount = allHands.length;

    const landmarks = allHands[0];
    const { rawGesture: singleRaw, palmX, palmY, pointerX, pointerY, pinchRatio } =
      this.#analyzeLandmarks(landmarks);

    // Smooth palm, fingertip, and pinch span with EMA
    const alpha = CONFIG.gesture.emaAlpha;
    if (!this.hasInitializedEma) {
      this.emaPalmX = palmX;
      this.emaPalmY = palmY;
      this.emaPointerX = pointerX;
      this.emaPointerY = pointerY;
      this.emaPinchRatio = pinchRatio;
      this.hasInitializedEma = true;
    } else {
      this.emaPalmX += (palmX - this.emaPalmX) * alpha;
      this.emaPalmY += (palmY - this.emaPalmY) * alpha;
      this.emaPointerX += (pointerX - this.emaPointerX) * 0.32;
      this.emaPointerY += (pointerY - this.emaPointerY) * 0.32;
      this.emaPinchRatio += (pinchRatio - this.emaPinchRatio) * alpha;
    }

    const dz = CONFIG.gesture.deadzone;
    const dx = this.emaPalmX - 0.5;
    const dy = this.emaPalmY - 0.5;
    this.state.palmX = Math.abs(dx) < dz ? 0.5 : this.emaPalmX;
    this.state.palmY = Math.abs(dy) < dz ? 0.5 : this.emaPalmY;
    this.state.pointerX = this.emaPointerX;
    this.state.pointerY = this.emaPointerY;
    this.state.pinchRatio = this.emaPinchRatio;

    let rawGesture = singleRaw;
    let instantCommit = false;

    if (allHands.length >= 2) {
      const p0 = this.#computePalmCenter(allHands[0]);
      const p1 = this.#computePalmCenter(allHands[1]);
      const midX = (p0.x + p1.x) * 0.5;
      const midY = (p0.y + p1.y) * 0.5;
      const span = Math.hypot(p0.x - p1.x, p0.y - p1.y);

      if (!this.hasOrbEma) {
        this.emaOrbX = midX;
        this.emaOrbY = midY;
        this.emaOrbSpan = span;
        this.hasOrbEma = true;
      } else {
        this.emaOrbX += (midX - this.emaOrbX) * 0.24;
        this.emaOrbY += (midY - this.emaOrbY) * 0.24;
        this.emaOrbSpan += (span - this.emaOrbSpan) * 0.24;
      }

      this.state.orbX = this.emaOrbX;
      this.state.orbY = this.emaOrbY;
      this.state.orbSpan = this.emaOrbSpan;

      const orbCfg = CONFIG.GRAVITY_ORB;
      const minSpan = this.committedGesture === 'GRAVITY_ORB' ? orbCfg.minHandSpan * 0.8 : orbCfg.minHandSpan;
      const maxSpan = this.committedGesture === 'GRAVITY_ORB' ? orbCfg.maxHandSpan + 0.03 : orbCfg.maxHandSpan;

      if (this.emaOrbSpan >= minSpan && this.emaOrbSpan <= maxSpan) {
        rawGesture = 'GRAVITY_ORB';
        this.state.orbActive = true;
      } else {
        if (this.committedGesture === 'GRAVITY_ORB' && this.emaOrbSpan > orbCfg.releaseSpreadSpan) {
          this.state.orbSpreadBurst = true;
          instantCommit = true;
        }
        this.state.orbActive = false;
        rawGesture = 'TRACKING';
      }
    } else {
      this.hasOrbEma = false;
      this.state.orbActive = false;
    }

    if (instantCommit) {
      this.candidateGesture = rawGesture;
      this.candidateFrames = CONFIG.gesture.confirmFrames;
      this.#commitGesture(rawGesture);
    } else {
      if (rawGesture === this.candidateGesture) {
        this.candidateFrames += 1;
      } else {
        this.candidateGesture = rawGesture;
        this.candidateFrames = 1;
      }
      if (this.candidateFrames >= CONFIG.gesture.confirmFrames) {
        this.#commitGesture(this.candidateGesture);
      }
    }

    this.#drawOverlay(allHands);
    return this.state;
  }

  #commitGesture(gesture) {
    this.committedGesture = gesture;
    this.state.gesture = gesture;
    if (gesture === 'FIST') {
      this.state.morphCommand = 0;
    } else if (gesture === 'OPEN_PALM') {
      this.state.morphCommand = 1;
    } else {
      this.state.morphCommand = null;
    }
  }

  #analyzeLandmarks(lm) {
    const wrist = lm[0];
    const middleMcp = lm[9];
    const palmSize = Math.max(dist2D(wrist, middleMcp), 0.001);

    const fingerPairs = [
      [8, 6],   // Index
      [12, 10], // Middle
      [16, 14], // Ring
      [20, 18], // Pinky
    ];

    let extendedCount = 0;
    let indexRatio = 0;
    const extFlags = [false, false, false, false];
    let openSum = 0;

    fingerPairs.forEach(([tipIdx, pipIdx], idx) => {
      const tipDist = dist2D(lm[tipIdx], wrist);
      const pipDist = dist2D(lm[pipIdx], wrist);
      const ratio = tipDist / palmSize;
      openSum += ratio;
      if (idx === 0) indexRatio = ratio;
      const isExt = tipDist > pipDist * 1.15;
      extFlags[idx] = isExt;
      if (isExt) extendedCount += 1;
    });

    const [indexExt, middleExt, ringExt, pinkyExt] = extFlags;
    const openRatio = openSum / 4;
    const pinchRatio = dist2D(lm[4], lm[8]) / palmSize;

    // Mirrored X coordinate so moving hand right rotates scene intuitively
    const avgX = (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
    const avgY = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;
    const palmX = clamp(1.0 - avgX, 0, 1);
    const palmY = clamp(avgY, 0, 1);

    // Mirrored index fingertip (landmark 8) for magic wand spatial mapping
    const pointerX = clamp(1.0 - lm[8].x, 0, 1);
    const pointerY = clamp(lm[8].y, 0, 1);

    let rawGesture = 'TRACKING';

    if ((!indexExt && extendedCount <= 1 && openRatio < 1.16) || (extendedCount === 0 && openRatio < 1.20)) {
      rawGesture = 'FIST';
    } else if (extendedCount >= 4 && openRatio > 1.50 && pinchRatio > 0.45) {
      rawGesture = 'OPEN_PALM';
    } else if (indexExt && indexRatio > 1.45 && !middleExt && !ringExt && !pinkyExt && pinchRatio > 0.50) {
      rawGesture = 'POINTING';
    } else if (indexExt && middleExt && !ringExt && !pinkyExt && pinchRatio > 0.52) {
      rawGesture = 'PEACE';
    } else {
      const okPinch = pinchRatio < 0.44 && extendedCount >= 2;
      const caliperPinch = pinchRatio < 0.40 && extendedCount >= 1;
      const continuePinch =
        this.committedGesture === 'PINCH' &&
        pinchRatio < 0.92 &&
        openRatio < 1.55 &&
        !(indexExt && extendedCount === 1 && pinchRatio > 0.58);

      if (okPinch || caliperPinch || continuePinch) {
        rawGesture = 'PINCH';
      }
    }

    return { rawGesture, palmX, palmY, pointerX, pointerY, pinchRatio };
  }

  #clearOverlay() {
    if (!this.ctx || !this.overlayCanvas) return;
    this.ctx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
  }

  #drawOverlay(allHands) {
    if (!this.ctx || !this.overlayCanvas) return;
    const w = this.overlayCanvas.width;
    const h = this.overlayCanvas.height;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, w, h);
    ctx.save();

    for (const landmarks of allHands) {
      ctx.strokeStyle = this.accentColor;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
        ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
      }
      ctx.stroke();

      for (let i = 0; i < landmarks.length; i++) {
        const pt = landmarks[i];
        const isTip = FINGERTIPS.has(i);
        ctx.beginPath();
        ctx.arc(pt.x * w, pt.y * h, isTip ? 3.0 : 1.7, 0, Math.PI * 2);
        ctx.fillStyle = isTip ? '#ffffff' : this.accentColor;
        ctx.globalAlpha = isTip ? 0.92 : 0.7;
        ctx.fill();
      }
    }

    if (this.committedGesture === 'POINTING' && allHands[0]) {
      const tip = allHands[0][8];
      ctx.beginPath();
      ctx.arc(tip.x * w, tip.y * h, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    if (this.committedGesture === 'GRAVITY_ORB' && allHands.length >= 2) {
      const p0 = this.#computePalmCenter(allHands[0]);
      const p1 = this.#computePalmCenter(allHands[1]);
      const ax = p0.rawX * w;
      const ay = p0.rawY * h;
      const bx = p1.rawX * w;
      const by = p1.rawY * h;
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5;

      ctx.strokeStyle = this.accentColor;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(mx, my, 9.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    ctx.restore();
  }

  stopStream() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
  }

  dispose() {
    this.stopStream();
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
  }
}
