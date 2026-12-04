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
    canopyCount: 18000,      // Main layered pine canopy + inner warm core + outer fairy dust
    ribbonCount: 2600,       // 2 opposing spiral light ribbons (1,300 per strand)
    ornamentCount: 260,      // Outer jewel ornaments
    topStarCount: 900,       // 3D volumetric star atop the tree
    snowCount: 1400,         // Depth-of-field falling snow
    reflectionCount: 2200,   // Circular starlight reflection beneath the tree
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
    threshold: 0.65,
    strength: 0.50,
    radius: 0.58,
    exposure: 1.0,
    nebulaStrengthBoost: 0.12,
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
      baseBrightness: 0.54,   // Linear RGB multiplier strictly < bloom.threshold (0.65)
      focusBrightness: 0.63,  // Linear RGB multiplier on focused front card (< 0.65)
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
      ribbonA: '#ffdfa0',
      ribbonB: '#f2be8f',
      ornamentGold: '#ffd875',
      ornamentRuby: '#e62448',
      ornamentIce: '#63b8ff',
      starCore: '#fffbf0',
      starTip: '#ffd98a',
      snow: '#e6eefc',
      reflection: '#e8cf9a',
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
      ribbonA: '#9de3ff',
      ribbonB: '#7ee8d4',
      ornamentGold: '#9edbff',
      ornamentRuby: '#eef7ff',
      ornamentIce: '#6ce8d4',
      starCore: '#f6fcff',
      starTip: '#96d7ff',
      snow: '#d8eeff',
      reflection: '#8fd8f5',
      uiAccent: '#9de3ff',
      uiAccentSoft: 'rgba(157, 227, 255, 0.22)',
    },
  },
};
