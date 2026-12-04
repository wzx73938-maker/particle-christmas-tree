import * as THREE from 'three';
import { CONFIG } from './config.js';
import { ORB_CORE_VERT, SOFT_STAR_FRAG } from './shaders.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export class GravityOrb {
  constructor(pixelRatio = 1) {
    this.pixelRatio = pixelRatio;
    this.group = new THREE.Group();
    this.group.visible = false;

    const cfg = CONFIG.GRAVITY_ORB;

    // Shared GPU uniforms consumed by TreeParticleSystem & EasterEggManager
    this.orbUniforms = {
      uOrbCenter: { value: new THREE.Vector3(0, CONFIG.camera.targetY + 0.2, 0.35) },
      uOrbStrength: { value: 0 },
      uOrbRadius: { value: cfg.maxOrbRadius },
      uOrbPhase: { value: 0 },
      uOrbBurst: { value: 0 },
      uOrbBurstStrength: { value: cfg.burstImpulse },
      uOrbCoreGlow: { value: 0 },
    };

    // Pre-allocated raycast scratch objects
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.plane = new THREE.Plane();
    this.planeNormal = new THREE.Vector3();
    this.planeAnchor = new THREE.Vector3(0, CONFIG.camera.targetY + 0.15, 0);
    this.hitPoint = new THREE.Vector3();
    this.targetCenter = new THREE.Vector3(0, CONFIG.camera.targetY + 0.2, 0.35);

    this.isKeyHeld = false;
    this.keyHoldSeconds = 0;
    this.externalOverride = null;
    this.wasActive = false;
    this.peakCharge = 0;
    this.burstTimer = 0;
    this.burstPower = 1.0;
    this.activeSource = 'none';

    this.#buildCoreParticles();
    this.#bindKeyEvents();
  }

  get isActive() {
    return this.orbUniforms.uOrbStrength.value > 0.04 || this.wasActive;
  }

  #buildCoreParticles() {
    const count = CONFIG.GRAVITY_ORB.coreHaloParticles;
    const positions = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const orbitR = new Float32Array(count);
    const tilts = new Float32Array(count);
    const radiances = new Float32Array(count);

    const palA = CONFIG.palettes.champagne;
    const palB = CONFIG.palettes.aurora;
    const ivoryA = new THREE.Color(palA.coreIvory);
    const goldA = new THREE.Color(palA.accentGold);
    const ivoryB = new THREE.Color(palB.coreIvory);
    const iceB = new THREE.Color(palB.starTip);
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const o = i * 3;
      const isRing = i > count * 0.45;
      const r = isRing ? 0.48 + Math.random() * 0.65 : Math.pow(Math.random(), 1.5) * 0.48;
      const theta = Math.random() * Math.PI * 2;
      const phi = isRing ? Math.PI * 0.5 + (Math.random() - 0.5) * 0.25 : Math.acos(2 * Math.random() - 1);

      positions[o] = r * Math.sin(phi) * Math.cos(theta);
      positions[o + 1] = r * Math.cos(phi);
      positions[o + 2] = r * Math.sin(phi) * Math.sin(theta);

      const mixT = isRing ? 0.35 + Math.random() * 0.65 : Math.random() * 0.35;
      tmp.copy(ivoryA).lerp(goldA, mixT);
      colorA[o] = tmp.r;
      colorA[o + 1] = tmp.g;
      colorA[o + 2] = tmp.b;

      tmp.copy(ivoryB).lerp(iceB, mixT);
      colorB[o] = tmp.r;
      colorB[o + 1] = tmp.g;
      colorB[o + 2] = tmp.b;

      sizes[i] = isRing ? 0.12 + Math.random() * 0.14 : 0.18 + Math.random() * 0.16;
      phases[i] = Math.random() * Math.PI * 2;
      orbitR[i] = clamp(r / 1.15, 0, 1);
      tilts[i] = isRing ? 0.32 : (Math.random() - 0.5) * 0.6;
      radiances[i] = isRing ? 0.95 + Math.random() * 0.45 : 1.35 + Math.random() * 0.55;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aOrbitR', new THREE.BufferAttribute(orbitR, 1));
    geom.setAttribute('aTilt', new THREE.BufferAttribute(tilts, 1));
    geom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));

    this.coreMaterial = new THREE.ShaderMaterial({
      vertexShader: ORB_CORE_VERT,
      fragmentShader: SOFT_STAR_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPaletteMix: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
        uMaxPointSize: { value: 48.0 },
        uOrbStrength: this.orbUniforms.uOrbStrength,
        uOrbRadius: this.orbUniforms.uOrbRadius,
        uOrbPhase: this.orbUniforms.uOrbPhase,
        uOrbBurst: this.orbUniforms.uOrbBurst,
        uOrbCoreGlow: this.orbUniforms.uOrbCoreGlow,
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.coreGeometry = geom;
    this.corePoints = new THREE.Points(geom, this.coreMaterial);
    this.corePoints.frustumCulled = false;
    this.corePoints.renderOrder = 22;
    this.group.add(this.corePoints);
  }

  #bindKeyEvents() {
    this.onKeyDown = (e) => {
      if (e.code !== 'KeyG' || e.repeat) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!this.isKeyHeld) {
        this.isKeyHeld = true;
        this.keyHoldSeconds = 0;
      }
    };

    this.onKeyUp = (e) => {
      if (e.code === 'KeyG') {
        this.isKeyHeld = false;
      }
    };

    this.onBlur = () => {
      this.isKeyHeld = false;
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  setExternalOverride(nx, ny, span, active) {
    if (!active) {
      this.externalOverride = null;
      return;
    }
    this.externalOverride = {
      nx: clamp(nx, 0, 1),
      ny: clamp(ny, 0, 1),
      span: clamp(span, CONFIG.GRAVITY_ORB.minHandSpan, CONFIG.GRAVITY_ORB.maxHandSpan),
      active: true,
    };
  }

  setPixelRatio(pixelRatio) {
    this.pixelRatio = pixelRatio;
    if (this.coreMaterial) {
      this.coreMaterial.uniforms.uPixelRatio.value = pixelRatio;
    }
  }

  #projectToCenter(nx, ny, camera) {
    if (!camera) return false;
    this.ndc.set(nx * 2 - 1, -(ny * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, camera);

    this.planeNormal.copy(camera.position).sub(this.planeAnchor).normalize();
    this.hitPoint.copy(this.planeAnchor).addScaledVector(this.planeNormal, 0.85);
    this.plane.setFromNormalAndCoplanarPoint(this.planeNormal, this.hitPoint);

    const hit = this.raycaster.ray.intersectPlane(this.plane, this.targetCenter);
    if (!hit) return false;

    this.targetCenter.x = clamp(this.targetCenter.x, -6.5, 6.5);
    this.targetCenter.y = clamp(this.targetCenter.y, -2.5, 4.5);
    this.targetCenter.z = clamp(this.targetCenter.z, -6.5, 6.5);
    return true;
  }

  update(dt, elapsed, paletteMix, camera, handState) {
    const cfg = CONFIG.GRAVITY_ORB;

    let activeNow = false;
    let compression = 0.5;
    let source = 'none';

    if (this.externalOverride?.active) {
      activeNow = true;
      source = 'override';
      this.#projectToCenter(this.externalOverride.nx, this.externalOverride.ny, camera);
      const t = (this.externalOverride.span - cfg.minHandSpan) / (cfg.maxHandSpan - cfg.minHandSpan);
      compression = 1.0 - clamp(t, 0, 1);
    } else if (handState?.hasHand && handState.orbActive) {
      activeNow = true;
      source = 'two-hands';
      this.#projectToCenter(handState.orbX, handState.orbY, camera);
      const t = (handState.orbSpan - cfg.minHandSpan) / (cfg.maxHandSpan - cfg.minHandSpan);
      compression = 1.0 - clamp(t, 0, 1);
    } else if (this.isKeyHeld) {
      activeNow = true;
      source = 'key-g';
      this.keyHoldSeconds += dt;
      this.targetCenter.set(0, CONFIG.camera.targetY + 0.25, 0.45);
      // Gradually tighten & accelerate singularity while holding G
      compression = clamp(0.35 + (this.keyHoldSeconds / 1.4) * 0.55, 0.35, 0.90);
    }

    this.activeSource = source;

    // Detect release from charged state -> trigger radial firework shockwave
    if (this.wasActive && !activeNow && this.peakCharge > 0.28) {
      const spreadBoost = handState?.orbSpreadBurst ? 1.15 : 1.0;
      this.burstTimer = 0.0001;
      this.burstPower = clamp((0.65 + this.peakCharge * 0.5) * spreadBoost, 0.65, 1.25);
    }

    if (activeNow) {
      if (!this.wasActive) {
        // Snap cleanly to initial target on activation
        this.orbUniforms.uOrbCenter.value.copy(this.targetCenter);
        this.peakCharge = 0;
        this.burstTimer = 0;
        this.orbUniforms.uOrbBurst.value = 0;
      } else {
        this.orbUniforms.uOrbCenter.value.lerp(
          this.targetCenter,
          1 - Math.exp(-cfg.centerDamping * dt)
        );
      }
      this.peakCharge = Math.max(this.peakCharge, this.orbUniforms.uOrbStrength.value);
    }
    this.wasActive = activeNow;

    const targetStrength = activeNow ? 1.0 : 0.0;
    const strengthRate = activeNow ? cfg.chargeDamping : cfg.releaseDamping;
    const prevStrength = this.orbUniforms.uOrbStrength.value;
    const nextStrength = prevStrength + (targetStrength - prevStrength) * (1 - Math.exp(-strengthRate * dt));
    this.orbUniforms.uOrbStrength.value = nextStrength;
    if (activeNow) {
      this.peakCharge = Math.max(this.peakCharge, nextStrength);
    }

    const targetRadius = cfg.maxOrbRadius - compression * (cfg.maxOrbRadius - cfg.minOrbRadius);
    this.orbUniforms.uOrbRadius.value +=
      (targetRadius - this.orbUniforms.uOrbRadius.value) * (1 - Math.exp(-6.5 * dt));

    const targetGlow = activeNow ? compression : 0.0;
    this.orbUniforms.uOrbCoreGlow.value +=
      (targetGlow - this.orbUniforms.uOrbCoreGlow.value) * (1 - Math.exp(-5.5 * dt));

    const spinSpeed = cfg.minSpinSpeed + compression * (cfg.maxSpinSpeed - cfg.minSpinSpeed);
    if (nextStrength > 0.01) {
      this.orbUniforms.uOrbPhase.value += spinSpeed * dt * (0.4 + 0.6 * nextStrength);
    }

    // Update radial firework burst shockwave envelope
    if (this.burstTimer > 0) {
      this.burstTimer += dt;
      const t = this.burstTimer / cfg.burstDuration;
      if (t >= 1.0) {
        this.burstTimer = 0;
        this.orbUniforms.uOrbBurst.value = 0;
      } else {
        this.orbUniforms.uOrbBurst.value = Math.sin(t * Math.PI) * Math.pow(1.0 - t, 0.65) * this.burstPower;
      }
    } else {
      this.orbUniforms.uOrbBurst.value = 0;
    }

    // Update volumetric singularity core & accretion particles
    this.group.position.copy(this.orbUniforms.uOrbCenter.value);
    this.group.visible = nextStrength > 0.01 || this.orbUniforms.uOrbBurst.value > 0.01;
    if (this.coreMaterial) {
      this.coreMaterial.uniforms.uTime.value = elapsed;
      this.coreMaterial.uniforms.uPaletteMix.value = paletteMix;
    }
  }

  getDiagnostics() {
    const c = this.orbUniforms.uOrbCenter.value;
    return {
      active: this.wasActive,
      source: this.activeSource,
      strength: Number(this.orbUniforms.uOrbStrength.value.toFixed(3)),
      radius: Number(this.orbUniforms.uOrbRadius.value.toFixed(3)),
      burst: Number(this.orbUniforms.uOrbBurst.value.toFixed(3)),
      coreGlow: Number(this.orbUniforms.uOrbCoreGlow.value.toFixed(3)),
      center: [Number(c.x.toFixed(3)), Number(c.y.toFixed(3)), Number(c.z.toFixed(3))],
    };
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.coreGeometry?.dispose();
    this.coreMaterial?.dispose();
  }
}
