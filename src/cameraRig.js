import { CONFIG } from './config.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    this.baseAzimuth = 0;
    this.targetAzimuth = 0;
    this.currentAzimuth = 0;

    this.targetPolar = CONFIG.camera.defaultPolar;
    this.currentPolar = CONFIG.camera.defaultPolar;

    const aspect = camera?.aspect || 1.6;
    const portraitBoost = aspect < 0.85 ? 0.85 / Math.max(aspect, 0.46) : 1.0;
    const initDist = clamp(
      CONFIG.camera.defaultDistance * portraitBoost,
      CONFIG.camera.minDistance,
      CONFIG.camera.maxDistance - 1.0
    );
    this.targetDistance = initDist;
    this.currentDistance = initDist;

    // Pointer / inertia state
    this.isDragging = false;
    this.activePointers = new Map();
    this.lastPinchDist = null;
    this.lastPointerX = 0;
    this.lastPointerY = 0;
    this.velAzimuth = 0;
    this.velPolar = 0;
    this.wasHandTracking = false;

    // Cinema Auto-Tour state
    this.cinemaTour = false;
    this.tourTime = 0;
    this.tourBaseDistance = initDist;

    this.#bindEvents();
    this.#applyToCamera();
  }

  #isUiTarget(target) {
    return target instanceof Element && Boolean(target.closest('.ui-interactive'));
  }

  #bindEvents() {
    this.onPointerDown = (e) => {
      if (this.#isUiTarget(e.target)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.velAzimuth = 0;
        this.velPolar = 0;
      } else if (this.activePointers.size === 2) {
        this.isDragging = false;
        this.lastPinchDist = this.#getTouchPinchDist();
      }
    };

    this.onPointerMove = (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 2) {
        const dist = this.#getTouchPinchDist();
        if (this.lastPinchDist !== null && dist !== null) {
          const delta = this.lastPinchDist - dist;
          this.targetDistance = clamp(
            this.targetDistance + delta * 0.03,
            CONFIG.camera.minDistance,
            CONFIG.camera.maxDistance
          );
        }
        this.lastPinchDist = dist;
        return;
      }

      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const dAz = -dx * 0.0055;
      const dPol = -dy * 0.0042;
      this.targetAzimuth += dAz;
      this.baseAzimuth = this.targetAzimuth;
      this.targetPolar = clamp(
        this.targetPolar + dPol,
        CONFIG.camera.minPolar,
        CONFIG.camera.maxPolar
      );

      this.velAzimuth = dAz * 28.0;
      this.velPolar = dPol * 28.0;
    };

    this.onPointerUp = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDist = null;
      }
      if (this.activePointers.size === 0) {
        this.isDragging = false;
      }
    };

    this.onWheel = (e) => {
      if (this.#isUiTarget(e.target)) return;
      e.preventDefault();
      this.targetDistance = clamp(
        this.targetDistance + e.deltaY * 0.009,
        CONFIG.camera.minDistance,
        CONFIG.camera.maxDistance
      );
    };

    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.domElement.addEventListener('wheel', this.onWheel, { passive: false });
  }

  #getTouchPinchDist() {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return null;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  setCinemaTour(active) {
    this.cinemaTour = Boolean(active);
    if (this.cinemaTour) {
      this.tourTime = 0;
    }
  }

  update(dt, handState) {
    const hasHand = Boolean(handState?.hasHand);
    const lockHandOrbit =
      hasHand && (handState.gesture === 'POINTING' || handState.gesture === 'GRAVITY_ORB');

    if (hasHand && !lockHandOrbit && !this.isDragging) {
      if (!this.wasHandTracking) {
        // Anchor azimuth cleanly so the view never jumps when a hand enters frame
        this.baseAzimuth = this.targetAzimuth - (handState.palmX - 0.5) * CONFIG.gesture.palmOrbitSensitivityX;
      }

      const ox = handState.palmX - 0.5;
      const oy = handState.palmY - 0.5;

      // Edge velocity steering lets the user orbit continuously beyond the central window
      if (Math.abs(ox) > 0.30) {
        const edgeDir = Math.sign(ox) * (Math.abs(ox) - 0.30);
        this.baseAzimuth += edgeDir * dt * 2.1;
      }

      this.targetAzimuth = this.baseAzimuth + ox * CONFIG.gesture.palmOrbitSensitivityX;
      this.targetPolar = clamp(
        CONFIG.camera.defaultPolar + oy * CONFIG.gesture.palmOrbitSensitivityY,
        CONFIG.camera.minPolar,
        CONFIG.camera.maxPolar
      );

      if (handState.gesture === 'PINCH') {
        const minR = CONFIG.gesture.pinchMinRatio;
        const maxR = CONFIG.gesture.pinchMaxRatio;
        const norm = clamp((handState.pinchRatio - minR) / (maxR - minR), 0, 1);
        // Wider thumb-index span gently zooms closer to inspect particle details
        this.targetDistance =
          CONFIG.camera.maxDistance - norm * (CONFIG.camera.maxDistance - CONFIG.camera.minDistance);
      }
    } else if (!this.isDragging) {
      if (this.wasHandTracking) {
        this.baseAzimuth = this.targetAzimuth;
      }

      // Apply release inertia from mouse/touch drag
      if (Math.abs(this.velAzimuth) > 0.001 || Math.abs(this.velPolar) > 0.001) {
        this.targetAzimuth += this.velAzimuth * dt;
        this.targetPolar = clamp(
          this.targetPolar + this.velPolar * dt,
          CONFIG.camera.minPolar,
          CONFIG.camera.maxPolar
        );
        const decay = Math.exp(-5.0 * dt);
        this.velAzimuth *= decay;
        this.velPolar *= decay;
      } else if (this.cinemaTour) {
        // Cinema Auto-Tour: graceful undulating orbit, polar glide & dolly breathing
        this.tourTime += dt;
        const cycle = (this.tourTime % 24.0) / 24.0;
        const rad = cycle * Math.PI * 2;
        this.targetAzimuth += (0.22 + 0.06 * Math.sin(rad)) * dt;
        this.targetPolar = clamp(
          CONFIG.camera.defaultPolar - 0.14 * Math.sin(rad * 1.0) + 0.06 * Math.cos(rad * 2.0),
          CONFIG.camera.minPolar,
          CONFIG.camera.maxPolar
        );
        const dolly = this.tourBaseDistance * (0.88 + 0.16 * Math.sin(rad - 0.7));
        this.targetDistance = clamp(dolly, CONFIG.camera.minDistance + 1.2, CONFIG.camera.maxDistance - 0.8);
      } else {
        // Gentle cinematic showcase rotation when idle
        this.targetAzimuth += CONFIG.easing.idleRotateSpeed * dt;
      }
      this.baseAzimuth = this.targetAzimuth;
    }

    this.wasHandTracking = hasHand;

    const orbitAlpha = 1 - Math.exp(-CONFIG.easing.orbitDamping * dt);
    const zoomAlpha = 1 - Math.exp(-CONFIG.easing.zoomDamping * dt);

    this.currentAzimuth += (this.targetAzimuth - this.currentAzimuth) * orbitAlpha;
    this.currentPolar += (this.targetPolar - this.currentPolar) * orbitAlpha;
    this.currentDistance += (this.targetDistance - this.currentDistance) * zoomAlpha;

    this.#applyToCamera();
  }

  #applyToCamera() {
    const sinP = Math.sin(this.currentPolar);
    const cosP = Math.cos(this.currentPolar);
    const sinA = Math.sin(this.currentAzimuth);
    const cosA = Math.cos(this.currentAzimuth);

    const x = this.currentDistance * sinP * sinA;
    const y = CONFIG.camera.targetY + this.currentDistance * cosP;
    const z = this.currentDistance * sinP * cosA;

    this.camera.position.set(x, y, z);
    this.camera.lookAt(0, CONFIG.camera.targetY, 0);
  }

  dispose() {
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.domElement.removeEventListener('wheel', this.onWheel);
  }
}
