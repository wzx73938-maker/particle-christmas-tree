import * as THREE from 'three';
import { CONFIG } from './config.js';
import { TEXT_PARTICLE_VERT, SOFT_STAR_FRAG, PHOTO_CARD_VERT, PHOTO_CARD_FRAG } from './shaders.js';

const MODE_SEQUENCE = ['both', 'photos', 'text', 'off'];
const MODE_LABELS = {
  both: '混合',
  photos: '照片',
  text: '文字',
  off: '关闭',
};

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 0.0001), 0, 1);
  return t * t * (3 - 2 * t);
}

function shortestAngleDiff(current, target) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function createRng(seed = 88421) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class EasterEggManager {
  constructor(pixelRatio = 1, pointerUniforms = null, orbUniforms = null) {
    this.group = new THREE.Group();
    this.pixelRatio = pixelRatio;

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

    const eggCfg = CONFIG.NEBULA_EASTER_EGG;
    this.mode = MODE_SEQUENCE.includes(eggCfg.mode) ? eggCfg.mode : 'both';
    this.blessingLines = [...eggCfg.blessingText];

    this.textGroup = new THREE.Group();
    this.photoGroup = new THREE.Group();
    this.group.add(this.textGroup);
    this.group.add(this.photoGroup);

    // Text state
    this.textGeometry = null;
    this.textMaterial = null;
    this.textPoints = null;
    this.textParticleCount = 0;
    this.textMorph = 0;
    this.textVisibility = this.#isTextEnabled() ? 1 : 0;

    // Photo wall state
    this.cardGeometry = new THREE.PlaneGeometry(eggCfg.photos.cardWidth, eggCfg.photos.cardHeight);
    this.photoCards = [];
    this.objectUrls = [];
    this.disposedTextureCount = 0;
    this.focusedCardIndex = -1;
    this.loadGeneration = 0;
    this.photoOrbitOffset = 0;

    this.#buildTextParticles(this.blessingLines);
    if (Array.isArray(eggCfg.photoUrls) && eggCfg.photoUrls.length > 0) {
      this.setPhotosFromUrls(eggCfg.photoUrls);
    } else {
      this.#buildPresetPhotos();
    }
  }

  #isTextEnabled() {
    return this.mode === 'text' || this.mode === 'both';
  }

  #isPhotosEnabled() {
    return this.mode === 'photos' || this.mode === 'both';
  }

  getModeLabel() {
    return MODE_LABELS[this.mode] || MODE_LABELS.both;
  }

  setMode(mode) {
    if (!MODE_SEQUENCE.includes(mode)) return this.mode;
    this.mode = mode;
    return this.mode;
  }

  cycleMode() {
    const idx = MODE_SEQUENCE.indexOf(this.mode);
    this.mode = MODE_SEQUENCE[(idx + 1) % MODE_SEQUENCE.length];
    return this.mode;
  }

  setPixelRatio(pixelRatio) {
    this.pixelRatio = pixelRatio;
    if (this.textMaterial) {
      this.textMaterial.uniforms.uPixelRatio.value = pixelRatio;
    }
  }

  setBlessingText(lines) {
    const normalized = Array.isArray(lines)
      ? lines.map((s) => String(s).trim()).filter(Boolean)
      : [String(lines || '').trim()].filter(Boolean);
    if (normalized.length === 0) return;
    this.blessingLines = normalized;
    this.#buildTextParticles(this.blessingLines);
  }

  #buildTextParticles(lines) {
    // Clean up previous geometry cleanly
    if (this.textGeometry) {
      this.textGeometry.dispose();
      this.textGeometry = null;
    }

    const canvasW = 1024;
    const canvasH = 440;
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const fontFamily = CONFIG.NEBULA_EASTER_EGG.text.fontFamily;
    const lineCount = lines.length;
    const baseSize = lineCount === 1 ? 116 : lineCount === 2 ? 96 : 74;

    const lineSpecs = lines.map((line, idx) => {
      let fontSize = idx === 0 ? baseSize : Math.round(baseSize * 0.86);
      ctx.font = `600 ${fontSize}px ${fontFamily}`;
      const maxWidth = canvasW - 96;
      const measured = ctx.measureText(line).width;
      if (measured > maxWidth && measured > 0) {
        fontSize = Math.max(32, Math.floor((fontSize * maxWidth) / measured));
      }
      return { line, fontSize };
    });

    const totalHeight = lineSpecs.reduce((acc, s) => acc + s.fontSize * 1.24, 0);
    let cursorY = (canvasH - totalHeight) * 0.5;
    for (const spec of lineSpecs) {
      const lineH = spec.fontSize * 1.24;
      ctx.font = `600 ${spec.fontSize}px ${fontFamily}`;
      ctx.fillText(spec.line, canvasW * 0.5, cursorY + lineH * 0.5);
      cursorY += lineH;
    }

    const imgData = ctx.getImageData(0, 0, canvasW, canvasH).data;
    const rawPixels = [];
    for (let y = 0; y < canvasH; y += 2) {
      for (let x = 0; x < canvasW; x += 2) {
        const alpha = imgData[(y * canvasW + x) * 4 + 3];
        if (alpha > 88) {
          rawPixels.push([x, y, alpha / 255]);
        }
      }
    }

    if (rawPixels.length === 0) {
      // Fallback if user entered invisible/unsupported characters
      this.textLines = ['Merry Christmas', '2026'];
      return this.#buildTextParticles();
    }

    const maxParticles = CONFIG.NEBULA_EASTER_EGG.text.maxParticles;
    const stride = Math.max(1, Math.ceil(rawPixels.length / maxParticles));
    const sampled = [];
    for (let i = 0; i < rawPixels.length; i += stride) {
      sampled.push(rawPixels[i]);
    }

    const count = sampled.length;
    this.textParticleCount = count;

    const rng = createRng(42026);
    const { worldWidth, zDepth } = CONFIG.NEBULA_EASTER_EGG.text;
    const worldHeight = worldWidth * (canvasH / canvasW);
    const { height: treeH, baseY: treeBaseY, baseRadius: treeR } = CONFIG.tree;

    const positions = new Float32Array(count * 3);
    const textPos = new Float32Array(count * 3);
    const colorA = new Float32Array(count * 3);
    const colorB = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const freqs = new Float32Array(count);
    const seeds = new Float32Array(count);
    const radiances = new Float32Array(count);

    const palA = CONFIG.palettes.champagne;
    const palB = CONFIG.palettes.aurora;
    const cGoldA = new THREE.Color(palA.coreGold);
    const cIvoryA = new THREE.Color(palA.coreIvory);
    const cGoldB = new THREE.Color(palB.starTip);
    const cIvoryB = new THREE.Color(palB.coreIvory);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const [px, py, alpha] = sampled[i];
      const o = i * 3;

      // Tree resting position embedded inside the canopy spiral
      const h = 0.08 + 0.84 * rng();
      const theta = i * 2.3999632 + rng() * 0.4;
      const r = treeR * Math.pow(1 - h, 0.91) * (0.25 + 0.65 * Math.sqrt(rng()));
      positions[o] = Math.cos(theta) * r;
      positions[o + 1] = treeBaseY + h * treeH;
      positions[o + 2] = Math.sin(theta) * r;

      // Target 3D text position (centered around local Y=0; vertical offset applied on textGroup)
      const nx = px / canvasW - 0.5;
      const ny = 0.5 - py / canvasH;
      textPos[o] = nx * worldWidth + (rng() - 0.5) * 0.02;
      textPos[o + 1] = ny * worldHeight + (rng() - 0.5) * 0.02;
      textPos[o + 2] = (rng() - 0.5) * zDepth;

      const mixT = rng();
      tmpCol.copy(cGoldA).lerp(cIvoryA, mixT);
      colorA[o] = tmpCol.r;
      colorA[o + 1] = tmpCol.g;
      colorA[o + 2] = tmpCol.b;

      tmpCol.copy(cGoldB).lerp(cIvoryB, mixT);
      colorB[o] = tmpCol.r;
      colorB[o + 1] = tmpCol.g;
      colorB[o + 2] = tmpCol.b;

      sizes[i] = 0.13 + rng() * 0.07 * alpha;
      phases[i] = rng() * Math.PI * 2;
      freqs[i] = 1.2 + rng() * 1.9;
      seeds[i] = clamp(px / canvasW * 0.72 + rng() * 0.28, 0, 1);
      radiances[i] = 1.02 + rng() * 0.36;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aTextPos', new THREE.BufferAttribute(textPos, 3));
    geom.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3));
    geom.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aFreq', new THREE.BufferAttribute(freqs, 1));
    geom.setAttribute('aMorphSeed', new THREE.BufferAttribute(seeds, 1));
    geom.setAttribute('aRadiance', new THREE.BufferAttribute(radiances, 1));
    this.textGeometry = geom;

    if (!this.textMaterial) {
      this.textMaterial = new THREE.ShaderMaterial({
        vertexShader: TEXT_PARTICLE_VERT,
        fragmentShader: SOFT_STAR_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uTextMorph: { value: 0 },
          uVisibility: { value: this.textVisibility },
          uPaletteMix: { value: 0 },
          uPixelRatio: { value: this.pixelRatio },
          uMaxPointSize: { value: 30.0 },
          ...this.pointerUniforms,
          ...this.orbUniforms,
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    }

    if (this.textPoints) {
      this.textGroup.remove(this.textPoints);
    }
    this.textPoints = new THREE.Points(this.textGeometry, this.textMaterial);
    this.textPoints.frustumCulled = false;
    this.textGroup.add(this.textPoints);
  }

  #clearPhotoWall() {
    for (const card of this.photoCards) {
      this.photoGroup.remove(card.mesh);
      card.texture?.dispose();
      card.material?.dispose();
      this.disposedTextureCount += 1;
    }
    this.photoCards = [];
    this.focusedCardIndex = -1;

    for (const url of this.objectUrls) {
      URL.revokeObjectURL(url);
    }
    this.objectUrls = [];
  }

  #buildCardFromTexture(texture, index, total, aspect) {
    const palA = CONFIG.palettes.champagne;
    const palB = CONFIG.palettes.aurora;
    const cfg = CONFIG.NEBULA_EASTER_EGG.photos;

    const cardAspect = cfg.cardWidth / cfg.cardHeight;
    const frameAspect = (0.85 * cfg.cardWidth) / (0.735 * cfg.cardHeight);

    const material = new THREE.ShaderMaterial({
      vertexShader: PHOTO_CARD_VERT,
      fragmentShader: PHOTO_CARD_FRAG,
      uniforms: {
        uPhotoMap: { value: texture },
        uOpacity: { value: 0 },
        uFocus: { value: 0 },
        uPaletteMix: { value: 0 },
        uBrightness: { value: cfg.baseBrightness },
        uImageAspect: { value: aspect },
        uCardAspect: { value: cardAspect },
        uFrameAspect: { value: frameAspect },
        uBorderColorA: { value: new THREE.Color(palA.accentGold) },
        uBorderColorB: { value: new THREE.Color(palB.accentGold) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(this.cardGeometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false;

    const angle = (index / Math.max(total, 1)) * Math.PI * 2;
    const spiralOffsetY =
      Math.sin(index * 1.45 + 0.6) * (cfg.verticalSpread * 0.55) +
      ((index % 2 === 0 ? 1 : -1) * 0.22);

    this.photoGroup.add(mesh);
    this.photoCards.push({
      mesh,
      material,
      texture,
      baseAngle: angle,
      spiralOffsetY,
      bobPhase: index * 1.15,
      reveal: 0,
      focus: 0,
      currentRadius: cfg.ringRadius,
    });
  }

  resetDefaultPhotos() {
    this.#buildPresetPhotos();
    return this.photoCards.length;
  }

  pickPhotoCardAngle(ndc, camera) {
    if (!this.photoGroup.visible || this.photoCards.length === 0) return null;
    const meshes = this.photoCards
      .filter((c) => c.mesh.visible && c.reveal > 0.25)
      .map((c) => c.mesh);
    if (meshes.length === 0) return null;

    if (!this.pickRaycaster) {
      this.pickRaycaster = new THREE.Raycaster();
      this.pickWorldPos = new THREE.Vector3();
    }
    this.pickRaycaster.setFromCamera(ndc, camera);
    const hits = this.pickRaycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return null;

    hits[0].object.getWorldPosition(this.pickWorldPos);
    return Math.atan2(this.pickWorldPos.x, this.pickWorldPos.z);
  }

  #buildPresetPhotos() {
    this.loadGeneration += 1;
    this.#clearPhotoWall();

    const count = CONFIG.NEBULA_EASTER_EGG.photos.defaultCount;
    for (let i = 0; i < count; i++) {
      const tex = this.#createPresetTexture(i);
      this.#buildCardFromTexture(tex, i, count, 600 / 680);
    }
  }

  #createPresetTexture(variant) {
    const w = 600;
    const h = 680;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const rng = createRng(9100 + variant * 77);

    // Base twilight/midnight sky gradient per artwork theme
    const skyPalettes = [
      ['#061028', '#0e2847', '#17485f'], // 0: Midnight Aurora
      ['#0a1224', '#162442', '#263858'], // 1: Candlelit Cabin
      ['#070d1f', '#122244', '#27436e'], // 2: Winter Moonrise
      ['#110c1c', '#241a32', '#3d2a42'], // 3: Champagne Frost
      ['#050a1b', '#0d1936', '#192b52'], // 4: Constellation Night
      ['#081122', '#13213c', '#233552'], // 5: Snowy Lantern Path
      ['#0b0d1f', '#221c38', '#422c46'], // 6: Silent Solstice
    ];
    const [topC, midC, botC] = skyPalettes[variant % skyPalettes.length];
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, topC);
    skyGrad.addColorStop(0.6, midC);
    skyGrad.addColorStop(1, botC);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // Crisp starfield
    for (let i = 0; i < 110; i++) {
      const sx = rng() * w;
      const sy = rng() * h * 0.76;
      const sr = 0.6 + rng() * 1.9;
      ctx.fillStyle = `rgba(245, 248, 255, ${0.25 + rng() * 0.65})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    if (variant === 0) {
      // Midnight Aurora ribbons
      for (let r = 0; r < 3; r++) {
        const g = ctx.createLinearGradient(0, 90 + r * 45, w, 340);
        g.addColorStop(0, 'rgba(65, 232, 198, 0.0)');
        g.addColorStop(0.5, r === 1 ? 'rgba(130, 212, 255, 0.42)' : 'rgba(72, 235, 196, 0.45)');
        g.addColorStop(1, 'rgba(72, 235, 196, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 240 + r * 30);
        for (let x = 0; x <= w; x += 40) {
          ctx.lineTo(x, 190 + r * 35 + Math.sin(x * 0.012 + r * 1.4) * 55);
        }
        ctx.lineTo(w, 420);
        ctx.lineTo(0, 420);
        ctx.closePath();
        ctx.fill();
      }
      this.#drawPineRidge(ctx, w, h, 470, '#071422');
    } else if (variant === 1) {
      // Candlelit Cabin in snowy forest
      this.#drawPineRidge(ctx, w, h, 420, '#0c182c');
      ctx.fillStyle = '#09111f';
      ctx.fillRect(215, 430, 170, 130);
      ctx.beginPath();
      ctx.moveTo(190, 435);
      ctx.lineTo(300, 360);
      ctx.lineTo(410, 435);
      ctx.closePath();
      ctx.fill();
      // Warm glowing window
      const winGlow = ctx.createRadialGradient(300, 490, 10, 300, 490, 130);
      winGlow.addColorStop(0, 'rgba(255, 214, 132, 0.92)');
      winGlow.addColorStop(0.4, 'rgba(244, 166, 78, 0.45)');
      winGlow.addColorStop(1, 'rgba(244, 166, 78, 0)');
      ctx.fillStyle = winGlow;
      ctx.fillRect(150, 360, 300, 260);
      ctx.fillStyle = '#ffdf9e';
      ctx.fillRect(272, 464, 56, 54);
    } else if (variant === 2) {
      // Winter Moonrise & alpine reflection
      const moonGrad = ctx.createRadialGradient(300, 210, 16, 300, 210, 145);
      moonGrad.addColorStop(0, 'rgba(244, 250, 255, 0.95)');
      moonGrad.addColorStop(0.28, 'rgba(210, 232, 255, 0.45)');
      moonGrad.addColorStop(1, 'rgba(130, 180, 240, 0)');
      ctx.fillStyle = moonGrad;
      ctx.beginPath();
      ctx.arc(300, 210, 145, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2f7ff';
      ctx.beginPath();
      ctx.arc(300, 210, 42, 0, Math.PI * 2);
      ctx.fill();
      this.#drawMountainSilhouette(ctx, w, h, 435, '#0a162b');
      // Lake shimmer
      ctx.fillStyle = 'rgba(214, 236, 255, 0.16)';
      for (let i = 0; i < 16; i++) {
        const rw = 90 - i * 4.5;
        ctx.fillRect(300 - rw * 0.5, 485 + i * 11, rw, 3);
      }
    } else if (variant === 3) {
      // Champagne Frost bokeh lights
      for (let i = 0; i < 34; i++) {
        const bx = rng() * w;
        const by = 80 + rng() * (h - 160);
        const br = 18 + rng() * 58;
        const bg = ctx.createRadialGradient(bx, by, 2, bx, by, br);
        const warm = i % 3 !== 0;
        bg.addColorStop(0, warm ? 'rgba(255, 224, 162, 0.52)' : 'rgba(245, 210, 192, 0.44)');
        bg.addColorStop(1, 'rgba(255, 224, 162, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      // Delicate snow crystal center emblem
      ctx.strokeStyle = 'rgba(255, 236, 200, 0.65)';
      ctx.lineWidth = 2.2;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(300, 320);
        ctx.lineTo(300 + Math.cos(a) * 95, 320 + Math.sin(a) * 95);
        ctx.stroke();
      }
    } else if (variant === 4) {
      // Constellation Night
      const pts = [
        [135, 190], [220, 145], [310, 215], [395, 160], [475, 230], [345, 315], [230, 295],
      ];
      ctx.strokeStyle = 'rgba(242, 206, 138, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
      pts.forEach(([x, y]) => {
        const sg = ctx.createRadialGradient(x, y, 1, x, y, 18);
        sg.addColorStop(0, 'rgba(255, 240, 206, 0.95)');
        sg.addColorStop(1, 'rgba(242, 206, 138, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(x, y, 18, 0, Math.PI * 2);
        ctx.fill();
      });
      this.#drawPineRidge(ctx, w, h, 505, '#050b18');
    } else if (variant === 5) {
      // Snowy Lantern Path
      this.#drawPineRidge(ctx, w, h, 430, '#0a1426');
      ctx.fillStyle = 'rgba(218, 232, 250, 0.14)';
      ctx.beginPath();
      ctx.moveTo(180, h);
      ctx.lineTo(285, 450);
      ctx.lineTo(315, 450);
      ctx.lineTo(430, h);
      ctx.closePath();
      ctx.fill();
      const lanterns = [
        [240, 520, 48],
        [365, 495, 42],
        [275, 465, 30],
      ];
      for (const [lx, ly, lr] of lanterns) {
        const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, lr);
        lg.addColorStop(0, 'rgba(255, 224, 152, 0.95)');
        lg.addColorStop(0.5, 'rgba(244, 174, 92, 0.35)');
        lg.addColorStop(1, 'rgba(244, 174, 92, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Silent Solstice twilight glow
      const glow = ctx.createRadialGradient(300, 430, 20, 300, 430, 260);
      glow.addColorStop(0, 'rgba(248, 198, 162, 0.58)');
      glow.addColorStop(0.55, 'rgba(182, 128, 168, 0.25)');
      glow.addColorStop(1, 'rgba(18, 20, 44, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 120, w, 460);
      this.#drawMountainSilhouette(ctx, w, h, 465, '#0b1020');
    }

    // Soft snow foreground motes
    for (let i = 0; i < 48; i++) {
      const fx = rng() * w;
      const fy = rng() * h;
      const fr = 1.5 + rng() * 4.5;
      ctx.fillStyle = `rgba(240, 246, 255, ${0.12 + rng() * 0.24})`;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    return texture;
  }

  #drawPineRidge(ctx, w, h, baseY, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, baseY + 40);
    for (let x = 0; x <= w; x += 26) {
      const spike = ((x / 26) % 2 === 0 ? -42 : 12) - Math.sin(x * 0.02) * 24;
      ctx.lineTo(x, baseY + spike);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  #drawMountainSilhouette(ctx, w, h, baseY, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, baseY + 25);
    ctx.lineTo(130, baseY - 65);
    ctx.lineTo(255, baseY + 10);
    ctx.lineTo(395, baseY - 88);
    ctx.lineTo(525, baseY - 12);
    ctx.lineTo(w, baseY + 20);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  async setPhotosFromUrls(urls) {
    const cleanUrls = (urls || []).filter(Boolean);
    if (cleanUrls.length === 0) {
      this.#buildPresetPhotos();
      return 0;
    }

    const gen = ++this.loadGeneration;
    const loaded = [];

    for (let i = 0; i < cleanUrls.length; i++) {
      const url = cleanUrls[i];
      try {
        const img = await this.#loadImage(url);
        if (gen !== this.loadGeneration) return 0;
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        const aspect = img.naturalWidth > 0 && img.naturalHeight > 0
          ? img.naturalWidth / img.naturalHeight
          : 1;
        loaded.push({ tex, aspect });
      } catch {
        // Skip broken image cleanly without crashing photo wall
      }
    }

    if (gen !== this.loadGeneration) {
      loaded.forEach((item) => item.tex.dispose());
      return 0;
    }

    if (loaded.length === 0) {
      return 0;
    }

    this.#clearPhotoWall();
    loaded.forEach((item, idx) => {
      this.#buildCardFromTexture(item.tex, idx, loaded.length, item.aspect);
    });
    return loaded.length;
  }

  async setPhotosFromFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type.startsWith('image/'));
    if (files.length === 0) return 0;

    const gen = ++this.loadGeneration;
    const newUrls = files.map((file) => URL.createObjectURL(file));
    const loaded = [];

    for (const url of newUrls) {
      try {
        const img = await this.#loadImage(url);
        if (gen !== this.loadGeneration) {
          newUrls.forEach((u) => URL.revokeObjectURL(u));
          loaded.forEach((item) => item.tex.dispose());
          return 0;
        }
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        const aspect = img.naturalWidth > 0 && img.naturalHeight > 0
          ? img.naturalWidth / img.naturalHeight
          : 1;
        loaded.push({ tex, aspect });
      } catch {
        // Ignore unreadable image file
      }
    }

    if (gen !== this.loadGeneration || loaded.length === 0) {
      newUrls.forEach((u) => URL.revokeObjectURL(u));
      loaded.forEach((item) => item.tex.dispose());
      return 0;
    }

    this.#clearPhotoWall();
    this.objectUrls = newUrls;
    loaded.forEach((item, idx) => {
      this.#buildCardFromTexture(item.tex, idx, loaded.length, item.aspect);
    });
    return loaded.length;
  }

  #loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (!url.startsWith('blob:') && !url.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = url;
    });
  }

  update(dt, elapsed, morphValue, paletteMix, camera) {
    const textEnabled = this.#isTextEnabled();
    const photosEnabled = this.#isPhotosEnabled();

    // 1. Update 3D Particle Blessing Text
    const targetTextMorph = textEnabled ? smoothstep(0.18, 0.94, morphValue) : 0;
    const targetVis = textEnabled ? 1 : 0;

    const textMorphRate = textEnabled && morphValue > 0.2 ? 3.2 : 6.2;
    this.textMorph += (targetTextMorph - this.textMorph) * (1 - Math.exp(-textMorphRate * dt));
    this.textVisibility += (targetVis - this.textVisibility) * (1 - Math.exp(-5.0 * dt));

    if (this.textMaterial && this.textPoints) {
      this.textMaterial.uniforms.uTime.value = elapsed;
      this.textMaterial.uniforms.uTextMorph.value = this.textMorph;
      this.textMaterial.uniforms.uVisibility.value = this.textVisibility;
      this.textMaterial.uniforms.uPaletteMix.value = paletteMix;
      this.textPoints.visible = this.textVisibility > 0.01 && this.textMorph > 0.015;

      const textCfg = CONFIG.NEBULA_EASTER_EGG.text;
      const targetTextY = this.mode === 'text' ? textCfg.textOnlyWorldY : textCfg.worldY;
      this.textGroup.position.y +=
        (targetTextY * this.textMorph - this.textGroup.position.y) * (1 - Math.exp(-4.5 * dt));

      // Smoothly orient 3D blessing text to face camera horizontally without mirroring
      if (camera) {
        const camAzimuth = Math.atan2(camera.position.x, camera.position.z);
        const diff = shortestAngleDiff(this.textGroup.rotation.y, camAzimuth);
        this.textGroup.rotation.y += diff * (1 - Math.exp(-5.2 * dt));
      }
    }

    // 2. Update 3D Spiral Floating Photo Wall
    const cfg = CONFIG.NEBULA_EASTER_EGG.photos;
    const ringRadius = this.mode === 'photos' ? cfg.ringRadius * 0.89 : cfg.ringRadius;
    const ringBaseY = this.mode === 'photos' ? cfg.baseYPhotosOnly : cfg.baseYBoth;
    const camX = camera ? camera.position.x : 0;
    const camZ = camera ? camera.position.z : 1;
    const camLen = Math.hypot(camX, camZ) || 1;
    const camDirX = camX / camLen;
    const camDirZ = camZ / camLen;

    if (photosEnabled && morphValue > cfg.revealStartMorph) {
      this.photoOrbitOffset += cfg.orbitSpeed * dt;
    }

    // Determine front-most card aligned with camera view direction
    let bestIndex = -1;
    let bestDot = 0.55;
    if (photosEnabled && morphValue > cfg.revealStartMorph + 0.08) {
      for (let i = 0; i < this.photoCards.length; i++) {
        const card = this.photoCards[i];
        const a = card.baseAngle + this.photoOrbitOffset;
        const dot = Math.sin(a) * camDirX + Math.cos(a) * camDirZ;
        if (dot > bestDot) {
          bestDot = dot;
          bestIndex = i;
        }
      }
    }
    this.focusedCardIndex = bestIndex;

    const visibleList = [];
    for (let i = 0; i < this.photoCards.length; i++) {
      const card = this.photoCards[i];
      let targetReveal = 0;
      if (photosEnabled && morphValue > cfg.revealStartMorph) {
        const start = cfg.revealStartMorph + i * cfg.staggerStep;
        const end = Math.min(start + 0.22, 0.98);
        targetReveal = smoothstep(start, end, morphValue);
      }

      const revealRate = targetReveal > card.reveal ? 4.2 : 9.5;
      card.reveal += (targetReveal - card.reveal) * (1 - Math.exp(-revealRate * dt));

      const targetFocus = i === bestIndex && card.reveal > 0.35 ? 1 : 0;
      card.focus += (targetFocus - card.focus) * (1 - Math.exp(-5.0 * dt));

      if (card.reveal < 0.01) {
        card.mesh.visible = false;
        continue;
      }

      card.mesh.visible = true;
      const targetRadius = ringRadius + card.focus * cfg.focusPush;
      card.currentRadius += (targetRadius - card.currentRadius) * (1 - Math.exp(-5.0 * dt));

      const a = card.baseAngle + this.photoOrbitOffset;
      const bobY = Math.sin(elapsed * 1.15 + card.bobPhase) * 0.14;
      const x = Math.sin(a) * card.currentRadius;
      const z = Math.cos(a) * card.currentRadius;
      const y = ringBaseY + card.spiralOffsetY + bobY + card.focus * 0.12;

      card.mesh.position.set(x, y, z);
      if (camera) {
        card.mesh.lookAt(camera.position);
      }

      const scale = (0.78 + 0.22 * card.reveal) * (1 + (cfg.focusScale - 1) * card.focus);
      card.mesh.scale.setScalar(scale);

      const u = card.material.uniforms;
      u.uOpacity.value = card.reveal;
      u.uFocus.value = card.focus;
      u.uPaletteMix.value = paletteMix;
      u.uBrightness.value = cfg.baseBrightness + (cfg.focusBrightness - cfg.baseBrightness) * card.focus;

      const distSq = camera ? card.mesh.position.distanceToSquared(camera.position) : 0;
      visibleList.push({ card, distSq });
    }

    // Back-to-front renderOrder sorting prevents translucent edge flickering
    visibleList.sort((a, b) => b.distSq - a.distSq);
    for (let i = 0; i < visibleList.length; i++) {
      visibleList[i].card.mesh.renderOrder = 10 + i;
    }
  }

  getDiagnostics() {
    return {
      mode: this.mode,
      photoCount: this.photoCards.length,
      textParticleCount: this.textParticleCount,
      disposedTextureCount: this.disposedTextureCount,
      focusedCardIndex: this.focusedCardIndex,
      visibleCards: this.photoCards.filter((c) => c.mesh.visible).length,
      textVisible: Boolean(this.textPoints?.visible),
    };
  }

  dispose() {
    this.#clearPhotoWall();
    if (this.cardGeometry) {
      this.cardGeometry.dispose();
      this.cardGeometry = null;
    }
    if (this.textGeometry) {
      this.textGeometry.dispose();
      this.textGeometry = null;
    }
    if (this.textMaterial) {
      this.textMaterial.dispose();
      this.textMaterial = null;
    }
  }
}
