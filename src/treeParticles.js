import * as THREE from 'three';
import { CONFIG } from './config.js';
import {
  CANOPY_VERT,
  SOFT_STAR_FRAG,
  JEWEL_STAR_VERT,
  JEWEL_STAR_FRAG,
  SNOW_VERT,
  SNOW_FRAG,
  FIREFLY_VERT,
  METEOR_VERT,
} from './shaders.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function createRng(seed = 20261225) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toLinearColor(hex) {
  return new THREE.Color(hex);
}

function mixLinear(c1, c2, t) {
  return new THREE.Color().copy(c1).lerp(c2, t);
}

function writeVec3(arr, idx, x, y, z) {
  const o = idx * 3;
  arr[o] = x;
  arr[o + 1] = y;
  arr[o + 2] = z;
}

function writeColor(arr, idx, color) {
  const o = idx * 3;
  arr[o] = color.r;
  arr[o + 1] = color.g;
  arr[o + 2] = color.b;
}

function createNebulaPoint(rng, options = {}) {
  const {
    arms = CONFIG.nebula.arms,
    minR = CONFIG.nebula.minRadius,
    maxR = CONFIG.nebula.maxRadius,
    radialBias = 0.78,
    forcedArm = null,
    armTightness = 0.42,
    scatterScale = 1.0,
    centerY = CONFIG.camera.targetY,
  } = options;

  const arm = forcedArm !== null ? forcedArm : Math.floor(rng() * arms);
  const u = Math.pow(rng(), radialBias);
  const r = minR + u * (maxR - minR);

  const armBaseAngle = (arm / arms) * Math.PI * 2;
  const spiralTwist = r * armTightness;
  const angularSpread = ((rng() + rng() - 1.0) * 0.55 + (rng() - 0.5) * 0.25) * scatterScale;
  const angle = armBaseAngle + spiralTwist + angularSpread;

  const radialJitter = (rng() - 0.5) * 0.65 * scatterScale;
  const rr = Math.max(0.2, r + radialJitter);

  let x = Math.cos(angle) * rr;
  let z = Math.sin(angle) * rr;
  let y = (rng() + rng() - 1.0) * (1.35 * Math.exp(-rr * 0.08) + 0.28) * scatterScale;

  // Apply gentle galactic disc tilt
  const tx = CONFIG.nebula.tiltX;
  const tz = CONFIG.nebula.tiltZ;
  const y1 = y * Math.cos(tx) - z * Math.sin(tx);
  const z1 = y * Math.sin(tx) + z * Math.cos(tx);
  const x2 = x * Math.cos(tz) - y1 * Math.sin(tz);
  const y2 = x * Math.sin(tz) + y1 * Math.cos(tz);

  return [x2, y2 + centerY, z1];
}

function computeTreeContourRadius(h, theta) {
  const { baseRadius, tiers } = CONFIG.tree;
  const tierPhase = (h * tiers) % 1.0;
  const tierFlare = 0.76 + 0.28 * (1.0 - tierPhase);
  const boughLobe = 1.0 + 0.11 * Math.sin(theta * 5.0 + h * 9.5);
  return baseRadius * Math.pow(Math.max(0.0, 1.0 - h), 0.91) * tierFlare * boughLobe;
}

export class TreeParticleSystem {
  constructor(pixelRatio = 1, pointerUniforms = null, orbUniforms = null, waveUniforms = null) {
    this.group = new THREE.Group();
    this.materials = [];
    this.geometries = [];
    this.rng = createRng(20261225);

    this.palA = this.#resolvePalette(CONFIG.palettes.champagne);
    this.palB = this.#resolvePalette(CONFIG.palettes.aurora);

    this.pointerUniforms = pointerUniforms || {
      uPointerPos: { value: new THREE.Vector3() },
      uPointerActive: { value: 0 },
      uPointerRadius: { value: CONFIG.MAGIC_WAND.influenceRadius },
      uPointerRepel: { value: CONFIG.MAGIC_WAND.repelStrength },
      uPointerSwirl: { value: CONFIG.MAGIC_WAND.swirlStrength },
      uPointerGlow: { value: CONFIG.MAGIC_WAND.glowBoost },
    };

    this.orbUniforms = orbUniforms || {
      uOrbCenter: { value: new THREE.Vector3() },
      uOrbStrength: { value: 0 },
      uOrbRadius: { value: CONFIG.GRAVITY_ORB.maxOrbRadius },
      uOrbPhase: { value: 0 },
      uOrbBurst: { value: 0 },
      uOrbBurstStrength: { value: CONFIG.GRAVITY_ORB.burstImpulse },
      uOrbCoreGlow: { value: 0 },
    };

    this.waveUniforms = waveUniforms || {
      uWaveHeight: { value: -1.5 },
      uAudioPulse: { value: 0 },
    };

    this.sharedUniforms = {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uPaletteMix: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uNebulaSpin: { value: CONFIG.nebula.spinSpeed },
      uSizeScale: { value: 1.0 },
      uCustomTint: { value: new THREE.Color('#f3cf8a') },
      uTintMix: { value: 0.0 },
      uSpiralTwist: { value: 0.0 },
    };

    this.targetTintColor = new THREE.Color('#f3cf8a');
    this.targetTintMix = 0.0;
    this.targetSpiralTwist = 0.0;
    this.snowPoints = null;

    this.#buildCanopyLayer();
    this.#buildRibbonLayer();
    this.#buildOrnamentLayer();
    this.#buildTopStarLayer();
    this.#buildSnowLayer();
    this.#buildReflectionLayer();
    this.#buildFireflyLayer();
    this.#buildMeteorLayer();
  }

  #resolvePalette(p) {
    return {
      coreGold: toLinearColor(p.coreGold),
      coreIvory: toLinearColor(p.coreIvory),
      pineDark: toLinearColor(p.pineDark),
      pineMid: toLinearColor(p.pineMid),
      pineHighlight: toLinearColor(p.pineHighlight),
      accentGold: toLinearColor(p.accentGold),
      accentAmber: toLinearColor(p.accentAmber),
      ribbonA: toLinearColor(p.ribbonA),
      ribbonB: toLinearColor(p.ribbonB),
      ribbonC: toLinearColor(p.ribbonC),
      ornamentGold: toLinearColor(p.ornamentGold),
      ornamentRuby: toLinearColor(p.ornamentRuby),
      ornamentIce: toLinearColor(p.ornamentIce),
      ornamentRose: toLinearColor(p.ornamentRose),
      starCore: toLinearColor(p.starCore),
      starTip: toLinearColor(p.starTip),
      snow: toLinearColor(p.snow),
      reflection: toLinearColor(p.reflection),
      fireflyA: toLinearColor(p.fireflyA),
      fireflyB: toLinearColor(p.fireflyB),
    };
  }

  #createPointMaterial(vertexShader, fragmentShader, extraUniforms = {}) {
    const mat = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: this.sharedUniforms.uTime,
        uMorph: this.sharedUniforms.uMorph,
        uPaletteMix: this.sharedUniforms.uPaletteMix,
        uPixelRatio: this.sharedUniforms.uPixelRatio,
        uNebulaSpin: this.sharedUniforms.uNebulaSpin,
        uSizeScale: this.sharedUniforms.uSizeScale,
        uCustomTint: this.sharedUniforms.uCustomTint,
        uTintMix: this.sharedUniforms.uTintMix,
        uSpiralTwist: this.sharedUniforms.uSpiralTwist,
        ...this.pointerUniforms,
        ...this.orbUniforms,
        ...this.waveUniforms,
        ...extraUniforms,
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.materials.push(mat);
    return mat;
  }

  #buildCanopyLayer() {
    const count = CONFIG.particles.canopyCount;
    const { height, baseY } = CONFIG.tree;
    const rng = this.rng;

    const positions = new Float32Array(count * 3);
    const nebulaPos = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const freqs = new Float32Array(count);
    const seeds = new Float32Array(count);
    const radiances = new Float32Array(count);
    const ribbonT = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const u = (i + rng() * 0.85) / count;
      const h = 1.0 - Math.pow(1.0 - u, 0.72);
      const theta = i * GOLDEN_ANGLE + (rng() - 0.5) * 0.48;
      const contourR = computeTreeContourRadius(h, theta);

      const zonePick = rng();
      let rFrac;
      let colA;
      let colB;
      let size;
      let rad;

      if (zonePick < 0.20) {
        // Inner warm glowing core
        rFrac = 0.06 + 0.38 * Math.sqrt(rng());
        const t = rng();
        colA = mixLinear(this.palA.coreGold, this.palA.coreIvory, t);
        colB = mixLinear(this.palB.coreGold, this.palB.coreIvory, t);
        size = 0.13 + rng() * 0.11;
        rad = 0.46 + rng() * 0.26;
      } else if (zonePick < 0.85) {
        // Layered spruce boughs
        rFrac = 0.38 + 0.60 * Math.sqrt(rng());
        const radialMix = Math.min(1.0, Math.max(0.0, (rFrac - 0.38) / 0.60));
        if (radialMix < 0.65) {
          const t = radialMix / 0.65;
          colA = mixLinear(this.palA.pineDark, this.palA.pineMid, t);
          colB = mixLinear(this.palB.pineDark, this.palB.pineMid, t);
        } else {
          const t = (radialMix - 0.65) / 0.35;
          colA = mixLinear(this.palA.pineMid, this.palA.pineHighlight, t * 0.85);
          colB = mixLinear(this.palB.pineMid, this.palB.pineHighlight, t * 0.85);
        }
        size = 0.10 + rng() * 0.10;
        rad = 0.32 + rng() * 0.24;
      } else {
        // Outer luminous fairy dust along branch tips
        rFrac = 0.90 + 0.16 * rng();
        const t = rng();
        colA = mixLinear(this.palA.accentGold, this.palA.accentAmber, t);
        colB = mixLinear(this.palB.accentGold, this.palB.accentAmber, t);
        size = 0.11 + rng() * 0.11;
        rad = 0.78 + rng() * 0.38;
      }

      const r = contourR * rFrac;
      const droop = 0.15 * rFrac * (1.0 - h * 0.45);
      const x = Math.cos(theta) * r + (rng() - 0.5) * 0.08;
      const z = Math.sin(theta) * r + (rng() - 0.5) * 0.08;
      const y = baseY + h * height - droop + (rng() - 0.5) * 0.09;

      writeVec3(positions, i, x, y, z);

      const [nx, ny, nz] = createNebulaPoint(rng, {
        minR: zonePick < 0.28 ? 0.65 : CONFIG.nebula.minRadius * 0.65,
        maxR: zonePick < 0.28 ? 5.2 : CONFIG.nebula.maxRadius,
        radialBias: zonePick < 0.28 ? 1.15 : 0.78,
        scatterScale: zonePick > 0.85 ? 1.25 : 0.95,
      });
      writeVec3(nebulaPos, i, nx, ny, nz);

      writeColor(colorA, i, colA);
      writeColor(colorB, i, colB);

      sizes[i] = size;
      phases[i] = rng() * Math.PI * 2;
      freqs[i] = 0.9 + rng() * 2.4;
      seeds[i] = Math.min(1.0, Math.max(0.0, h * 0.7 + rng() * 0.3));
      radiances[i] = rad;
      ribbonT[i] = 0.0;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPos, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aFreq', new THREE.BufferAttribute(freqs, 1));
    geom.setAttribute('aMorphSeed', new THREE.BufferAttribute(seeds, 1));
    geom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));
    geom.setAttribute('aRibbonT', new THREE.BufferAttribute(ribbonT, 1));

    const mat = this.#createPointMaterial(CANOPY_VERT, SOFT_STAR_FRAG, {
      uMode: { value: 0.0 },
      uMaxPointSize: { value: 42.0 },
    });

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    this.geometries.push(geom);
    this.group.add(points);
  }

  #buildRibbonLayer() {
    const count = CONFIG.particles.ribbonCount;
    const strandCount = 3;
    const perStrand = Math.floor(count / strandCount);
    const { height, baseY, baseRadius, ribbonTurns } = CONFIG.tree;
    const rng = this.rng;

    const positions = new Float32Array(count * 3);
    const nebulaPos = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const freqs = new Float32Array(count);
    const seeds = new Float32Array(count);
    const radiances = new Float32Array(count);
    const ribbonT = new Float32Array(count);

    const strandColsA = [this.palA.ribbonA, this.palA.ribbonB, this.palA.ribbonC];
    const strandColsB = [this.palB.ribbonA, this.palB.ribbonB, this.palB.ribbonC];

    for (let i = 0; i < count; i++) {
      const strand = Math.min(strandCount - 1, Math.floor(i / perStrand));
      const localIdx = i - strand * perStrand;
      const t = (localIdx + rng() * 0.6) / perStrand;
      const h = 0.02 + t * 0.92;
      const angle = t * ribbonTurns * Math.PI * 2 + (strand * Math.PI * 2) / strandCount;

      const coneR = baseRadius * Math.pow(Math.max(0.0, 1.0 - h), 0.89) * (1.04 + strand * 0.022);
      const r = coneR + (rng() - 0.5) * 0.095;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = baseY + h * height + (rng() - 0.5) * 0.13;

      writeVec3(positions, i, x, y, z);

      const [nx, ny, nz] = createNebulaPoint(rng, {
        arms: strandCount,
        forcedArm: strand,
        minR: 2.1,
        maxR: CONFIG.nebula.maxRadius * 1.06,
        radialBias: 0.88,
        armTightness: 0.48,
        scatterScale: 0.40,
      });
      writeVec3(nebulaPos, i, nx, ny, nz);

      const colA = strandColsA[strand];
      const colB = strandColsB[strand];
      writeColor(colorA, i, mixLinear(colA, this.palA.coreIvory, rng() * 0.30));
      writeColor(colorB, i, mixLinear(colB, this.palB.coreIvory, rng() * 0.30));

      sizes[i] = 0.135 + rng() * 0.115;
      phases[i] = rng() * Math.PI * 2;
      freqs[i] = 1.5 + rng() * 1.9;
      seeds[i] = Math.min(1.0, t * 0.78 + rng() * 0.22);
      radiances[i] = 1.02 + rng() * 0.38;
      ribbonT[i] = t;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPos, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aFreq', new THREE.BufferAttribute(freqs, 1));
    geom.setAttribute('aMorphSeed', new THREE.BufferAttribute(seeds, 1));
    geom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));
    geom.setAttribute('aRibbonT', new THREE.BufferAttribute(ribbonT, 1));

    const mat = this.#createPointMaterial(CANOPY_VERT, SOFT_STAR_FRAG, {
      uMode: { value: 1.0 },
      uMaxPointSize: { value: 44.0 },
    });

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    this.geometries.push(geom);
    this.group.add(points);
  }

  #buildOrnamentLayer() {
    const count = CONFIG.particles.ornamentCount;
    const { height, baseY } = CONFIG.tree;
    const rng = this.rng;

    const positions = new Float32Array(count * 3);
    const nebulaPos = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const freqs = new Float32Array(count);
    const seeds = new Float32Array(count);
    const radiances = new Float32Array(count);
    const flares = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const h = 0.08 + 0.82 * (1.0 - Math.pow(1.0 - u, 0.78));
      const theta = i * GOLDEN_ANGLE * 1.7 + (rng() - 0.5) * 0.25;
      const contourR = computeTreeContourRadius(h, theta);
      const r = contourR * (0.97 + rng() * 0.08);

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = baseY + h * height - 0.08;
      writeVec3(positions, i, x, y, z);

      const [nx, ny, nz] = createNebulaPoint(rng, {
        minR: 3.2,
        maxR: CONFIG.nebula.maxRadius * 0.96,
        radialBias: 0.82,
        scatterScale: 0.85,
      });
      writeVec3(nebulaPos, i, nx, ny, nz);

      const pick = rng();
      let colA;
      let colB;
      if (pick < 0.40) {
        colA = this.palA.ornamentGold;
        colB = this.palB.ornamentGold;
      } else if (pick < 0.64) {
        colA = this.palA.ornamentRuby;
        colB = this.palB.ornamentRuby;
      } else if (pick < 0.84) {
        colA = this.palA.ornamentIce;
        colB = this.palB.ornamentIce;
      } else {
        colA = this.palA.ornamentRose;
        colB = this.palB.ornamentRose;
      }
      writeColor(colorA, i, colA);
      writeColor(colorB, i, colB);

      sizes[i] = 0.33 + rng() * 0.17;
      phases[i] = rng() * Math.PI * 2;
      freqs[i] = 1.2 + rng() * 1.8;
      seeds[i] = Math.min(1.0, h * 0.65 + rng() * 0.35);
      radiances[i] = 1.24 + rng() * 0.46;
      flares[i] = 0.48 + rng() * 0.37;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPos, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aFreq', new THREE.BufferAttribute(freqs, 1));
    geom.setAttribute('aMorphSeed', new THREE.BufferAttribute(seeds, 1));
    geom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));
    geom.setAttribute('aFlare', new THREE.BufferAttribute(flares, 1));

    const mat = this.#createPointMaterial(JEWEL_STAR_VERT, JEWEL_STAR_FRAG, {
      uMaxPointSize: { value: 56.0 },
    });

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    this.geometries.push(geom);
    this.group.add(points);
  }

  #buildTopStarLayer() {
    const count = CONFIG.particles.topStarCount;
    const apexY = CONFIG.tree.baseY + CONFIG.tree.height + 0.28;
    const rng = this.rng;

    const positions = new Float32Array(count * 3);
    const nebulaPos = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const freqs = new Float32Array(count);
    const seeds = new Float32Array(count);
    const radiances = new Float32Array(count);
    const flares = new Float32Array(count);

    // Precompute 10 vertices of a classic 5-pointed star in XY
    const outerR = 0.64;
    const innerR = 0.25;
    const depthZ = 0.18;
    const starVertices = [];
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5 + Math.PI / 2;
      const r = k % 2 === 0 ? outerR : innerR;
      starVertices.push([Math.cos(a) * r, Math.sin(a) * r]);
    }

    for (let i = 0; i < count; i++) {
      const role = rng();
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let rad = 1.4;
      let size = 0.16;
      let flare = 0.55;
      let tColor = 0.3;

      if (role < 0.56) {
        // Faceted 3D polygram star triangles (front & back extruded pyramid facets)
        const seg = Math.floor(rng() * 10);
        const v1 = starVertices[seg];
        const v2 = starVertices[(seg + 1) % 10];
        const zSign = rng() < 0.5 ? 1 : -1;

        // Sample point inside triangle (0,0,zApex) - (v1,0) - (v2,0)
        let u1 = rng();
        let u2 = rng();
        if (u1 + u2 > 1.0) {
          u1 = 1.0 - u1;
          u2 = 1.0 - u2;
        }
        // Bias slightly toward outer ridge edges for crisp star silhouette
        const edgeBias = rng() < 0.45 ? 0.85 : 1.0;
        const w0 = (1.0 - u1 - u2) * edgeBias;
        const w1 = u1;
        const w2 = u2;
        const sum = w0 + w1 + w2;

        sx = (w1 * v1[0] + w2 * v2[0]) / sum;
        sy = (w1 * v1[1] + w2 * v2[1]) / sum;
        sz = ((w0 * depthZ) / sum) * zSign;
        tColor = 1.0 - w0 / sum;
        rad = 1.05 + (1.0 - tColor) * 0.40;
        size = 0.115 + rng() * 0.085;
        flare = 0.36 + (1.0 - tColor) * 0.38;
      } else if (role < 0.78) {
        // Radiant incandescent core cluster
        const theta = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        const r = Math.pow(rng(), 1.5) * 0.24;
        sx = r * Math.sin(phi) * Math.cos(theta);
        sy = r * Math.cos(phi);
        sz = r * Math.sin(phi) * Math.sin(theta);
        tColor = 0.06;
        rad = 1.32 + rng() * 0.38;
        size = 0.16 + rng() * 0.11;
        flare = 0.78;
      } else if (role < 0.90) {
        // Subtle axial volumetric light rays radiating from the star
        const axisPick = rng();
        const dist = 0.30 + Math.pow(rng(), 1.35) * 1.15;
        const sign = rng() < 0.5 ? 1 : -1;
        if (axisPick < 0.48) {
          sx = sign * dist;
          sy = (rng() - 0.5) * 0.06;
          sz = (rng() - 0.5) * 0.06;
        } else if (axisPick < 0.82) {
          sx = (rng() - 0.5) * 0.06;
          sy = sign * dist * 0.88;
          sz = (rng() - 0.5) * 0.06;
        } else {
          const diag = sign * dist * 0.58;
          sx = diag;
          sy = (rng() < 0.5 ? 1 : -1) * diag;
          sz = (rng() - 0.5) * 0.08;
        }
        const falloff = Math.max(0.0, 1.0 - dist / 1.48);
        tColor = 0.45 + 0.45 * (1.0 - falloff);
        rad = 0.45 + falloff * 0.72;
        size = 0.10 + falloff * 0.11;
        flare = 0.65;
      } else {
        // Breathing outer starlight halo
        const theta = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        const r = 0.28 + rng() * 0.56;
        sx = r * Math.sin(phi) * Math.cos(theta);
        sy = r * Math.cos(phi);
        sz = r * Math.sin(phi) * Math.sin(theta);
        tColor = 0.75;
        rad = 0.60 + rng() * 0.36;
        size = 0.13 + rng() * 0.14;
        flare = 0.88;
      }

      writeVec3(positions, i, sx, apexY + sy, sz);

      // Morph into luminous galactic pulsar core at nebula center
      const gTheta = rng() * Math.PI * 2;
      const gPhi = Math.acos(2 * rng() - 1);
      const gR = Math.pow(rng(), 1.65) * 1.65;
      const gx = gR * Math.sin(gPhi) * Math.cos(gTheta);
      const gy = CONFIG.camera.targetY + gR * Math.cos(gPhi) * 0.55;
      const gz = gR * Math.sin(gPhi) * Math.sin(gTheta);
      writeVec3(nebulaPos, i, gx, gy, gz);

      writeColor(colorA, i, mixLinear(this.palA.starCore, this.palA.starTip, tColor));
      writeColor(colorB, i, mixLinear(this.palB.starCore, this.palB.starTip, tColor));

      sizes[i] = size;
      phases[i] = rng() * Math.PI * 2;
      freqs[i] = 1.8 + rng() * 1.8;
      seeds[i] = 0.08 + rng() * 0.25;
      radiances[i] = rad;
      flares[i] = flare;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPos, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aFreq', new THREE.BufferAttribute(freqs, 1));
    geom.setAttribute('aMorphSeed', new THREE.BufferAttribute(seeds, 1));
    geom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));
    geom.setAttribute('aFlare', new THREE.BufferAttribute(flares, 1));

    const mat = this.#createPointMaterial(JEWEL_STAR_VERT, JEWEL_STAR_FRAG, {
      uMaxPointSize: { value: 64.0 },
    });

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    this.geometries.push(geom);
    this.group.add(points);
  }

  #buildSnowLayer() {
    const count = CONFIG.particles.snowCount;
    const rng = this.rng;
    const minY = -5.5;
    const maxY = 13.5;

    const positions = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const drifts = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const r = 2.0 + Math.sqrt(rng()) * 18.0;
      const theta = rng() * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = minY + rng() * (maxY - minY);

      writeVec3(positions, i, x, y, z);
      writeColor(colorA, i, this.palA.snow);
      writeColor(colorB, i, this.palB.snow);

      sizes[i] = 0.08 + rng() * 0.14;
      speeds[i] = 0.36 + rng() * 0.68;
      phases[i] = rng() * Math.PI * 2;
      drifts[i] = 0.18 + rng() * 0.42;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 1));

    const mat = this.#createPointMaterial(SNOW_VERT, SNOW_FRAG, {
      uMinY: { value: minY },
      uMaxY: { value: maxY },
      uMaxPointSize: { value: 68.0 },
    });

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    this.snowPoints = points;
    this.geometries.push(geom);
    this.group.add(points);
  }

  #buildReflectionLayer() {
    const count = CONFIG.particles.reflectionCount;
    const floorY = CONFIG.tree.baseY - 0.15;
    const rng = this.rng;

    const positions = new Float32Array(count * 3);
    const nebulaPos = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const freqs = new Float32Array(count);
    const seeds = new Float32Array(count);
    const radiances = new Float32Array(count);
    const ribbonT = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const u = Math.pow(rng(), 0.72);
      const r = 0.12 + u * 4.5;
      const theta = i * GOLDEN_ANGLE + (rng() - 0.5) * 0.35;

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = floorY + (rng() - 0.5) * 0.04;
      writeVec3(positions, i, x, y, z);

      const [nx, ny, nz] = createNebulaPoint(rng, {
        minR: 4.0,
        maxR: CONFIG.nebula.maxRadius * 1.05,
        radialBias: 0.9,
        scatterScale: 1.35,
      });
      writeVec3(nebulaPos, i, nx, ny, nz);

      const falloff = Math.exp(-r * 0.42);
      writeColor(colorA, i, mixLinear(this.palA.pineMid, this.palA.reflection, 0.5 + 0.5 * falloff));
      writeColor(colorB, i, mixLinear(this.palB.pineMid, this.palB.reflection, 0.5 + 0.5 * falloff));

      sizes[i] = 0.12 + rng() * 0.12;
      phases[i] = rng() * Math.PI * 2;
      freqs[i] = 0.8 + rng() * 1.4;
      seeds[i] = u * 0.65 + rng() * 0.35;
      radiances[i] = 0.22 + falloff * 0.45;
      ribbonT[i] = 0.0;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPos, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aFreq', new THREE.BufferAttribute(freqs, 1));
    geom.setAttribute('aMorphSeed', new THREE.BufferAttribute(seeds, 1));
    geom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));
    geom.setAttribute('aRibbonT', new THREE.BufferAttribute(ribbonT, 1));

    const mat = this.#createPointMaterial(CANOPY_VERT, SOFT_STAR_FRAG, {
      uMode: { value: 2.0 },
      uMaxPointSize: { value: 36.0 },
    });

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    this.geometries.push(geom);
    this.group.add(points);
  }

  #buildFireflyLayer() {
    const count = CONFIG.particles.fireflyCount;
    const rng = this.rng;
    const minY = -4.2;
    const maxY = 7.4;

    const positions = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const radii = new Float32Array(count);
    const radiances = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const y = minY + rng() * (maxY - minY);
      const r = 1.4 + Math.pow(rng(), 0.82) * 3.9;
      const phase = rng() * Math.PI * 2;
      writeVec3(positions, i, Math.cos(phase) * r, y, Math.sin(phase) * r);

      const mixT = rng();
      writeColor(colorA, i, mixLinear(this.palA.fireflyA, this.palA.fireflyB, mixT));
      writeColor(colorB, i, mixLinear(this.palB.fireflyA, this.palB.fireflyB, mixT));

      sizes[i] = 0.10 + rng() * 0.13;
      speeds[i] = 0.25 + rng() * 0.42;
      phases[i] = phase;
      radii[i] = r;
      radiances[i] = 0.82 + rng() * 0.48;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    geom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));

    const mat = this.#createPointMaterial(FIREFLY_VERT, SOFT_STAR_FRAG, {
      uMinY: { value: minY },
      uMaxY: { value: maxY },
      uMaxPointSize: { value: 38.0 },
    });

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    this.geometries.push(geom);
    this.group.add(points);
  }

  #buildMeteorLayer() {
    const meteorCount = CONFIG.particles.meteorCount;
    const trailSteps = 28;
    const total = meteorCount * trailSteps;
    const rng = this.rng;

    const positions = new Float32Array(total * 3);
    const starts = new Float32Array(total * 3);
    const velocities = new Float32Array(total * 3);
    const tailTs = new Float32Array(total);
    const cycleOffsets = new Float32Array(total);
    const cyclePeriods = new Float32Array(total);
    const sizes = new Float32Array(total);

    for (let m = 0; m < meteorCount; m++) {
      const dirSign = m % 2 === 0 ? 1 : -1;
      const sx = dirSign * (-12.5 - rng() * 5.5);
      const sy = 6.8 + rng() * 5.2;
      const sz = -15.5 - rng() * 8.5;

      const vx = dirSign * (13.0 + rng() * 5.5);
      const vy = -(5.5 + rng() * 3.5);
      const vz = (rng() - 0.5) * 1.8;

      const cyclePeriod = 7.2 + rng() * 5.8;
      const cycleOffset = (m / meteorCount) * cyclePeriod + rng() * 1.6;
      const headSize = 0.58 + rng() * 0.28;

      for (let s = 0; s < trailSteps; s++) {
        const idx = m * trailSteps + s;
        const tailT = s / (trailSteps - 1);
        writeVec3(positions, idx, sx, sy, sz);
        writeVec3(starts, idx, sx, sy, sz);
        writeVec3(velocities, idx, vx, vy, vz);
        tailTs[idx] = tailT;
        cycleOffsets[idx] = cycleOffset;
        cyclePeriods[idx] = cyclePeriod;
        sizes[idx] = headSize;
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aStart', new THREE.BufferAttribute(starts, 3));
    geom.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
    geom.setAttribute('aTailT', new THREE.BufferAttribute(tailTs, 1));
    geom.setAttribute('aCycleOffset', new THREE.BufferAttribute(cycleOffsets, 1));
    geom.setAttribute('aCyclePeriod', new THREE.BufferAttribute(cyclePeriods, 1));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const mat = this.#createPointMaterial(METEOR_VERT, SOFT_STAR_FRAG);

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    this.geometries.push(geom);
    this.group.add(points);
  }

  setPixelRatio(pixelRatio) {
    this.sharedUniforms.uPixelRatio.value = pixelRatio;
  }

  setDiyVisuals({ sizeScale, customTintHex, tintMix, showSnow, spiralTwist } = {}) {
    if (typeof sizeScale === 'number') {
      this.sharedUniforms.uSizeScale.value = Math.min(1.5, Math.max(0.6, sizeScale));
    }
    if (typeof customTintHex === 'string') {
      this.targetTintColor.set(customTintHex);
    }
    if (typeof tintMix === 'number') {
      this.targetTintMix = Math.min(1, Math.max(0, tintMix));
    }
    if (typeof showSnow === 'boolean' && this.snowPoints) {
      this.snowPoints.visible = showSnow;
    }
    if (typeof spiralTwist === 'number') {
      this.targetSpiralTwist = Math.min(2.6, Math.max(0, spiralTwist));
    }
  }

  update(elapsed, morphValue, paletteMix, dt = 0.016) {
    this.sharedUniforms.uTime.value = elapsed;
    this.sharedUniforms.uMorph.value = morphValue;
    this.sharedUniforms.uPaletteMix.value = paletteMix;
    const smoothAlpha = 1 - Math.exp(-5.0 * dt);
    this.sharedUniforms.uCustomTint.value.lerp(this.targetTintColor, smoothAlpha);
    this.sharedUniforms.uTintMix.value += (this.targetTintMix - this.sharedUniforms.uTintMix.value) * smoothAlpha;
    this.sharedUniforms.uSpiralTwist.value +=
      (this.targetSpiralTwist - this.sharedUniforms.uSpiralTwist.value) * smoothAlpha;
  }

  dispose() {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
