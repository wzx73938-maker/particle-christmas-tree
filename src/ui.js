import { CONFIG } from './config.js';

const GESTURE_LABELS = {
  FIST: '手势追踪 · 握拳汇聚圣诞树',
  OPEN_PALM: '手势追踪 · 张开星云绽放',
  PINCH: '手势追踪 · 双指捏合缩放',
  POINTING: '指尖魔杖 · 轻挥拨动星尘',
  PEACE: '剪刀手许愿 · 放飞星愿天灯 ✨',
  GRAVITY_ORB: '引力奇点 · 双手汇聚星河',
  TRACKING: '手势追踪 · 掌心环绕视角',
  NONE: '手势待命 · 伸出手掌即可交互',
};

const MODE_LABELS = {
  both: '混合',
  photos: '照片',
  text: '文字',
  off: '关闭',
};

export class UIController {
  constructor({
    onTogglePalette,
    onToggleMorph,
    onRequestCamera,
    onCycleEasterMode,
    onUploadPhotos,
    onLaunchWish,
    onToggleAudio,
  }) {
    this.onTogglePalette = onTogglePalette;
    this.onToggleMorph = onToggleMorph;
    this.onRequestCamera = onRequestCamera;
    this.onCycleEasterMode = onCycleEasterMode;
    this.onUploadPhotos = onUploadPhotos;
    this.onLaunchWish = onLaunchWish;
    this.onToggleAudio = onToggleAudio;

    this.paletteBtn = document.getElementById('palette-btn');
    this.paletteLabel = document.getElementById('palette-label');
    this.statusDot = document.getElementById('status-dot');
    this.statusText = document.getElementById('status-text');
    this.morphBtn = document.getElementById('morph-btn');
    this.easterModeBtn = document.getElementById('easter-mode-btn');
    this.easterModeLabel = document.getElementById('easter-mode-label');
    this.photoUploadBtn = document.getElementById('photo-upload-btn');
    this.photoUploadInput = document.getElementById('photo-upload-input');
    this.wishBtn = document.getElementById('wish-btn');
    this.audioBtn = document.getElementById('audio-btn');
    this.cameraDock = document.getElementById('camera-dock');
    this.cameraFrame = document.getElementById('camera-frame');
    this.camCollapseBtn = document.getElementById('cam-collapse-btn');
    this.camExpandBtn = document.getElementById('cam-expand-btn');
    this.camExpandLabel = document.getElementById('cam-expand-label');

    this.videoEl = document.getElementById('cam-video');
    this.overlayCanvas = document.getElementById('cam-overlay');

    this.isCollapsed = true;
    this.cameraActive = false;
    this.lastStatusText = '';
    this.lastNormalStatus = '';
    this.flashUntil = 0;
    this.flashTimer = null;

    this.#bindEvents();
  }

  #bindEvents() {
    this.paletteBtn?.addEventListener('click', () => {
      this.onTogglePalette?.();
    });

    this.morphBtn?.addEventListener('click', () => {
      this.onToggleMorph?.();
    });

    this.camCollapseBtn?.addEventListener('click', () => {
      this.setCameraCollapsed(true);
    });

    this.camExpandBtn?.addEventListener('click', () => {
      if (this.cameraActive) {
        this.setCameraCollapsed(false);
      } else {
        this.onRequestCamera?.();
      }
    });

    this.easterModeBtn?.addEventListener('click', () => {
      this.onCycleEasterMode?.();
    });

    this.photoUploadBtn?.addEventListener('click', () => {
      this.photoUploadInput?.click();
    });

    this.wishBtn?.addEventListener('click', () => {
      this.onLaunchWish?.();
    });

    this.audioBtn?.addEventListener('click', () => {
      this.onToggleAudio?.();
    });

    this.photoUploadInput?.addEventListener('change', (e) => {
      const files = e.target?.files;
      if (files && files.length > 0) {
        this.onUploadPhotos?.(files);
      }
      if (this.photoUploadInput) {
        this.photoUploadInput.value = '';
      }
    });
  }

  setAudioPlaying(playing) {
    this.audioBtn?.classList.toggle('is-active', Boolean(playing));
  }

  setEasterEggMode(mode) {
    if (this.easterModeLabel) {
      this.easterModeLabel.textContent = MODE_LABELS[mode] || MODE_LABELS.both;
    }
    this.easterModeBtn?.classList.toggle('is-off', mode === 'off');
  }

  setPalette(paletteKey) {
    const pal = CONFIG.palettes[paletteKey] || CONFIG.palettes.champagne;
    document.documentElement.style.setProperty('--accent', pal.uiAccent);
    document.documentElement.style.setProperty('--accent-soft', pal.uiAccentSoft);
    if (this.paletteLabel) {
      this.paletteLabel.textContent = pal.label;
    }
  }

  setPaletteLabel(label) {
    if (this.paletteLabel && label) {
      this.paletteLabel.textContent = label;
    }
  }

  setMorphTarget(morphTarget) {
    if (this.morphBtn) {
      this.morphBtn.textContent = morphTarget > 0.5 ? '星树' : '星云';
    }
  }

  setCameraCollapsed(collapsed) {
    this.isCollapsed = collapsed;
    if (!this.cameraDock || !this.cameraFrame) return;
    this.cameraDock.classList.toggle('is-collapsed', collapsed);
    this.cameraFrame.setAttribute('aria-hidden', collapsed ? 'true' : 'false');
  }

  toggleCameraCollapsed() {
    if (!this.cameraActive) {
      this.onRequestCamera?.();
      return;
    }
    this.setCameraCollapsed(!this.isCollapsed);
  }

  setCameraMode(mode) {
    if (mode === 'camera') {
      this.cameraActive = true;
      this.statusDot?.classList.remove('is-fallback');
      if (this.camExpandLabel) {
        this.camExpandLabel.textContent = '手势预览';
      }
      this.setCameraCollapsed(false);
    } else if (mode === 'initializing') {
      this.cameraActive = false;
      this.#setStatus('正在连接手势摄像头…（键鼠已可用）');
    } else {
      this.cameraActive = false;
      this.statusDot?.classList.add('is-fallback');
      if (this.camExpandLabel) {
        this.camExpandLabel.textContent = '开启手势';
      }
      this.setCameraCollapsed(true);
      this.#setStatus('键鼠模式 · 拖拽 / 双击许愿 / 空格星云 / G 引力球');
    }
  }

  setOrbKeyStatus(active) {
    if (active) {
      this.#setStatus('引力奇点 · 按住 G 汇聚星河（松开绽放）', false);
    } else if (this.lastNormalStatus) {
      this.#setStatus(this.lastNormalStatus, false);
    }
  }

  updateHandStatus(handState) {
    if (!handState) return;
    if (handState.mode === 'camera') {
      const label = GESTURE_LABELS[handState.gesture] || GESTURE_LABELS.NONE;
      this.#setStatus(label);
    }
  }

  setCustomStatus(text) {
    this.#setStatus(text, false);
  }

  flashNoticeStatus(text, durationMs = 2400) {
    this.flashUntil = performance.now() + durationMs;
    if (this.flashTimer !== null) {
      clearTimeout(this.flashTimer);
    }
    this.#applyStatusText(text);
    this.flashTimer = setTimeout(() => {
      this.flashTimer = null;
      this.flashUntil = 0;
      if (this.lastNormalStatus) {
        this.#applyStatusText(this.lastNormalStatus);
      }
    }, durationMs);
  }

  #setStatus(text, remember = true) {
    if (remember) {
      this.lastNormalStatus = text;
    }
    if (performance.now() < this.flashUntil) return;
    this.#applyStatusText(text);
  }

  #applyStatusText(text) {
    if (text === this.lastStatusText) return;
    this.lastStatusText = text;
    if (this.statusText) {
      this.statusText.textContent = text;
    }
  }
}
