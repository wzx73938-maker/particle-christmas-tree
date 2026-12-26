import * as THREE from 'three';
import { CONFIG } from './config.js';
import { SOFT_STAR_FRAG } from './shaders.js';

const LANTERN_VERT = /* glsl */ `
  attribute vec3 aLanternOrigin;
  attribute vec3 aLocalPos;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute float aSize;
  attribute float aBornTime;
  attribute float aLifetime;
  attribute float aSeed;
  attribute float aRadiance;

  uniform float uTime;
  uniform float uPaletteMix;
  uniform float uPixelRatio;
  uniform float uRiseSpeed;

  varying vec3 vColor;
  varying float vRadiance;
  varying float vAlpha;

  mat2 rot2D(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    float age = uTime - aBornTime;
    float alive = step(0.0, age) * step(age, aLifetime - 0.001);
    float life = clamp(age / max(aLifetime, 0.001), 0.0, 1.0);

    // Gentle buoyant rise with soft breeze sway
    float rise = age * uRiseSpeed * (0.85 + 0.35 * sin(aSeed * 12.0));
    float swayX = sin(age * 0.9 + aSeed * 18.0) * (0.35 + life * 0.55);
    float swayZ = cos(age * 0.72 + aSeed * 25.0) * (0.30 + life * 0.45);
    float tilt = sin(age * 1.15 + aSeed * 9.0) * 0.14;

    vec3 local = aLocalPos;
    local.xy = rot2D(tilt) * local.xy;
    local.xz = rot2D(age * 0.32 + aSeed * 6.28) * local.xz;

    // Subtle breathing flicker on the inner candle core
    float flicker = 0.84 + 0.16 * sin(uTime * (6.5 + aSeed * 6.0) + aLocalPos.y * 9.0);
    float birth = smoothstep(0.0, 0.06, life);
    float fadeOut = 1.0 - smoothstep(0.76, 1.0, life);
    float scaleIn = 0.35 + 0.65 * smoothstep(0.0, 0.10, life);

    vec3 worldPos = aLanternOrigin + vec3(swayX, rise, swayZ) + local * scaleIn;

    vColor = mix(aColorA, aColorB, uPaletteMix);
    vRadiance = aRadiance * flicker;
    vAlpha = alive * birth * fadeOut;

    vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float pSize = aSize * scaleIn * uPixelRatio * (310.0 / max(-mvPosition.z, 0.5));
    gl_PointSize = clamp(pSize * alive, 0.0, 42.0);
  }
`;

const FIREWORK_VERT = /* glsl */ `
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute float aAge;
  attribute float aLifetime;
  attribute float aSize;
  attribute float aSeed;
  attribute float aRadiance;

  uniform float uTime;
  uniform float uPaletteMix;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vRadiance;
  varying float vAlpha;

  void main() {
    float alive = step(0.0, aAge) * step(aAge, aLifetime - 0.001);
    float life = clamp(aAge / max(aLifetime, 0.001), 0.0, 1.0);

    float birth = smoothstep(0.0, 0.05, life);
    float decay = pow(1.0 - life, 1.65);
    float glitter = 0.68 + 0.32 * sin(uTime * (10.0 + aSeed * 12.0) + aSeed * 53.0);

    vColor = mix(aColorA, aColorB, uPaletteMix);
    vRadiance = aRadiance * (1.25 - 0.55 * life) * glitter;
    vAlpha = alive * birth * decay;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float pSize = aSize * (1.0 - 0.45 * life) * uPixelRatio * (310.0 / max(-mvPosition.z, 0.5));
    gl_PointSize = clamp(pSize * alive, 0.0, 40.0);
  }
`;

export class WishSystem {
  constructor(pixelRatio = 1) {
    this.group = new THREE.Group();
    this.pixelRatio = pixelRatio;
    this.elapsed = 0;

    this.wishCount = 0;
    this.nextLanternSlot = 0;
    this.nextFwSlot = 0;

    // Harmonic starlight wave sweeping up the Christmas tree
    this.waveHeight = -1.2;
    this.waveActive = false;
    this.nextAutoWaveAt = 2.8;

    this.waveUniforms = {
      uWaveHeight: { value: -1.5 },
      uAudioPulse: { value: 0.0 },
    };

    this.#buildLanternPool();
    this.#buildFireworkPool();
  }

  #buildLanternPool() {
    const maxLanterns = CONFIG.WISH_SYSTEM.maxLanterns;
    const perLantern = CONFIG.WISH_SYSTEM.particlesPerLantern;
    const total = maxLanterns * perLantern;

    this.lanternOrigins = new Float32Array(total * 3);
    this.lanternBorn = new Float32Array(total).fill(-999);

    const positions = new Float32Array(total * 3);
    const localPos = new Float32Array(total * 3);
    const colorA = new Float32Array(total * 3);
    const colorB = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const lifetimes = new Float32Array(total);
    const seeds = new Float32Array(total);
    const radiances = new Float32Array(total);

    const warmShell = new THREE.Color('#ffcf84');
    const warmAmber = new THREE.Color('#f49358');
    const warmFlame = new THREE.Color('#fff7e2');
    const iceShell = new THREE.Color('#9ee8ff');
    const iceTeal = new THREE.Color('#66d8e8');
    const iceFlame = new THREE.Color('#f2fcff');

    for (let l = 0; l < maxLanterns; l++) {
      const lanternSeed = (l + 1) * 0.371;
      for (let p = 0; p < perLantern; p++) {
        const idx = l * perLantern + p;
        const o3 = idx * 3;
        let lx = 0;
        let ly = 0;
        let lz = 0;
        let cA = warmShell;
        let cB = iceShell;
        let size = 0.14;
        let rad = 0.95;

        const frac = p / perLantern;
        if (frac < 0.72) {
          // Graceful tapered sky-lantern silhouette
          const v = frac / 0.72; // 0 (bottom rim) -> 1 (top dome)
          const angle = p * 2.399963 + l * 1.1;
          const profileR = 0.14 + 0.13 * Math.sin(v * Math.PI * 0.85) * (1.0 - 0.18 * v);
          lx = Math.cos(angle) * profileR;
          lz = Math.sin(angle) * profileR;
          ly = (v - 0.5) * 0.54;
          cA = new THREE.Color().copy(warmAmber).lerp(warmShell, v);
          cB = new THREE.Color().copy(iceTeal).lerp(iceShell, v);
          size = 0.11 + (1.0 - v) * 0.05;
          rad = 0.78 + (1.0 - v) * 0.35;
        } else if (frac < 0.90) {
          // Incandescent candle core inside lower lantern
          const t = (frac - 0.72) / 0.18;
          const a = t * Math.PI * 2 * 3.0;
          const r = 0.02 + 0.06 * Math.sqrt(t);
          lx = Math.cos(a) * r;
          lz = Math.sin(a) * r;
          ly = -0.14 + (t - 0.5) * 0.12;
          cA = warmFlame;
          cB = iceFlame;
          size = 0.18;
          rad = 1.48;
        } else {
          // Delicate trailing embers below lantern
          const t = (frac - 0.90) / 0.10;
          const a = t * Math.PI * 6.0;
          const r = 0.04 + t * 0.07;
          lx = Math.cos(a) * r;
          lz = Math.sin(a) * r;
          ly = -0.32 - t * 0.42;
          cA = warmAmber;
          cB = iceTeal;
          size = 0.09 * (1.0 - t * 0.5);
          rad = 0.85 * (1.0 - t * 0.5);
        }

        localPos[o3] = lx;
        localPos[o3 + 1] = ly;
        localPos[o3 + 2] = lz;

        colorA[o3] = cA.r;
        colorA[o3 + 1] = cA.g;
        colorA[o3 + 2] = cA.b;

        colorB[o3] = cB.r;
        colorB[o3 + 1] = cB.g;
        colorB[o3 + 2] = cB.b;

        sizes[idx] = size;
        lifetimes[idx] = CONFIG.WISH_SYSTEM.lanternLifetime;
        seeds[idx] = lanternSeed;
        radiances[idx] = rad;
      }
    }

    this.lanternGeom = new THREE.BufferGeometry();
    this.lanternGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.lanternGeom.setAttribute('aLanternOrigin', new THREE.BufferAttribute(this.lanternOrigins, 3));
    this.lanternGeom.setAttribute('aLocalPos', new THREE.BufferAttribute(localPos, 3));
    this.lanternGeom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    this.lanternGeom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    this.lanternGeom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.lanternGeom.setAttribute('aBornTime', new THREE.BufferAttribute(this.lanternBorn, 1));
    this.lanternGeom.setAttribute('aLifetime', new THREE.BufferAttribute(lifetimes, 1));
    this.lanternGeom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.lanternGeom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));

    this.lanternMat = new THREE.ShaderMaterial({
      vertexShader: LANTERN_VERT,
      fragmentShader: SOFT_STAR_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPaletteMix: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
        uRiseSpeed: { value: CONFIG.WISH_SYSTEM.lanternRiseSpeed },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(this.lanternGeom, this.lanternMat);
    points.frustumCulled = false;
    this.group.add(points);
  }

  #buildFireworkPool() {
    const count = CONFIG.WISH_SYSTEM.fireworkPoolSize;
    this.fwCount = count;
    this.fwPositions = new Float32Array(count * 3);
    this.fwVelocities = new Float32Array(count * 3);
    this.fwColorA = new Float32Array(count * 3);
    this.fwColorB = new Float32Array(count * 3);
    this.fwAges = new Float32Array(count).fill(-1);
    this.fwLifetimes = new Float32Array(count).fill(CONFIG.WISH_SYSTEM.fireworkLifetime);
    this.fwSizes = new Float32Array(count);
    this.fwSeeds = new Float32Array(count);
    this.fwRadiances = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      this.fwSeeds[i] = Math.random();
    }

    this.fwGeom = new THREE.BufferGeometry();
    this.fwGeom.setAttribute('position', new THREE.BufferAttribute(this.fwPositions, 3));
    this.fwGeom.setAttribute('aColorA', new THREE.BufferAttribute(this.fwColorA, 3));
    this.fwGeom.setAttribute('aColorB', new THREE.BufferAttribute(this.fwColorB, 3));
    this.fwGeom.setAttribute('aAge', new THREE.BufferAttribute(this.fwAges, 1));
    this.fwGeom.setAttribute('aLifetime', new THREE.BufferAttribute(this.fwLifetimes, 1));
    this.fwGeom.setAttribute('aSize', new THREE.BufferAttribute(this.fwSizes, 1));
    this.fwGeom.setAttribute('aSeed', new THREE.BufferAttribute(this.fwSeeds, 1));
    this.fwGeom.setAttribute('aRadiance', new THREE.BufferAttribute(this.fwRadiances, 1));

    this.fwMat = new THREE.ShaderMaterial({
      vertexShader: FIREWORK_VERT,
      fragmentShader: SOFT_STAR_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPaletteMix: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(this.fwGeom, this.fwMat);
    points.frustumCulled = false;
    this.group.add(points);
  }

  triggerHarmonicWave() {
    this.waveHeight = -0.15;
    this.waveActive = true;
    this.nextAutoWaveAt = this.elapsed + CONFIG.WISH_SYSTEM.autoWaveInterval;
  }

  launchWish(worldPos = null) {
    this.wishCount += 1;
    const angle = (this.wishCount * 2.399963) % (Math.PI * 2);
    const lanternOrigin = worldPos
      ? new THREE.Vector3(worldPos.x, Math.max(-2.6, Math.min(2.6, worldPos.y)), worldPos.z)
      : new THREE.Vector3(Math.cos(angle) * (2.6 + Math.random() * 1.4), -1.6 + Math.random() * 1.4, Math.sin(angle) * 2.0);

    // 1. Spawn a 3D particle Wish Lantern from object pool
    const perLantern = CONFIG.WISH_SYSTEM.particlesPerLantern;
    const slot = this.nextLanternSlot;
    this.nextLanternSlot = (this.nextLanternSlot + 1) % CONFIG.WISH_SYSTEM.maxLanterns;
    const baseIdx = slot * perLantern;

    for (let p = 0; p < perLantern; p++) {
      const idx = baseIdx + p;
      const o3 = idx * 3;
      this.lanternOrigins[o3] = lanternOrigin.x;
      this.lanternOrigins[o3 + 1] = lanternOrigin.y;
      this.lanternOrigins[o3 + 2] = lanternOrigin.z;
      this.lanternBorn[idx] = this.elapsed;
    }
    this.lanternGeom.attributes.aLanternOrigin.needsUpdate = true;
    this.lanternGeom.attributes.aBornTime.needsUpdate = true;

    // 2. Spawn a dual-layer luxury willow stardust firework slightly above lantern
    const burstPos = worldPos
      ? new THREE.Vector3(worldPos.x, Math.max(-1.0, Math.min(5.2, worldPos.y + 0.4)), worldPos.z)
      : new THREE.Vector3(
          (Math.random() - 0.5) * 6.2,
          2.8 + Math.random() * 2.4,
          -1.8 + (Math.random() - 0.5) * 2.4
        );
    this.#spawnFirework(burstPos);

    // 3. Sweep a harmonic starlight wave up the tree
    this.triggerHarmonicWave();
  }

  #spawnFirework(origin) {
    const burstCount = CONFIG.WISH_SYSTEM.fireworkBurstCount;
    const paletteA = [
      new THREE.Color('#fff6e0'),
      new THREE.Color('#ffda8c'),
      new THREE.Color('#f7a896'),
      new THREE.Color('#e8566c'),
    ];
    const paletteB = [
      new THREE.Color('#f4fdff'),
      new THREE.Color('#80e8ff'),
      new THREE.Color('#74ffe0'),
      new THREE.Color('#a4b6ff'),
    ];

    for (let i = 0; i < burstCount; i++) {
      const idx = this.nextFwSlot;
      this.nextFwSlot = (this.nextFwSlot + 1) % this.fwCount;
      const o3 = idx * 3;

      const isInnerCore = i < burstCount * 0.28;
      // Golden-sphere distribution with gentle organic scatter
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const speed = isInnerCore
        ? 1.1 + Math.random() * 1.4
        : 2.3 + Math.random() * 2.4;

      this.fwPositions[o3] = origin.x;
      this.fwPositions[o3 + 1] = origin.y;
      this.fwPositions[o3 + 2] = origin.z;

      this.fwVelocities[o3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.fwVelocities[o3 + 1] = Math.cos(phi) * speed + 0.55;
      this.fwVelocities[o3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      const cIdx = isInnerCore ? 0 : 1 + Math.floor(Math.random() * 3);
      const cA = paletteA[cIdx];
      const cB = paletteB[cIdx];
      this.fwColorA[o3] = cA.r;
      this.fwColorA[o3 + 1] = cA.g;
      this.fwColorA[o3 + 2] = cA.b;

      this.fwColorB[o3] = cB.r;
      this.fwColorB[o3 + 1] = cB.g;
      this.fwColorB[o3 + 2] = cB.b;

      this.fwAges[idx] = 0.001;
      this.fwLifetimes[idx] = CONFIG.WISH_SYSTEM.fireworkLifetime * (0.78 + Math.random() * 0.42);
      this.fwSizes[idx] = isInnerCore ? 0.16 + Math.random() * 0.08 : 0.13 + Math.random() * 0.10;
      this.fwRadiances[idx] = isInnerCore ? 1.55 : 1.18 + Math.random() * 0.35;
    }

    this.fwGeom.attributes.aColorA.needsUpdate = true;
    this.fwGeom.attributes.aColorB.needsUpdate = true;
    this.fwGeom.attributes.aSize.needsUpdate = true;
    this.fwGeom.attributes.aLifetime.needsUpdate = true;
    this.fwGeom.attributes.aRadiance.needsUpdate = true;
  }

  setPixelRatio(pixelRatio) {
    this.pixelRatio = pixelRatio;
    this.lanternMat.uniforms.uPixelRatio.value = pixelRatio;
    this.fwMat.uniforms.uPixelRatio.value = pixelRatio;
  }

  update(dt, elapsed, paletteMix, audioPulse = 0) {
    this.elapsed = elapsed;
    this.lanternMat.uniforms.uTime.value = elapsed;
    this.lanternMat.uniforms.uPaletteMix.value = paletteMix;
    this.fwMat.uniforms.uTime.value = elapsed;
    this.fwMat.uniforms.uPaletteMix.value = paletteMix;

    // Harmonic upward starlight wave
    if (!this.waveActive && elapsed >= this.nextAutoWaveAt) {
      this.triggerHarmonicWave();
    }
    if (this.waveActive) {
      this.waveHeight += dt * CONFIG.WISH_SYSTEM.waveSpeed;
      if (this.waveHeight > 1.38) {
        this.waveActive = false;
        this.waveHeight = -1.5;
      }
    }
    this.waveUniforms.uWaveHeight.value = this.waveHeight;
    this.waveUniforms.uAudioPulse.value = audioPulse;

    // Advance active firework particles with silky air-drag & willow droop
    const drag = Math.exp(-1.55 * dt);
    const grav = CONFIG.WISH_SYSTEM.fireworkGravity;
    let anyActive = false;

    for (let i = 0; i < this.fwCount; i++) {
      const age = this.fwAges[i];
      if (age < 0) continue;
      const nextAge = age + dt;
      if (nextAge >= this.fwLifetimes[i]) {
        this.fwAges[i] = -1;
        anyActive = true;
        continue;
      }
      anyActive = true;
      this.fwAges[i] = nextAge;
      const o3 = i * 3;
      this.fwVelocities[o3] *= drag;
      this.fwVelocities[o3 + 1] = this.fwVelocities[o3 + 1] * drag - grav * dt;
      this.fwVelocities[o3 + 2] *= drag;

      this.fwPositions[o3] += this.fwVelocities[o3] * dt;
      this.fwPositions[o3 + 1] += this.fwVelocities[o3 + 1] * dt;
      this.fwPositions[o3 + 2] += this.fwVelocities[o3 + 2] * dt;
    }

    if (anyActive) {
      this.fwGeom.attributes.position.needsUpdate = true;
      this.fwGeom.attributes.aAge.needsUpdate = true;
    }
  }

  getDiagnostics() {
    return {
      wishCount: this.wishCount,
      waveActive: this.waveActive,
      waveHeight: Number(this.waveHeight.toFixed(2)),
    };
  }

  dispose() {
    this.lanternGeom.dispose();
    this.lanternMat.dispose();
    this.fwGeom.dispose();
    this.fwMat.dispose();
  }
}
