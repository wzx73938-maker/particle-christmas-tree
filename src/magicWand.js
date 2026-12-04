import * as THREE from 'three';
import { CONFIG } from './config.js';
import { WAND_TRAIL_VERT, WAND_TRAIL_FRAG } from './shaders.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export class MagicWand {
  constructor(domElement, pixelRatio = 1) {
    this.domElement = domElement;
    this.pixelRatio = pixelRatio;
    this.group = new THREE.Group();

    const cfg = CONFIG.MAGIC_WAND;

    // Shared GPU uniforms passed into TreeParticleSystem and EasterEggManager
    this.pointerUniforms = {
      uPointerPos: { value: new THREE.Vector3(0, CONFIG.camera.targetY, 0) },
      uPointerActive: { value: 0 },
      uPointerRadius: { value: cfg.influenceRadius },
      uPointerRepel: { value: cfg.repelStrength },
      uPointerSwirl: { value: cfg.swirlStrength },
      uPointerGlow: { value: cfg.glowBoost },
    };

    // Pre-allocated math scratch objects (zero per-frame allocations)
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.plane = new THREE.Plane();
    this.planeNormal = new THREE.Vector3();
    this.planeAnchor = new THREE.Vector3(0, CONFIG.camera.targetY, 0);
    this.hitPoint = new THREE.Vector3();
    this.targetPos = new THREE.Vector3(0, CONFIG.camera.targetY, 0);
    this.prevEmitPos = new THREE.Vector3();
    this.hasPrevEmit = false;

    // Input & source tracking
    this.mouseNx = 0.5;
    this.mouseNy = 0.5;
    this.mouseDown = false;
    this.lastMouseMoveTime = -10000;
    this.externalOverride = null; // { nx, ny, active } for deterministic testing
    this.activeSource = 'none';

    // Pre-allocated object pool for stardust trail particles
    this.poolSize = cfg.trailCount;
    this.poolCursor = 0;
    this.activeTrailParticles = 0;

    this.positions = new Float32Array(this.poolSize * 3);
    this.velocities = new Float32Array(this.poolSize * 3);
    this.ages = new Float32Array(this.poolSize);
    this.lifetimes = new Float32Array(this.poolSize);
    this.sizes = new Float32Array(this.poolSize);
    this.colorMix = new Float32Array(this.poolSize);
    this.seeds = new Float32Array(this.poolSize);

    for (let i = 0; i < this.poolSize; i++) {
      this.ages[i] = -1;
      this.lifetimes[i] = cfg.trailLifetime;
    }

    this.#buildTrailMesh();
    this.#buildTipHaloMesh();
    this.#bindPointerEvents();
  }

  #buildTrailMesh() {
    const geom = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.ageAttr = new THREE.BufferAttribute(this.ages, 1);
    this.lifeAttr = new THREE.BufferAttribute(this.lifetimes, 1);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1);
    this.colorMixAttr = new THREE.BufferAttribute(this.colorMix, 1);
    this.seedAttr = new THREE.BufferAttribute(this.seeds, 1);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.ageAttr.setUsage(THREE.DynamicDrawUsage);
    this.lifeAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorMixAttr.setUsage(THREE.DynamicDrawUsage);
    this.seedAttr.setUsage(THREE.DynamicDrawUsage);

    geom.setAttribute('position', this.posAttr);
    geom.setAttribute('aAge', this.ageAttr);
    geom.setAttribute('aLifetime', this.lifeAttr);
    geom.setAttribute('aSize', this.sizeAttr);
    geom.setAttribute('aColorMix', this.colorMixAttr);
    geom.setAttribute('aSeed', this.seedAttr);

    const palA = CONFIG.palettes.champagne;
    const palB = CONFIG.palettes.aurora;

    this.trailMaterial = new THREE.ShaderMaterial({
      vertexShader: WAND_TRAIL_VERT,
      fragmentShader: WAND_TRAIL_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPaletteMix: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
        uMaxPointSize: { value: 56.0 },
        uColorHotA: { value: new THREE.Color(palA.coreIvory) },
        uColorGoldA: { value: new THREE.Color(palA.accentGold) },
        uColorTailA: { value: new THREE.Color(palA.accentAmber) },
        uColorHotB: { value: new THREE.Color(palB.coreIvory) },
        uColorGoldB: { value: new THREE.Color(palB.accentGold) },
        uColorTailB: { value: new THREE.Color(palB.accentAmber) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.trailGeometry = geom;
    this.trailPoints = new THREE.Points(geom, this.trailMaterial);
    this.trailPoints.frustumCulled = false;
    this.trailPoints.renderOrder = 25;
    this.group.add(this.trailPoints);
  }

  #buildTipHaloMesh() {
    this.tipPosition = new Float32Array([0, CONFIG.camera.targetY, 0]);
    this.tipAge = new Float32Array([-1]);
    this.tipLifetime = new Float32Array([1]);
    this.tipSize = new Float32Array([0.82]);
    this.tipColorMix = new Float32Array([0.25]);
    this.tipSeed = new Float32Array([0.5]);

    const geom = new THREE.BufferGeometry();
    this.tipPosAttr = new THREE.BufferAttribute(this.tipPosition, 3);
    this.tipAgeAttr = new THREE.BufferAttribute(this.tipAge, 1);
    geom.setAttribute('position', this.tipPosAttr);
    geom.setAttribute('aAge', this.tipAgeAttr);
    geom.setAttribute('aLifetime', new THREE.BufferAttribute(this.tipLifetime, 1));
    geom.setAttribute('aSize', new THREE.BufferAttribute(this.tipSize, 1));
    geom.setAttribute('aColorMix', new THREE.BufferAttribute(this.tipColorMix, 1));
    geom.setAttribute('aSeed', new THREE.BufferAttribute(this.tipSeed, 1));

    this.tipGeometry = geom;
    this.tipPoints = new THREE.Points(geom, this.trailMaterial);
    this.tipPoints.frustumCulled = false;
    this.tipPoints.renderOrder = 26;
    this.group.add(this.tipPoints);
  }

  #isUiTarget(target) {
    return target instanceof Element && Boolean(target.closest('.ui-interactive'));
  }

  #updateMouseNorm(e) {
    const rect = this.domElement.getBoundingClientRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);
    this.mouseNx = clamp((e.clientX - rect.left) / w, 0, 1);
    this.mouseNy = clamp((e.clientY - rect.top) / h, 0, 1);
  }

  #bindPointerEvents() {
    this.onPointerDown = (e) => {
      if (this.#isUiTarget(e.target)) return;
      if (e.button === 0 || e.pointerType !== 'mouse') {
        this.mouseDown = true;
        this.#updateMouseNorm(e);
        this.lastMouseMoveTime = performance.now();
      }
    };

    this.onPointerMove = (e) => {
      if (this.#isUiTarget(e.target)) return;
      this.#updateMouseNorm(e);
      this.lastMouseMoveTime = performance.now();
    };

    this.onPointerUp = () => {
      this.mouseDown = false;
    };

    this.onPointerLeave = () => {
      this.mouseDown = false;
      this.lastMouseMoveTime = -10000;
    };

    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.domElement.addEventListener('pointerleave', this.onPointerLeave);
  }

  setExternalOverride(nx, ny, active) {
    if (!active) {
      this.externalOverride = null;
      return;
    }
    this.externalOverride = {
      nx: clamp(nx, 0, 1),
      ny: clamp(ny, 0, 1),
      active: true,
    };
  }

  setPixelRatio(pixelRatio) {
    this.pixelRatio = pixelRatio;
    if (this.trailMaterial) {
      this.trailMaterial.uniforms.uPixelRatio.value = pixelRatio;
    }
  }

  #projectToScene(nx, ny, morphValue, camera) {
    if (!camera) return false;
    this.ndc.set(nx * 2 - 1, -(ny * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, camera);

    // Camera-facing plane anchored slightly forward onto tree surface, relaxing toward center in nebula
    this.planeNormal.copy(camera.position).sub(this.planeAnchor).normalize();
    const surfaceBias = (1.0 - morphValue) * 1.15;
    this.hitPoint.copy(this.planeAnchor).addScaledVector(this.planeNormal, surfaceBias);
    this.plane.setFromNormalAndCoplanarPoint(this.planeNormal, this.hitPoint);

    const intersected = this.raycaster.ray.intersectPlane(this.plane, this.targetPos);
    if (!intersected) return false;

    // Clamp inside reasonable showcase bounds
    this.targetPos.x = clamp(this.targetPos.x, -9.5, 9.5);
    this.targetPos.y = clamp(this.targetPos.y, -4.2, 6.2);
    this.targetPos.z = clamp(this.targetPos.z, -9.5, 9.5);
    return true;
  }

  #spawnTrailParticle(x, y, z, vx, vy, vz, sizeMul = 1.0) {
    const idx = this.poolCursor;
    this.poolCursor = (this.poolCursor + 1) % this.poolSize;

    const o = idx * 3;
    const jitterR = 0.06;
    this.positions[o] = x + (Math.random() - 0.5) * jitterR;
    this.positions[o + 1] = y + (Math.random() - 0.5) * jitterR;
    this.positions[o + 2] = z + (Math.random() - 0.5) * jitterR;

    this.velocities[o] = vx + (Math.random() - 0.5) * 0.52;
    this.velocities[o + 1] = vy + (Math.random() - 0.5) * 0.42 + 0.14;
    this.velocities[o + 2] = vz + (Math.random() - 0.5) * 0.52;

    this.ages[idx] = 0.0;
    this.lifetimes[idx] = CONFIG.MAGIC_WAND.trailLifetime * (0.78 + Math.random() * 0.44);
    this.sizes[idx] = (0.24 + Math.random() * 0.24) * sizeMul;
    this.colorMix[idx] = Math.random();
    this.seeds[idx] = Math.random();
  }

  update(dt, elapsed, morphValue, paletteMix, camera, handState) {
    const cfg = CONFIG.MAGIC_WAND;
    const now = performance.now();

    let targetActive = 0;
    let nx = this.mouseNx;
    let ny = this.mouseNy;
    let source = 'none';

    if (this.externalOverride?.active) {
      nx = this.externalOverride.nx;
      ny = this.externalOverride.ny;
      targetActive = 1.0;
      source = 'override';
    } else if (handState?.hasHand && handState.gesture === 'POINTING') {
      nx = handState.pointerX;
      ny = handState.pointerY;
      targetActive = 1.0;
      source = 'hand';
    } else if (!handState?.hasHand) {
      if (this.mouseDown) {
        targetActive = 1.0;
        source = 'mouse-drag';
      } else if (now - this.lastMouseMoveTime < cfg.mouseIdleFadeMs) {
        targetActive = 0.85;
        source = 'mouse-hover';
      }
    }

    this.activeSource = source;
    const prevActive = this.pointerUniforms.uPointerActive.value;
    const activeAlpha = 1 - Math.exp(-cfg.activeDamping * dt);
    const nextActive = prevActive + (targetActive - prevActive) * activeAlpha;
    this.pointerUniforms.uPointerActive.value = nextActive;

    const pointerPos = this.pointerUniforms.uPointerPos.value;
    if (targetActive > 0.05 && this.#projectToScene(nx, ny, morphValue, camera)) {
      if (prevActive < 0.04) {
        // Snap cleanly when wand first wakes so it never sweeps in from origin
        pointerPos.copy(this.targetPos);
        this.prevEmitPos.copy(this.targetPos);
        this.hasPrevEmit = true;
      } else {
        const posAlpha = 1 - Math.exp(-cfg.pointerDamping * dt);
        pointerPos.lerp(this.targetPos, posAlpha);
      }
    }

    // Emit stardust particles along fingertip trajectory
    if (targetActive > 0.15) {
      if (!this.hasPrevEmit) {
        this.prevEmitPos.copy(pointerPos);
        this.hasPrevEmit = true;
      }
      const dx = pointerPos.x - this.prevEmitPos.x;
      const dy = pointerPos.y - this.prevEmitPos.y;
      const dz = pointerPos.z - this.prevEmitPos.z;
      const moveDist = Math.hypot(dx, dy, dz);

      const safeDt = Math.max(dt, 0.001);
      const vx = clamp((dx / safeDt) * 0.14, -1.8, 1.8);
      const vy = clamp((dy / safeDt) * 0.14, -1.8, 1.8);
      const vz = clamp((dz / safeDt) * 0.14, -1.8, 1.8);

      if (moveDist > 0.015) {
        const steps = Math.min(cfg.maxSpawnsPerFrame, Math.max(1, Math.floor(moveDist / cfg.spawnDistanceStep)));
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          this.#spawnTrailParticle(
            this.prevEmitPos.x + dx * t,
            this.prevEmitPos.y + dy * t,
            this.prevEmitPos.z + dz * t,
            vx,
            vy,
            vz,
            1.0
          );
        }
        this.prevEmitPos.copy(pointerPos);
      } else if (Math.random() < 0.45) {
        // Soft ambient tip shimmer while paused
        this.#spawnTrailParticle(pointerPos.x, pointerPos.y, pointerPos.z, 0, 0.08, 0, 0.8);
      }
    } else {
      this.hasPrevEmit = false;
    }

    // Update pre-allocated particle pool in place
    const drag = Math.exp(-2.4 * dt);
    let activeCount = 0;
    for (let i = 0; i < this.poolSize; i++) {
      const age = this.ages[i];
      if (age < 0) continue;

      const nextAge = age + dt;
      if (nextAge >= this.lifetimes[i]) {
        this.ages[i] = -1;
        continue;
      }

      this.ages[i] = nextAge;
      activeCount += 1;

      const o = i * 3;
      this.velocities[o] *= drag;
      this.velocities[o + 1] = (this.velocities[o + 1] - cfg.trailGravity * dt) * drag;
      this.velocities[o + 2] *= drag;

      this.positions[o] += this.velocities[o] * dt;
      this.positions[o + 1] += this.velocities[o + 1] * dt;
      this.positions[o + 2] += this.velocities[o + 2] * dt;
    }
    this.activeTrailParticles = activeCount;

    this.posAttr.needsUpdate = true;
    this.ageAttr.needsUpdate = true;
    this.lifeAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.colorMixAttr.needsUpdate = true;
    this.seedAttr.needsUpdate = true;

    // Update subtle wand tip star halo
    this.tipPosition[0] = pointerPos.x;
    this.tipPosition[1] = pointerPos.y;
    this.tipPosition[2] = pointerPos.z;
    this.tipAge[0] = nextActive > 0.04 ? (1.0 - clamp(nextActive, 0, 1)) * 0.72 + 0.12 : -1;
    this.tipPosAttr.needsUpdate = true;
    this.tipAgeAttr.needsUpdate = true;

    this.trailMaterial.uniforms.uTime.value = elapsed;
    this.trailMaterial.uniforms.uPaletteMix.value = paletteMix;
  }

  getDiagnostics() {
    const p = this.pointerUniforms.uPointerPos.value;
    return {
      active: Number(this.pointerUniforms.uPointerActive.value.toFixed(3)),
      source: this.activeSource,
      pointerPos: [Number(p.x.toFixed(3)), Number(p.y.toFixed(3)), Number(p.z.toFixed(3))],
      activeTrailParticles: this.activeTrailParticles,
      poolSize: this.poolSize,
    };
  }

  dispose() {
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.domElement.removeEventListener('pointerleave', this.onPointerLeave);
    this.trailGeometry?.dispose();
    this.tipGeometry?.dispose();
    this.trailMaterial?.dispose();
  }
}
