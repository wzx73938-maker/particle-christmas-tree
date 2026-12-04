export const BACKGROUND_VERT = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

export const BACKGROUND_FRAG = /* glsl */ `
  uniform vec2 uResolution;
  uniform float uPaletteMix;
  uniform float uMorph;
  uniform vec3 uBgEdgeA;
  uniform vec3 uBgCenterA;
  uniform vec3 uBgAuraA;
  uniform vec3 uBgEdgeB;
  uniform vec3 uBgCenterB;
  uniform vec3 uBgAuraB;

  varying vec2 vUv;

  float interleavedGradientNoise(vec2 fragCoord) {
    vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
    return fract(magic.z * fract(dot(fragCoord, magic.xy)));
  }

  void main() {
    vec3 edgeCol = mix(uBgEdgeA, uBgEdgeB, uPaletteMix);
    vec3 centerCol = mix(uBgCenterA, uBgCenterB, uPaletteMix);
    vec3 auraCol = mix(uBgAuraA, uBgAuraB, uPaletteMix);

    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 centered = vUv - vec2(0.5, 0.48);
    centered.x *= aspect * 0.68;

    float radialDist = length(centered);
    float radialGlow = exp(-radialDist * radialDist * 3.2);

    vec2 auraOffset = vUv - vec2(0.5, 0.46);
    auraOffset.x *= aspect * 1.15;
    auraOffset.y *= 0.72;
    float auraDist = length(auraOffset);
    float treeAura = exp(-auraDist * auraDist * 7.5) * mix(0.48, 0.30, uMorph);

    vec3 col = mix(edgeCol, centerCol, clamp(radialGlow, 0.0, 1.0));
    col += auraCol * treeAura;

    float vignette = smoothstep(1.25, 0.25, radialDist);
    col *= mix(0.76, 1.0, vignette);

    // Subtle 8-bit dither to prevent gradient banding
    float dither = (interleavedGradientNoise(gl_FragCoord.xy) - 0.5) / 255.0;
    col = max(col + dither, 0.0);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const CANOPY_VERT = /* glsl */ `
  attribute vec3 aNebulaPos;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute float aSize;
  attribute float aPhase;
  attribute float aFreq;
  attribute float aMorphSeed;
  attribute float aRadiance;
  attribute float aRibbonT;

  uniform float uTime;
  uniform float uMorph;
  uniform float uPaletteMix;
  uniform float uPixelRatio;
  uniform float uMaxPointSize;
  uniform float uMode; // 0.0 = canopy, 1.0 = ribbon, 2.0 = floor reflection
  uniform float uNebulaSpin;
  uniform vec3 uPointerPos;
  uniform float uPointerActive;
  uniform float uPointerRadius;
  uniform float uPointerRepel;
  uniform float uPointerSwirl;
  uniform float uPointerGlow;
  uniform vec3 uOrbCenter;
  uniform float uOrbStrength;
  uniform float uOrbRadius;
  uniform float uOrbPhase;
  uniform float uOrbBurst;
  uniform float uOrbBurstStrength;
  uniform float uOrbCoreGlow;

  varying vec3 vColor;
  varying float vRadiance;
  varying float vAlpha;

  mat2 rot2D(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    float delay = aMorphSeed * 0.34;
    float m = smoothstep(delay, delay + 0.66, uMorph);

    vec3 pos = mix(position, aNebulaPos, m);

    // Helical spiral trajectory during morph transition
    float arc = sin(m * 3.14159265);
    float arcAngle = arc * (1.8 + aMorphSeed * 1.35);
    pos.xz = rot2D(arcAngle) * pos.xz;
    pos.y += arc * (0.35 + 0.55 * aMorphSeed);

    // Subtle living breeze sway in tree state
    float heightNorm = clamp((position.y + 3.8) / 8.5, 0.0, 1.0);
    float swayAmp = (1.0 - m) * (0.015 + 0.032 * heightNorm);
    pos.x += sin(uTime * 0.85 + aPhase + position.y * 0.6) * swayAmp;
    pos.z += cos(uTime * 0.72 + aPhase * 1.3 + position.y * 0.5) * swayAmp;

    // Differential orbital spin in nebula state
    float nebulaR = length(aNebulaPos.xz);
    float spinAngle = m * uTime * uNebulaSpin / (1.0 + nebulaR * 0.12);
    pos.xz = rot2D(spinAngle) * pos.xz;

    // Twinkle and mode-specific luminance modulation
    float twinkle = 0.78 + 0.22 * sin(uTime * aFreq + aPhase);
    float size = aSize;
    float radiance = aRadiance * twinkle;
    float alpha = 1.0;

    if (uMode > 0.5 && uMode < 1.5) {
      // Flowing ribbon pulse travelling upward along the dual helices
      float waveA = pow(0.5 + 0.5 * sin(aRibbonT * 18.0 - uTime * 2.1 + aPhase * 0.35), 3.0);
      float waveB = 0.5 + 0.5 * sin(aRibbonT * 7.0 - uTime * 1.05 + aPhase);
      radiance = aRadiance * (0.68 + 0.82 * waveA + 0.18 * waveB);
      size *= 0.88 + 0.42 * waveA;
    } else if (uMode >= 1.5) {
      // Base starlight reflection ripples subtly and dissolves in nebula mode
      float ripple = 0.75 + 0.25 * sin(length(position.xz) * 3.4 - uTime * 1.35 + aPhase);
      radiance *= ripple;
      alpha *= 1.0 - 0.86 * m;
    }

    vec3 worldPos = (modelMatrix * vec4(pos, 1.0)).xyz;
    if (uPointerActive > 0.001) {
      float fieldScale = (uMode >= 1.5) ? 0.35 : 1.0;
      vec3 delta = worldPos - uPointerPos;
      float pDist = length(delta);
      if (pDist < uPointerRadius) {
        float norm = 1.0 - pDist / max(uPointerRadius, 0.001);
        float falloff = norm * norm * (3.0 - 2.0 * norm);
        vec3 radialDir = pDist > 0.0001 ? delta / pDist : vec3(0.0, 1.0, 0.0);
        vec3 tangent = cross(vec3(0.18, 1.0, 0.22), radialDir);
        float tanLen = length(tangent);
        tangent = tanLen > 0.0001 ? tangent / tanLen : vec3(1.0, 0.0, 0.0);
        float pStrength = falloff * uPointerActive * fieldScale;
        worldPos += radialDir * (uPointerRepel * pStrength)
                  + tangent * (uPointerSwirl * pStrength * sin(norm * 3.14159265));
        radiance *= (1.0 + pStrength * uPointerGlow);
        size *= (1.0 + pStrength * 0.28);
      }
    }

    if (uOrbStrength > 0.001 || uOrbBurst > 0.001) {
      float orbDelay = aMorphSeed * 0.28;
      float s = smoothstep(orbDelay, orbDelay + 0.72, uOrbStrength);

      float h1 = fract(aPhase * 0.1591549 + aMorphSeed * 1.73);
      float h2 = fract(aPhase * 0.7131 + aMorphSeed * 3.17);
      float h3 = fract(aPhase * 1.3719 + aMorphSeed * 0.61);

      float rNorm = pow(h1, 0.78);
      float orbR = uOrbRadius * (0.12 + 0.88 * rNorm);
      float armIndex = floor(h2 * 3.0);
      float armOffset = (fract(h2 * 3.0) - 0.5) * (0.55 + 0.35 * rNorm);
      float baseAngle = armIndex * 2.0943951 + rNorm * 4.2 + armOffset;
      float speedFactor = 1.0 + (1.0 - rNorm) * 1.65;
      float spiralTwist = (1.0 - s) * (5.2 + aMorphSeed * 3.5);
      float angle = baseAngle + uOrbPhase * speedFactor + spiralTwist;

      vec3 localOrb;
      if (h3 < 0.22) {
        float cosPhi = h3 / 0.22 * 2.0 - 1.0;
        float sinPhi = sqrt(max(0.0, 1.0 - cosPhi * cosPhi));
        float coreR = orbR * 0.36;
        localOrb = vec3(coreR * sinPhi * cos(angle), coreR * cosPhi * 0.85, coreR * sinPhi * sin(angle));
      } else {
        float diskY = (h3 - 0.61) * orbR * 0.30;
        localOrb = vec3(orbR * cos(angle), diskY, orbR * sin(angle));
        localOrb.yz = rot2D(0.38) * localOrb.yz;
      }

      vec3 orbTarget = uOrbCenter + localOrb;
      vec3 rel = worldPos - uOrbCenter;
      float pullArc = sin(s * 3.14159265) * (2.6 + aMorphSeed * 1.8);
      rel.xz = rot2D(pullArc) * rel.xz;
      worldPos = mix(uOrbCenter + rel, orbTarget, s);

      if (uOrbBurst > 0.001) {
        float dirLen = length(localOrb);
        vec3 burstDir = dirLen > 0.001 ? localOrb / dirLen : vec3(0.0, 1.0, 0.0);
        float burstSpeed = (0.55 + 0.95 * fract(aPhase * 2.31)) * uOrbBurstStrength;
        worldPos += burstDir * (burstSpeed * uOrbBurst);
      }

      float coreProx = pow(1.0 - rNorm, 2.0);
      float orbLumScale = mix(1.0, 0.24 + 0.42 * coreProx * (0.5 + uOrbCoreGlow), s);
      radiance = radiance * orbLumScale + uOrbBurst * 0.45 * radiance;
      size *= mix(1.0, 0.56, s);
    }

    vColor = mix(aColorA, aColorB, uPaletteMix);
    vRadiance = radiance;
    vAlpha = alpha;

    vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(size * uPixelRatio * (310.0 / max(-mvPosition.z, 0.5)), 1.0, uMaxPointSize);
  }
`;

export const SOFT_STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vRadiance;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float core = exp(-d * d * 15.0);
    float mid = exp(-d * d * 4.5) * 0.52;
    float halo = pow(max(0.0, 1.0 - d), 2.8) * 0.25;
    float intensity = (core + mid + halo) * vAlpha;

    vec3 col = mix(vColor, vec3(1.0, 0.98, 0.95), core * 0.30);
    gl_FragColor = vec4(col * vRadiance * intensity, intensity);
  }
`;

export const JEWEL_STAR_VERT = /* glsl */ `
  attribute vec3 aNebulaPos;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute float aSize;
  attribute float aPhase;
  attribute float aFreq;
  attribute float aMorphSeed;
  attribute float aRadiance;
  attribute float aFlare;

  uniform float uTime;
  uniform float uMorph;
  uniform float uPaletteMix;
  uniform float uPixelRatio;
  uniform float uMaxPointSize;
  uniform float uNebulaSpin;
  uniform vec3 uPointerPos;
  uniform float uPointerActive;
  uniform float uPointerRadius;
  uniform float uPointerRepel;
  uniform float uPointerSwirl;
  uniform float uPointerGlow;
  uniform vec3 uOrbCenter;
  uniform float uOrbStrength;
  uniform float uOrbRadius;
  uniform float uOrbPhase;
  uniform float uOrbBurst;
  uniform float uOrbBurstStrength;
  uniform float uOrbCoreGlow;

  varying vec3 vColor;
  varying float vRadiance;
  varying float vFlare;

  mat2 rot2D(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    float delay = aMorphSeed * 0.34;
    float m = smoothstep(delay, delay + 0.66, uMorph);

    vec3 pos = mix(position, aNebulaPos, m);

    float arc = sin(m * 3.14159265);
    float arcAngle = arc * (1.8 + aMorphSeed * 1.35);
    pos.xz = rot2D(arcAngle) * pos.xz;
    pos.y += arc * (0.35 + 0.55 * aMorphSeed);

    float nebulaR = length(aNebulaPos.xz);
    float spinAngle = m * uTime * uNebulaSpin / (1.0 + nebulaR * 0.12);
    pos.xz = rot2D(spinAngle) * pos.xz;

    // Gentle breathing for top star halo & ornaments
    float breath = 1.0 + 0.08 * sin(uTime * 1.6 + aPhase) * step(0.4, aFlare);
    float twinkle = 0.84 + 0.16 * sin(uTime * aFreq + aPhase);
    float radiance = aRadiance * twinkle * breath;
    float sizeScale = 1.0;

    vec3 worldPos = (modelMatrix * vec4(pos, 1.0)).xyz;
    if (uPointerActive > 0.001) {
      vec3 delta = worldPos - uPointerPos;
      float pDist = length(delta);
      if (pDist < uPointerRadius) {
        float norm = 1.0 - pDist / max(uPointerRadius, 0.001);
        float falloff = norm * norm * (3.0 - 2.0 * norm);
        vec3 radialDir = pDist > 0.0001 ? delta / pDist : vec3(0.0, 1.0, 0.0);
        vec3 tangent = cross(vec3(0.18, 1.0, 0.22), radialDir);
        float tanLen = length(tangent);
        tangent = tanLen > 0.0001 ? tangent / tanLen : vec3(1.0, 0.0, 0.0);
        float pStrength = falloff * uPointerActive;
        worldPos += radialDir * (uPointerRepel * 0.72 * pStrength)
                  + tangent * (uPointerSwirl * 0.72 * pStrength * sin(norm * 3.14159265));
        radiance *= (1.0 + pStrength * uPointerGlow * 0.65);
        sizeScale *= (1.0 + pStrength * 0.22);
      }
    }

    if (uOrbStrength > 0.001 || uOrbBurst > 0.001) {
      float orbDelay = aMorphSeed * 0.28;
      float s = smoothstep(orbDelay, orbDelay + 0.72, uOrbStrength);

      float h1 = fract(aPhase * 0.1591549 + aMorphSeed * 1.73);
      float h2 = fract(aPhase * 0.7131 + aMorphSeed * 3.17);
      float h3 = fract(aPhase * 1.3719 + aMorphSeed * 0.61);

      float rNorm = pow(h1, 0.78);
      float orbR = uOrbRadius * (0.20 + 0.80 * rNorm);
      float armIndex = floor(h2 * 3.0);
      float armOffset = (fract(h2 * 3.0) - 0.5) * (0.55 + 0.35 * rNorm);
      float baseAngle = armIndex * 2.0943951 + rNorm * 4.2 + armOffset;
      float speedFactor = 1.0 + (1.0 - rNorm) * 1.5;
      float spiralTwist = (1.0 - s) * (4.8 + aMorphSeed * 3.2);
      float angle = baseAngle + uOrbPhase * speedFactor + spiralTwist;

      vec3 localOrb = vec3(orbR * cos(angle), (h3 - 0.5) * orbR * 0.42, orbR * sin(angle));
      localOrb.yz = rot2D(0.38) * localOrb.yz;

      vec3 orbTarget = uOrbCenter + localOrb;
      vec3 rel = worldPos - uOrbCenter;
      rel.xz = rot2D(sin(s * 3.14159265) * (2.4 + aMorphSeed * 1.6)) * rel.xz;
      worldPos = mix(uOrbCenter + rel, orbTarget, s);

      if (uOrbBurst > 0.001) {
        float dirLen = length(localOrb);
        vec3 burstDir = dirLen > 0.001 ? localOrb / dirLen : vec3(0.0, 1.0, 0.0);
        float burstSpeed = (0.55 + 0.95 * fract(aPhase * 2.31)) * uOrbBurstStrength;
        worldPos += burstDir * (burstSpeed * uOrbBurst);
      }

      float coreProx = pow(1.0 - rNorm, 2.0);
      radiance *= mix(1.0, 0.38 + 0.38 * coreProx * (0.5 + uOrbCoreGlow), s) + uOrbBurst * 0.45;
      sizeScale *= mix(1.0, 0.68, s);
    }

    vColor = mix(aColorA, aColorB, uPaletteMix);
    vRadiance = radiance;
    vFlare = aFlare;

    vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float pSize = aSize * breath * sizeScale * uPixelRatio * (310.0 / max(-mvPosition.z, 0.5));
    gl_PointSize = clamp(pSize, 1.5, uMaxPointSize);
  }
`;

export const JEWEL_STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vRadiance;
  varying float vFlare;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float core = exp(-d * d * 18.0);
    float bokeh = exp(-d * d * 4.8) * 0.48;
    float outer = pow(max(0.0, 1.0 - d), 3.2) * 0.24;

    // Subtle 4-point optical diffraction glint
    float glintH = exp(-abs(uv.y) * 34.0) * exp(-abs(uv.x) * 6.5);
    float glintV = exp(-abs(uv.x) * 34.0) * exp(-abs(uv.y) * 6.5);
    float glint = (glintH + glintV) * 0.42 * vFlare * (1.0 - smoothstep(0.55, 1.0, d));

    float intensity = core + bokeh + outer + glint;
    float whiteMix = clamp(core * 0.38 + glint * 0.35, 0.0, 1.0);
    vec3 col = mix(vColor, vec3(1.0, 0.99, 0.96), whiteMix);

    gl_FragColor = vec4(col * vRadiance * intensity, intensity);
  }
`;

export const SNOW_VERT = /* glsl */ `
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute float aSize;
  attribute float aSpeed;
  attribute float aPhase;
  attribute float aDrift;

  uniform float uTime;
  uniform float uPaletteMix;
  uniform float uPixelRatio;
  uniform float uMinY;
  uniform float uMaxY;
  uniform float uMaxPointSize;

  varying vec3 vColor;
  varying float vSoftness;
  varying float vAlpha;

  void main() {
    float span = uMaxY - uMinY;
    vec3 pos = position;
    pos.y = mod(position.y - uTime * aSpeed - uMinY, span) + uMinY;
    pos.x += sin(uTime * 0.55 + aPhase) * aDrift;
    pos.z += cos(uTime * 0.48 + aPhase * 1.17) * aDrift;

    // Fade gently near top/bottom vertical wrap boundaries
    float edgeFade = smoothstep(uMinY, uMinY + 1.8, pos.y) * (1.0 - smoothstep(uMaxY - 1.8, uMaxY, pos.y));

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float camDist = max(-mvPosition.z, 0.6);

    // Shallow depth-of-field bokeh effect for foreground snowflakes
    float nearBoost = smoothstep(6.2, 2.2, camDist);
    float farFade = smoothstep(32.0, 10.0, camDist);

    vColor = mix(aColorA, aColorB, uPaletteMix);
    vSoftness = mix(0.25, 0.95, nearBoost);
    vAlpha = edgeFade * mix(0.55, 0.24, nearBoost) * (0.35 + 0.65 * farFade);

    gl_Position = projectionMatrix * mvPosition;
    float size = aSize * (1.0 + nearBoost * 2.1);
    gl_PointSize = clamp(size * uPixelRatio * (270.0 / camDist), 1.0, uMaxPointSize);
  }
`;

export const SNOW_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vSoftness;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float crisp = exp(-d * d * 8.5);
    float bokeh = smoothstep(1.0, 0.28, d) * 0.68 + exp(-d * d * 3.0) * 0.32;
    float shape = mix(crisp, bokeh, vSoftness);

    float intensity = shape * vAlpha;
    gl_FragColor = vec4(vColor * intensity, intensity);
  }
`;

export const TEXT_PARTICLE_VERT = /* glsl */ `
  attribute vec3 aTextPos;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute float aSize;
  attribute float aPhase;
  attribute float aFreq;
  attribute float aMorphSeed;
  attribute float aRadiance;

  uniform float uTime;
  uniform float uTextMorph;
  uniform float uVisibility;
  uniform float uPaletteMix;
  uniform float uPixelRatio;
  uniform float uMaxPointSize;
  uniform vec3 uPointerPos;
  uniform float uPointerActive;
  uniform float uPointerRadius;
  uniform float uPointerRepel;
  uniform float uPointerSwirl;
  uniform float uPointerGlow;
  uniform vec3 uOrbCenter;
  uniform float uOrbStrength;
  uniform float uOrbRadius;
  uniform float uOrbPhase;
  uniform float uOrbBurst;
  uniform float uOrbBurstStrength;
  uniform float uOrbCoreGlow;

  varying vec3 vColor;
  varying float vRadiance;
  varying float vAlpha;

  mat2 rot2D(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    float delay = aMorphSeed * 0.28;
    float m = smoothstep(delay, delay + 0.72, uTextMorph);

    vec3 pos = mix(position, aTextPos, m);

    // Graceful helical swirl during transition out from / back into the tree
    float arc = sin(m * 3.14159265);
    pos.xz = rot2D(arc * (1.45 + aMorphSeed * 1.1)) * pos.xz;
    pos.y += arc * (0.28 + 0.35 * aMorphSeed);

    // Subtle 3D Z-wave and gentle breathing hover once formed
    pos.z += sin(uTime * 1.35 + aTextPos.x * 0.85 + aPhase) * 0.08 * m;
    pos.y += cos(uTime * 1.1 + aTextPos.x * 0.6 + aPhase) * 0.03 * m;

    float twinkle = 0.80 + 0.20 * sin(uTime * aFreq + aPhase);
    float radiance = aRadiance * twinkle;
    float sizeScale = 0.75 + 0.25 * m;

    vec3 worldPos = (modelMatrix * vec4(pos, 1.0)).xyz;
    if (uPointerActive > 0.001) {
      vec3 delta = worldPos - uPointerPos;
      float pDist = length(delta);
      if (pDist < uPointerRadius) {
        float norm = 1.0 - pDist / max(uPointerRadius, 0.001);
        float falloff = norm * norm * (3.0 - 2.0 * norm);
        vec3 radialDir = pDist > 0.0001 ? delta / pDist : vec3(0.0, 1.0, 0.0);
        vec3 tangent = cross(vec3(0.18, 1.0, 0.22), radialDir);
        float tanLen = length(tangent);
        tangent = tanLen > 0.0001 ? tangent / tanLen : vec3(1.0, 0.0, 0.0);
        float pStrength = falloff * uPointerActive;
        worldPos += radialDir * (uPointerRepel * 0.85 * pStrength)
                  + tangent * (uPointerSwirl * 0.85 * pStrength * sin(norm * 3.14159265));
        radiance *= (1.0 + pStrength * uPointerGlow * 0.75);
        sizeScale *= (1.0 + pStrength * 0.22);
      }
    }

    if (uOrbStrength > 0.001 || uOrbBurst > 0.001) {
      float s = smoothstep(aMorphSeed * 0.28, aMorphSeed * 0.28 + 0.72, uOrbStrength);
      float h1 = fract(aPhase * 0.1591549 + aMorphSeed * 1.73);
      float h2 = fract(aPhase * 0.7131 + aMorphSeed * 3.17);
      float rNorm = pow(h1, 0.75);
      float orbR = uOrbRadius * (0.25 + 0.75 * rNorm);
      float angle = h2 * 6.2831853 + uOrbPhase * (1.0 + (1.0 - rNorm) * 1.4) + (1.0 - s) * 4.5;
      vec3 localOrb = vec3(orbR * cos(angle), (fract(aPhase * 1.37) - 0.5) * orbR * 0.45, orbR * sin(angle));
      localOrb.yz = rot2D(0.32) * localOrb.yz;
      worldPos = mix(worldPos, uOrbCenter + localOrb, s);
      if (uOrbBurst > 0.001) {
        float dirLen = length(localOrb);
        vec3 burstDir = dirLen > 0.001 ? localOrb / dirLen : vec3(0.0, 1.0, 0.0);
        worldPos += burstDir * ((0.5 + 0.8 * h1) * uOrbBurstStrength * uOrbBurst);
      }
      radiance *= 1.0 + s * (0.25 + uOrbCoreGlow * 0.65) + uOrbBurst * 0.45;
    }

    vColor = mix(aColorA, aColorB, uPaletteMix);
    vRadiance = radiance;
    vAlpha = uVisibility * smoothstep(0.02, 0.24, m);

    vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float pSize = aSize * sizeScale * uPixelRatio * (310.0 / max(-mvPosition.z, 0.5));
    gl_PointSize = clamp(pSize, 1.0, uMaxPointSize);
  }
`;

export const PHOTO_CARD_VERT = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PHOTO_CARD_FRAG = /* glsl */ `
  uniform sampler2D uPhotoMap;
  uniform float uOpacity;
  uniform float uFocus;
  uniform float uPaletteMix;
  uniform float uBrightness;
  uniform float uImageAspect;
  uniform float uCardAspect;
  uniform float uFrameAspect;
  uniform vec3 uBorderColorA;
  uniform vec3 uBorderColorB;

  varying vec2 vUv;

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    vec2 p = (vUv - 0.5) * vec2(uCardAspect, 1.0);
    vec2 halfCard = vec2(uCardAspect * 0.5 - 0.005, 0.495);
    float dOuter = sdRoundedBox(p, halfCard, 0.035);
    float outerMask = 1.0 - smoothstep(0.0, 0.008, dOuter);
    if (outerMask * uOpacity < 0.004) discard;

    // Luxury frosted midnight velvet Polaroid mat (kept strictly below bloom threshold)
    vec3 matA = vec3(0.015, 0.022, 0.048);
    vec3 matB = vec3(0.012, 0.026, 0.056);
    vec3 matCol = mix(matA, matB, uPaletteMix);
    float subtleSheen = (1.0 - vUv.y) * 0.014 + (0.012 * uFocus);
    matCol += vec3(subtleSheen);

    // Subtle hairline champagne-gold / aurora-ice border accent
    vec3 borderCol = mix(uBorderColorA, uBorderColorB, uPaletteMix);
    float rimMask = smoothstep(0.016, 0.005, abs(dOuter + 0.010));
    vec3 cardCol = mix(matCol, borderCol * (0.34 + 0.20 * uFocus), rimMask * 0.78);

    // Inner Polaroid photo window: x in [0.075, 0.925], y in [0.19, 0.925]
    vec2 winMin = vec2(0.075, 0.19);
    vec2 winMax = vec2(0.925, 0.925);
    vec2 winSize = winMax - winMin;
    vec2 winUv = (vUv - winMin) / winSize;

    // Aspect-preserving cover crop
    vec2 sampleUv = winUv;
    float aspectRatio = uImageAspect / max(uFrameAspect, 0.01);
    if (aspectRatio > 1.0) {
      sampleUv.x = (winUv.x - 0.5) / aspectRatio + 0.5;
    } else {
      sampleUv.y = (winUv.y - 0.5) * aspectRatio + 0.5;
    }

    vec3 photoLin = texture2D(uPhotoMap, clamp(sampleUv, 0.0, 1.0)).rgb * uBrightness;

    // Inner photo window SDF for crisp anti-aliased edge + thin hairline
    vec2 winCenter = (winMin + winMax) * 0.5;
    vec2 pWin = (vUv - winCenter) * vec2(uCardAspect, 1.0);
    vec2 halfWin = vec2(winSize.x * uCardAspect * 0.5, winSize.y * 0.5);
    float dWin = sdRoundedBox(pWin, halfWin, 0.014);
    float winMask = 1.0 - smoothstep(0.0, 0.006, dWin);
    float innerRim = smoothstep(0.007, 0.001, abs(dWin));

    cardCol = mix(cardCol, borderCol * (0.28 + 0.16 * uFocus), innerRim * 0.55);
    vec3 finalCol = mix(cardCol, photoLin, winMask);

    float finalAlpha = outerMask * mix(0.90, 1.0, winMask) * uOpacity;
    gl_FragColor = vec4(finalCol, finalAlpha);
  }
`;

export const WAND_TRAIL_VERT = /* glsl */ `
  attribute float aAge;
  attribute float aLifetime;
  attribute float aSize;
  attribute float aColorMix;
  attribute float aSeed;

  uniform float uTime;
  uniform float uPaletteMix;
  uniform float uPixelRatio;
  uniform float uMaxPointSize;
  uniform vec3 uColorHotA;
  uniform vec3 uColorGoldA;
  uniform vec3 uColorTailA;
  uniform vec3 uColorHotB;
  uniform vec3 uColorGoldB;
  uniform vec3 uColorTailB;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vTwinkle;

  void main() {
    float alive = step(0.0, aAge) * step(aAge, aLifetime - 0.001);
    float life = clamp(aAge / max(aLifetime, 0.001), 0.0, 1.0);

    float birth = smoothstep(0.0, 0.08, life);
    float decay = pow(1.0 - life, 1.75);
    float twinkle = 0.72 + 0.28 * sin(uTime * (8.0 + aSeed * 10.0) + aSeed * 37.0);

    vec3 colA = mix(uColorHotA, uColorGoldA, smoothstep(0.0, 0.35, life));
    colA = mix(colA, uColorTailA, smoothstep(0.35, 1.0, life));

    vec3 colB = mix(uColorHotB, uColorGoldB, smoothstep(0.0, 0.35, life));
    colB = mix(colB, uColorTailB, smoothstep(0.35, 1.0, life));

    vColor = mix(colA, colB, uPaletteMix) * (1.0 + aColorMix * 0.22);
    vAlpha = birth * decay * alive;
    vTwinkle = twinkle;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float pSize = aSize * (1.0 - 0.48 * life) * uPixelRatio * (310.0 / max(-mvPosition.z, 0.5));
    gl_PointSize = clamp(pSize * alive, 0.0, uMaxPointSize);
  }
`;

export const WAND_TRAIL_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vTwinkle;

  void main() {
    if (vAlpha <= 0.003) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float core = exp(-d * d * 9.0);
    float halo = exp(-d * d * 3.0) * 0.62 + pow(max(0.0, 1.0 - d), 2.6) * 0.28;
    float intensity = (core + halo) * vAlpha * vTwinkle;

    vec3 col = mix(vColor, vec3(1.0, 0.98, 0.94), core * 0.58);
    gl_FragColor = vec4(col * 1.95 * intensity, intensity);
  }
`;

export const ORB_CORE_VERT = /* glsl */ `
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute float aSize;
  attribute float aPhase;
  attribute float aOrbitR;
  attribute float aTilt;
  attribute float aRadiance;

  uniform float uTime;
  uniform float uPaletteMix;
  uniform float uPixelRatio;
  uniform float uMaxPointSize;
  uniform float uOrbStrength;
  uniform float uOrbRadius;
  uniform float uOrbPhase;
  uniform float uOrbBurst;
  uniform float uOrbCoreGlow;

  varying vec3 vColor;
  varying float vRadiance;
  varying float vAlpha;

  mat2 rot2D(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    float vis = max(uOrbStrength, uOrbBurst * 0.85);
    float scaleR = mix(0.25, uOrbRadius * 0.62, uOrbStrength) + uOrbBurst * 1.85;
    float spin = uOrbPhase * (1.2 + (1.0 - aOrbitR) * 2.2) + aPhase;

    vec3 pos = position * scaleR;
    pos.xz = rot2D(spin) * pos.xz;
    pos.yz = rot2D(aTilt) * pos.yz;

    float pulse = 1.0 + 0.14 * sin(uTime * 3.8 + aPhase);
    vColor = mix(aColorA, aColorB, uPaletteMix);
    vRadiance = aRadiance * (0.85 + uOrbCoreGlow * 0.85 + uOrbBurst * 0.45) * pulse;
    vAlpha = smoothstep(0.02, 0.28, vis) * (1.0 - uOrbBurst * 0.55);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float pSize = aSize * (0.65 + 0.55 * vis) * pulse * uPixelRatio * (310.0 / max(-mvPosition.z, 0.5));
    gl_PointSize = clamp(pSize, 0.0, uMaxPointSize);
  }
`;
