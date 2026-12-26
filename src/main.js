import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import './style.css';
import { CONFIG } from './config.js';
import { BACKGROUND_VERT, BACKGROUND_FRAG } from './shaders.js';
import { TreeParticleSystem } from './treeParticles.js';
import { EasterEggManager } from './easterEgg.js';
import { MagicWand } from './magicWand.js';
import { GravityOrb } from './gravityOrb.js';
import { WishSystem } from './wishSystem.js';
import { StarlightSoundscape } from './soundscape.js';
import { DiyStudio } from './diyStudio.js';
import { HandTracker } from './handTracker.js';
import { CameraRig } from './cameraRig.js';
import { UIController } from './ui.js';

export { CONFIG };

const canvas = document.getElementById('stage');

function showBootNotice(title, detail) {
  const box = document.getElementById('boot-notice');
  const titleEl = document.getElementById('boot-notice-title');
  const detailEl = document.getElementById('boot-notice-detail');
  if (titleEl) titleEl.textContent = title;
  if (detailEl) detailEl.textContent = detail;
  if (box) box.hidden = false;
}

function getViewportSize() {
  return {
    w: Math.max(window.innerWidth || canvas.clientWidth || 1280, 1),
    h: Math.max(window.innerHeight || canvas.clientHeight || 720, 1),
  };
}

const getPixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
} catch (err) {
  window.__TREE_BOOTED__ = true;
  const statusEl = document.getElementById('status-text');
  if (statusEl) statusEl.textContent = 'WebGL 初始化失败';
  showBootNotice(
    '无法初始化 3D 渲染环境 (WebGL)',
    '请确认浏览器已开启“硬件加速”，或更换 Chrome / Edge 最新版访问此页面。'
  );
  console.error('[TreeApp] WebGLRenderer init failed:', err);
}

if (renderer) {
  const { w: initW, h: initH } = getViewportSize();
  const initDpr = getPixelRatio();

  renderer.setPixelRatio(initDpr);
  renderer.setSize(initW, initH, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.bloom.exposure;

  // Scene & Camera
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    CONFIG.camera.fov,
    initW / initH,
    CONFIG.camera.near,
    CONFIG.camera.far
  );

  // Fullscreen Midnight Radial Gradient Backdrop rendered inside WebGL
  const champ = CONFIG.palettes.champagne;
  const aurora = CONFIG.palettes.aurora;
  const bgUniforms = {
    uResolution: { value: new THREE.Vector2(initW, initH) },
    uTime: { value: 0 },
    uPaletteMix: { value: 0 },
    uMorph: { value: 0 },
    uBgEdgeA: { value: new THREE.Color(champ.bgEdge) },
    uBgCenterA: { value: new THREE.Color(champ.bgCenter) },
    uBgAuraA: { value: new THREE.Color(champ.bgAura) },
    uBgEdgeB: { value: new THREE.Color(aurora.bgEdge) },
    uBgCenterB: { value: new THREE.Color(aurora.bgCenter) },
    uBgAuraB: { value: new THREE.Color(aurora.bgAura) },
  };

  const bgMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: BACKGROUND_VERT,
      fragmentShader: BACKGROUND_FRAG,
      uniforms: bgUniforms,
      depthTest: false,
      depthWrite: false,
    })
  );
  bgMesh.frustumCulled = false;
  bgMesh.renderOrder = -1000;
  scene.add(bgMesh);

  // Magic Wand & Gravity Singularity Orb (shared GPU force-field uniforms)
  const magicWand = new MagicWand(canvas, initDpr);
  scene.add(magicWand.group);

  const gravityOrb = new GravityOrb(initDpr);
  scene.add(gravityOrb.group);

  // Interactive Wish Lanterns, Willow Fireworks & Harmonic Starlight Wave
  const wishSystem = new WishSystem(initDpr);
  scene.add(wishSystem.group);

  // Procedural Web Audio Celesta Music Box & Audio-Reactive Shimmer
  const soundscape = new StarlightSoundscape();
  soundscape.setOnBeatCallback(() => {
    if (!wishSystem.waveActive && Math.random() < 0.35) {
      wishSystem.triggerHarmonicWave();
    }
  });

  // Multi-layer Particle System
  const treeParticles = new TreeParticleSystem(
    initDpr,
    magicWand.pointerUniforms,
    gravityOrb.orbUniforms,
    wishSystem.waveUniforms
  );
  scene.add(treeParticles.group);

  // Nebula Easter Egg (3D Blessing Text & Spiral Floating Photo Wall)
  const easterEgg = new EasterEggManager(
    initDpr,
    magicWand.pointerUniforms,
    gravityOrb.orbUniforms
  );
  scene.add(easterEgg.group);

  // Post-processing Pipeline with capability check & safe direct-render fallback
  let composer = null;
  let bloomPass = null;
  let useComposer = false;

  try {
    const gl = renderer.getContext();
    const supportsHalfFloat =
      renderer.capabilities.isWebGL2 &&
      Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    const rtType = supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

    const renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(initW * initDpr)),
      Math.max(1, Math.floor(initH * initDpr)),
      { type: rtType }
    );

    composer = new EffectComposer(renderer, renderTarget);
    composer.setPixelRatio(initDpr);
    composer.setSize(initW, initH);

    const renderPass = new RenderPass(scene, camera);
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initW, initH),
      CONFIG.bloom.strength,
      CONFIG.bloom.radius,
      CONFIG.bloom.threshold
    );
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    useComposer = true;
  } catch (err) {
    useComposer = false;
    console.warn('[TreeApp] Post-processing disabled, falling back to direct render:', err);
  }

  // State & Interaction Controllers
  let targetMorph = 0;
  let currentMorph = 0;
  let activePalette = 'champagne';
  let targetPaletteMix = 0;
  let currentPaletteMix = 0;
  let diyBloomBase = CONFIG.bloom.strength;
  let isContextLost = false;

  const cameraRig = new CameraRig(camera, canvas);

  function setMorph(value) {
    targetMorph = value > 0.5 ? 1 : 0;
    ui.setMorphTarget(targetMorph);
  }

  function toggleMorph() {
    setMorph(targetMorph > 0.5 ? 0 : 1);
  }

  function setPalette(name, fromDiy = false) {
    activePalette = name === 'aurora' ? 'aurora' : 'champagne';
    targetPaletteMix = activePalette === 'aurora' ? 1 : 0;
    ui.setPalette(activePalette);
    handTracker.setAccentColor(CONFIG.palettes[activePalette].uiAccent);
    if (!fromDiy && diyStudio) {
      diyStudio.syncExternalPalette(activePalette);
    }
  }

  function togglePalette() {
    setPalette(activePalette === 'champagne' ? 'aurora' : 'champagne');
  }

  const wishRaycaster = new THREE.Raycaster();
  const wishPlane = new THREE.Plane();
  const wishPlaneNormal = new THREE.Vector3();
  const wishPlanePoint = new THREE.Vector3(0, CONFIG.camera.targetY, 0);
  const wishNdc = new THREE.Vector2();
  const wishHit = new THREE.Vector3();

  let lastPeaceWishAt = 0;

  function triggerWish(worldPos = null) {
    wishSystem.launchWish(worldPos);
    soundscape.playWishBloom();
    ui.flashNoticeStatus(`已放飞第 ${wishSystem.wishCount} 盏星愿天灯与星尘烟花 ✨`, 2100);
  }

  async function toggleAudio() {
    const playing = await soundscape.toggle();
    ui.setAudioPlaying(playing);
    ui.flashNoticeStatus(playing ? '水晶八音盒已开启 · 星光随旋律律动' : '水晶八音盒已静音', 2000);
    return playing;
  }

  let handTracker;
  let diyStudio;

  const ui = new UIController({
    onTogglePalette: togglePalette,
    onToggleMorph: toggleMorph,
    onRequestCamera: () => initCamera(),
    onCycleEasterMode: () => {
      const next = easterEgg.cycleMode();
      ui.setEasterEggMode(next);
      ui.flashNoticeStatus(`星云彩蛋 · ${easterEgg.getModeLabel()}`);
    },
    onUploadPhotos: async (files) => {
      const loadedCount = await easterEgg.setPhotosFromFiles(files);
      if (loadedCount > 0) {
        if (easterEgg.mode === 'off' || easterEgg.mode === 'text') {
          const nextMode = easterEgg.mode === 'text' ? 'both' : 'photos';
          easterEgg.setMode(nextMode);
          ui.setEasterEggMode(nextMode);
        }
        ui.flashNoticeStatus(`已更新 ${loadedCount} 张星云照片`);
      } else {
        ui.flashNoticeStatus('未读取到有效图片文件');
      }
    },
    onLaunchWish: () => triggerWish(),
    onToggleAudio: () => toggleAudio(),
  });

  handTracker = new HandTracker(ui.videoEl, ui.overlayCanvas);

  const wishShowerTimers = [];

  diyStudio = new DiyStudio({
    onBasePalette: (palKey) => setPalette(palKey, true),
    onAccentChange: (hex, label = null) => {
      document.documentElement.style.setProperty('--accent', hex);
      document.documentElement.style.setProperty('--accent-soft', `${hex}38`);
      handTracker.setAccentColor(hex);
      if (label) ui.setPaletteLabel(label);
    },
    onVisualChange: ({ bloomStrength, spinSpeed, sizeScale, customTintHex, tintMix, showSnow }) => {
      diyBloomBase = bloomStrength;
      CONFIG.easing.idleRotateSpeed = spinSpeed;
      treeParticles.setDiyVisuals({ sizeScale, customTintHex, tintMix, showSnow });
    },
    onUpdateText: (lines, previewNebula) => {
      easterEgg.setBlessingText(lines);
      if (previewNebula) {
        if (easterEgg.mode === 'off' || easterEgg.mode === 'photos') {
          const nextMode = easterEgg.mode === 'photos' ? 'both' : 'text';
          easterEgg.setMode(nextMode);
          ui.setEasterEggMode(nextMode);
        }
        setMorph(1);
        ui.flashNoticeStatus(`已更新星云祝福语：${lines.join(' · ')} ✨`, 2400);
      }
    },
    onWishShower: () => {
      while (wishShowerTimers.length > 0) {
        clearTimeout(wishShowerTimers.pop());
      }
      const spots = [
        new THREE.Vector3(-3.4, 0.4, 0.5),
        new THREE.Vector3(3.3, 1.2, 0.2),
        new THREE.Vector3(-2.1, 3.1, -0.6),
        new THREE.Vector3(2.4, 3.4, -0.4),
        new THREE.Vector3(0.0, 4.2, -0.9),
      ];
      spots.forEach((pt, idx) => {
        const tid = setTimeout(() => {
          wishSystem.launchWish(pt);
          soundscape.playWishBloom();
        }, idx * 240);
        wishShowerTimers.push(tid);
      });
      ui.flashNoticeStatus('星愿天灯烟花庆典已放飞 ✨', 2600);
    },
    onRequestUploadPhotos: () => ui.photoUploadInput?.click(),
    onResetPhotos: (silent = false) => {
      easterEgg.resetDefaultPhotos();
      if (!silent) ui.flashNoticeStatus('已恢复默认星空相册');
    },
    onNotify: (msg, ms) => ui.flashNoticeStatus(msg, ms),
  });

  ui.setPalette(activePalette);
  ui.setMorphTarget(targetMorph);
  ui.setEasterEggMode(easterEgg.mode);
  diyStudio.applyInitialState();
  // Start with keyboard/mouse immediately active so Frame 1 is interactive right away
  ui.setCameraMode('fallback');

  async function initCamera() {
    ui.setCameraMode('initializing');
    const res = await handTracker.start();
    ui.setCameraMode(res.mode);
  }

  // WebGL Context Loss / Restore Guards
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    isContextLost = true;
    ui.setCustomStatus('图形上下文已暂停，正在恢复…');
  });

  canvas.addEventListener('webglcontextrestored', () => {
    isContextLost = false;
    handleResize();
    ui.setCameraMode(handTracker.mode === 'camera' ? 'camera' : 'fallback');
  });

  // Double-click anywhere on the canvas to release a Wish Lantern + Willow Firework at that 3D point
  canvas.addEventListener('dblclick', (e) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    wishNdc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -(((e.clientY - rect.top) / rect.height) * 2 - 1)
    );
    camera.getWorldDirection(wishPlaneNormal).negate();
    wishPlane.setFromNormalAndCoplanarPoint(wishPlaneNormal, wishPlanePoint);
    wishRaycaster.setFromCamera(wishNdc, camera);
    if (wishRaycaster.ray.intersectPlane(wishPlane, wishHit)) {
      triggerWish(wishHit);
    } else {
      triggerWish();
    }
  });

  // Keyboard Shortcuts (ignored while typing inside DIY inputs)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Space') {
      e.preventDefault();
      toggleMorph();
    } else if (e.code === 'KeyC') {
      togglePalette();
    } else if (e.code === 'KeyE') {
      const next = easterEgg.cycleMode();
      ui.setEasterEggMode(next);
      ui.flashNoticeStatus(`星云彩蛋 · ${easterEgg.getModeLabel()}`);
    } else if (e.code === 'KeyW') {
      triggerWish();
    } else if (e.code === 'KeyM') {
      toggleAudio();
    } else if (e.code === 'KeyD') {
      diyStudio.toggle();
    } else if (e.code === 'KeyH') {
      ui.toggleCameraCollapsed();
    }
  });

  // Responsive Resize (handles both window resize and 0x0 initial layout expansion)
  function handleResize() {
    const { w, h } = getViewportSize();
    const dpr = getPixelRatio();

    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    if (composer && bloomPass) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
    }

    bgUniforms.uResolution.value.set(w, h);
    treeParticles.setPixelRatio(dpr);
    easterEgg.setPixelRatio(dpr);
    magicWand.setPixelRatio(dpr);
    gravityOrb.setPixelRatio(dpr);
    wishSystem.setPixelRatio(dpr);
  }

  window.addEventListener('resize', handleResize);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => handleResize());
    ro.observe(document.documentElement);
  }

  // Frame Loop with clamped dt & telemetry
  let lastFrameTime = performance.now();
  let elapsed = 0;
  let frameCount = 0;
  let fpsAccum = 0;
  let measuredFps = 60;

  function animate(now = performance.now()) {
    requestAnimationFrame(animate);
    if (isContextLost) return;

    const dt = Math.max(0, Math.min((now - lastFrameTime) / 1000, 0.05));
    lastFrameTime = now;
    elapsed += dt;
    frameCount += 1;
    fpsAccum += dt;
    if (fpsAccum >= 0.5) {
      measuredFps = Math.round(frameCount / fpsAccum);
      frameCount = 0;
      fpsAccum = 0;
    }

    const handState = handTracker.update();
    ui.updateHandStatus(handState);

    if (handState.morphCommand !== null && handState.morphCommand !== targetMorph) {
      setMorph(handState.morphCommand);
    }

    if (
      handState.gesture === 'PEACE' &&
      now - lastPeaceWishAt >= CONFIG.WISH_SYSTEM.gestureCooldownMs
    ) {
      lastPeaceWishAt = now;
      triggerWish();
    }

    // Smooth exponential damping for morph & palette crossfade
    const morphAlpha = 1 - Math.exp(-CONFIG.easing.morphDamping * dt);
    const paletteAlpha = 1 - Math.exp(-CONFIG.easing.paletteDamping * dt);

    currentMorph += (targetMorph - currentMorph) * morphAlpha;
    currentPaletteMix += (targetPaletteMix - currentPaletteMix) * paletteAlpha;

    if (bloomPass) {
      bloomPass.strength = diyBloomBase + currentMorph * CONFIG.bloom.nebulaStrengthBoost;
    }

    bgUniforms.uTime.value = elapsed;
    bgUniforms.uMorph.value = currentMorph;
    bgUniforms.uPaletteMix.value = currentPaletteMix;

    cameraRig.update(dt, handState);
    gravityOrb.update(dt, elapsed, currentPaletteMix, camera, handState);
    ui.setOrbKeyStatus(gravityOrb.isKeyHeld);

    // Pause wand disturbance when two-hand or KeyG singularity orb is active
    magicWand.update(
      dt,
      elapsed,
      currentMorph,
      currentPaletteMix,
      camera,
      gravityOrb.isActive ? null : handState
    );
    const audioPulse = soundscape.update(dt);
    wishSystem.update(dt, elapsed, currentPaletteMix, audioPulse);

    treeParticles.update(elapsed, currentMorph, currentPaletteMix, dt);
    easterEgg.update(dt, elapsed, currentMorph, currentPaletteMix, camera);

    if (useComposer && composer) {
      try {
        composer.render();
      } catch (err) {
        useComposer = false;
        console.warn('[TreeApp] Composer render failed, switching to direct render:', err);
        renderer.render(scene, camera);
      }
    } else {
      renderer.render(scene, camera);
    }
  }

  // Expose diagnostics & control hook for verification
  window.__TREE_APP__ = {
    setMorph,
    setPalette,
    setEasterEggMode: (mode) => {
      const m = easterEgg.setMode(mode);
      ui.setEasterEggMode(m);
      return m;
    },
    setBlessingText: (lines) => {
      easterEgg.setBlessingText(lines);
      return easterEgg.getDiagnostics();
    },
    getEasterEggState: () => easterEgg.getDiagnostics(),
    getMagicWandState: () => magicWand.getDiagnostics(),
    simulateWand: (nx, ny, active) => magicWand.setExternalOverride(nx, ny, active),
    getGravityOrbState: () => gravityOrb.getDiagnostics(),
    simulateOrb: (nx, ny, span, active) => gravityOrb.setExternalOverride(nx, ny, span, active),
    triggerWish: (x, y, z) =>
      triggerWish(typeof x === 'number' ? new THREE.Vector3(x, y ?? 1.5, z ?? 0) : null),
    getWishState: () => wishSystem.getDiagnostics(),
    toggleAudio,
    openDiy: (open = true) => diyStudio.setOpen(open),
    applyDiyTheme: (theme) => diyStudio.applyTheme(theme),
    getDiyShareUrl: () => diyStudio.buildShareUrl(),
    getDiyState: () => diyStudio.getState(),
    getState: () => ({
      targetMorph,
      currentMorph,
      activePalette,
      currentPaletteMix,
      cameraMode: handTracker.mode,
      gesture: handTracker.state.gesture,
      distance: cameraRig.currentDistance,
    }),
    getStats: () => {
      const gl = renderer.getContext();
      return {
        fps: measuredFps,
        glError: gl.getError(),
        width: canvas.width,
        height: canvas.height,
        useComposer,
        particles: { ...CONFIG.particles },
        drawCalls: renderer.info.render.calls,
      };
    },
  };

  window.addEventListener('pagehide', () => {
    while (wishShowerTimers.length > 0) {
      clearTimeout(wishShowerTimers.pop());
    }
    soundscape.dispose();
    handTracker.stopStream();
    treeParticles.dispose();
    easterEgg.dispose();
    magicWand.dispose();
    gravityOrb.dispose();
    wishSystem.dispose();
  });

  // Paint Frame 1 immediately before starting async camera/MediaPipe setup
  animate();
  window.__TREE_BOOTED__ = true;
  setTimeout(() => initCamera(), 350);
}
