/**
 * Central configuration for the 3D Particle Christmas Tree.
 * Adjust particle counts, bloom intensity, damping speeds, camera bounds,
 * gesture smoothing, and dual color palettes here.
 */
function resolvePublicPath(relativePath) {
  const clean = relativePath.replace(/^\/+/, '');
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL(clean, document.baseURI).href.replace(/\/$/, '');
  }
  return `./${clean}`;
}

export const CONFIG = {
  particles: {
    canopyCount: 24000,      // Lush layered pine canopy + inner warm core + outer fairy dust
    ribbonCount: 3600,       // 3 intertwined spiral light ribbons (1,200 per strand)
    ornamentCount: 380,      // Outer jewel ornaments with 8-point cinema glints
    topStarCount: 1350,      // Sculptural 3D volumetric star + axial light rays
    snowCount: 1600,         // Depth-of-field falling snow
    reflectionCount: 3200,   // Concentric starlight ripple reflection pedestal
    fireflyCount: 650,       // Ascending golden/aurora spiral magic fireflies
    meteorCount: 6,          // Periodic distant shooting stars across upper sky
  },

  tree: {
    height: 8.2,
    baseY: -3.8,
    baseRadius: 3.05,
    tiers: 9,
    ribbonTurns: 4.5,
  },

  nebula: {
    minRadius: 3.4,
    maxRadius: 11.4,
    arms: 3,
    tiltX: 0.28,
    tiltZ: -0.14,
    spinSpeed: 0.14,
  },

  bloom: {
    threshold: 0.58,
    strength: 0.62,
    radius: 0.68,
    exposure: 1.06,
    nebulaStrengthBoost: 0.14,
  },

  easing: {
    morphDamping: 2.6,       // Smooth ~1.2s gather/bloom transition
    paletteDamping: 3.0,     // Smooth ~1.0s color theme crossfade
    orbitDamping: 5.5,       // Camera azimuth/polar inertia
    zoomDamping: 5.2,        // Camera distance interpolation
    idleRotateSpeed: 0.085,  // Gentle showcase rotation (rad/s)
  },

  camera: {
    fov: 42,
    near: 0.1,
    far: 120,
    defaultDistance: 13.8,
    minDistance: 5.8,
    maxDistance: 22.0,
    defaultPolar: 1.43,
    minPolar: 0.92,
    maxPolar: 1.72,
    targetY: 0.45,
  },

  gesture: {
    confirmFrames: 6,        // Consecutive frames to confirm a gesture state switch
    emaAlpha: 0.16,          // Exponential moving average factor for palm & pinch
    deadzone: 0.015,         // Micro-jitter suppression around center
    palmOrbitSensitivityX: 2.2,
    palmOrbitSensitivityY: 0.75,
    pinchMinRatio: 0.16,
    pinchMaxRatio: 0.88,
  },

  mediapipe: {
    delegate: 'CPU', // WASM SIMD CPU avoids spawning a competing WebGL2 context alongside Three.js
    videoTimeoutMs: 6000,
    initTimeoutMs: 12000,
    detectIntervalMs: 34,
    wasmLocalPath: resolvePublicPath('mediapipe/wasm'),
    wasmFallbackUrl: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm',
    modelLocalPath: resolvePublicPath('models/hand_landmarker.task'),
    modelFallbackUrl:
      'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  },

  NEBULA_EASTER_EGG: {
    mode: 'both', // 'both' | 'photos' | 'text' | 'off'
    blessingText: ['Merry Christmas', '2026'],
    photoUrls: [], // Empty uses 7 curated winter/starlight artworks; or specify ['/assets/photos/01.jpg', ...]
    text: {
      maxParticles: 4200,
      fontFamily: 'Georgia, "Times New Roman", "Songti SC", "STSong", "SimSun", serif',
      worldWidth: 6.8,
      worldY: 1.95,         // Elevated cleanly above galactic core in 'both' mode
      textOnlyWorldY: 1.55, // Balanced upper-center placement in 'text' mode
      zDepth: 0.22,
    },
    photos: {
      defaultCount: 7,
      ringRadius: 5.85,
      baseYBoth: -0.45,     // Curves gracefully below & around the elevated blessing text
      baseYPhotosOnly: 0.35,
      verticalSpread: 1.25,
      cardWidth: 1.62,
      cardHeight: 2.04,
      revealStartMorph: 0.40,
      staggerStep: 0.055,
      baseBrightness: 0.49,   // Linear RGB multiplier strictly < bloom.threshold (0.58)
      focusBrightness: 0.56,  // Linear RGB multiplier on focused front card (< 0.58)
      focusScale: 1.18,
      focusPush: 0.68,
      orbitSpeed: 0.045,
    },
  },

  MAGIC_WAND: {
    influenceRadius: 1.9,      // 3D world radius for particle repulsion & swirl
    repelStrength: 0.92,       // Radial outward displacement strength
    swirlStrength: 0.72,       // Tangential vortex displacement strength
    glowBoost: 0.78,           // Extra luminance inside wand aura
    pointerDamping: 12.0,      // 3D fingertip position damping
    activeDamping: 7.5,        // Smooth 0~1 active strength fade
    trailCount: 440,           // Pre-allocated object pool (300~500 particles)
    trailLifetime: 1.2,        // 1.2s fade-out lifecycle
    trailGravity: 0.55,        // Gentle downward stardust gravity drift
    spawnDistanceStep: 0.038,  // Distance step for continuous trail emission
    maxSpawnsPerFrame: 18,     // Emission cap per frame
    mouseIdleFadeMs: 650,      // Hover wand fades softly after mouse stops moving
  },

  GRAVITY_ORB: {
    minHandSpan: 0.10,        // Min normalized 2-hand palm distance (10% screen width)
    maxHandSpan: 0.45,        // Max normalized 2-hand palm distance (45% screen width)
    releaseSpreadSpan: 0.50,  // Sudden wide spread threshold triggering firework burst
    minOrbRadius: 1.45,       // Tight spiral galaxy radius when hands close together
    maxOrbRadius: 3.35,       // Wider miniature galaxy radius when hands further apart
    minSpinSpeed: 1.6,        // Orbital angular velocity (rad/s) at widest hand span
    maxSpinSpeed: 6.8,        // High-speed galactic spin when hands draw near
    chargeDamping: 3.4,       // Smooth Archimedean spiral gather speed
    releaseDamping: 2.8,      // Smooth reformation speed back into Christmas tree
    centerDamping: 9.0,       // Smooth 3D midpoint tracking
    burstImpulse: 3.8,        // Radial firework shockwave amplitude on release
    burstDuration: 0.85,      // Duration (s) of the firework shockwave pulse
    coreHaloParticles: 420,   // Volumetric singularity core & accretion ring particles
  },

  WISH_SYSTEM: {
    maxLanterns: 8,            // Pre-allocated floating 3D particle wish lanterns
    particlesPerLantern: 110,  // Silhouetted glowing lantern shell + warm flame core
    lanternLifetime: 15.0,     // Gentle rise duration (s) into the aurora sky
    lanternRiseSpeed: 0.56,    // Base upward float speed
    fireworkPoolSize: 1200,    // Pre-allocated willow stardust firework particles
    fireworkBurstCount: 220,   // Particles per firework bloom (inner core + outer willow)
    fireworkLifetime: 2.3,     // Graceful droop & fade duration (s)
    fireworkGravity: 1.35,     // Soft golden-rain gravity pull
    autoWaveInterval: 9.0,     // Automatic harmonic starlight wave sweep period (s)
    waveSpeed: 0.52,           // Upward wave speed along tree height
    gestureCooldownMs: 1800,   // Cooldown for peace-sign gesture wish trigger
  },

  AUDIO: {
    masterGain: 0.24,          // Gentle cinematic music-box volume
    tempoBpm: 94,              // Dreamy waltz-like Christmas music-box tempo
    pulseDecay: 3.8,           // Smooth exponential decay for audio-reactive shimmer
    chimeCooldownMs: 140,      // Prevent chime spam during fast interactions
  },

  DIY_THEMES: {
    champagne: { label: '香槟金', basePalette: 'champagne', tintHex: '#f3cf8a', tintMix: 0.0, swatch: '#ecc88a' },
    aurora: { label: '极光蓝', basePalette: 'aurora', tintHex: '#88e2ff', tintMix: 0.0, swatch: '#8be0f8' },
    sakura: { label: '绯樱粉', basePalette: 'champagne', tintHex: '#ff9ec4', tintMix: 0.72, swatch: '#ffa6ca' },
    amethyst: { label: '星辰紫', basePalette: 'aurora', tintHex: '#b992ff', tintMix: 0.70, swatch: '#c19bff' },
  },

  palettes: {
    champagne: {
      label: '经典香槟金',
      bgEdge: '#02040a',
      bgCenter: '#091024',
      bgAura: '#141422',
      coreGold: '#f3cf8a',
      coreIvory: '#ffeccf',
      pineDark: '#0b3d2c',
      pineMid: '#186146',
      pineHighlight: '#7ba178',
      accentGold: '#f0c578',
      accentAmber: '#d99848',
      ribbonA: '#ffe5a8',
      ribbonB: '#f7b99e',
      ribbonC: '#fff3dc',
      ornamentGold: '#ffd978',
      ornamentRuby: '#ff2b55',
      ornamentIce: '#68c4ff',
      ornamentRose: '#ffb8d0',
      starCore: '#fffcf2',
      starTip: '#ffda82',
      snow: '#eaf2ff',
      reflection: '#f0d498',
      fireflyA: '#ffe199',
      fireflyB: '#ffbfa3',
      uiAccent: '#ecc88a',
      uiAccentSoft: 'rgba(236, 200, 138, 0.22)',
    },
    aurora: {
      label: '极光冰雪蓝',
      bgEdge: '#02040a',
      bgCenter: '#07162b',
      bgAura: '#0a253a',
      coreGold: '#e8f6ff',
      coreIvory: '#f5fbff',
      pineDark: '#0d2f3f',
      pineMid: '#1c5c72',
      pineHighlight: '#74bdd2',
      accentGold: '#a9dfff',
      accentAmber: '#79e3cf',
      ribbonA: '#9be5ff',
      ribbonB: '#6ff0d8',
      ribbonC: '#c5d4ff',
      ornamentGold: '#9edbff',
      ornamentRuby: '#f2f9ff',
      ornamentIce: '#5cf2d8',
      ornamentRose: '#b9b8ff',
      starCore: '#f6fcff',
      starTip: '#96d7ff',
      snow: '#d8eeff',
      reflection: '#8fd8f5',
      fireflyA: '#9ce6ff',
      fireflyB: '#74f5dc',
      uiAccent: '#9de3ff',
      uiAccentSoft: 'rgba(157, 227, 255, 0.22)',
    },
  },
};
