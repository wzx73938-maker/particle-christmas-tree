import { CONFIG } from './config.js';

const STORAGE_KEY = 'starlight_christmas_tree_diy_v1';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function isValidHex(str) {
  return typeof str === 'string' && /^#[0-9a-fA-F]{6}$/.test(str);
}

export class DiyStudio {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.isOpen = false;

    this.state = {
      theme: 'champagne',
      tintHex: CONFIG.DIY_THEMES.champagne.tintHex,
      tintMix: 0.0,
      line1: CONFIG.NEBULA_EASTER_EGG.blessingText?.[0] || 'Merry Christmas',
      line2: CONFIG.NEBULA_EASTER_EGG.blessingText?.[1] || '2026',
      bloomStrength: CONFIG.bloom.strength,
      spinSpeed: CONFIG.easing.idleRotateSpeed,
      sizeScale: 1.0,
      spiralTwist: 0.0,
      showSnow: true,
    };

    this.#cacheDom();
    this.#bindEvents();
    this.#loadFromStorage();
    this.#loadFromUrl();
    this.#syncDom();
  }

  #cacheDom() {
    this.toggleBtn = document.getElementById('diy-toggle-btn');
    this.drawer = document.getElementById('diy-drawer');
    this.closeBtn = document.getElementById('diy-close-btn');
    this.themeBtns = Array.from(document.querySelectorAll('[data-diy-theme]'));
    this.colorInput = document.getElementById('diy-color-input');
    this.colorHexLabel = document.getElementById('diy-color-hex');
    this.line1Input = document.getElementById('diy-line1');
    this.line2Input = document.getElementById('diy-line2');
    this.applyTextBtn = document.getElementById('diy-apply-text');
    this.bloomRange = document.getElementById('diy-bloom');
    this.bloomVal = document.getElementById('diy-bloom-val');
    this.spinRange = document.getElementById('diy-spin');
    this.spinVal = document.getElementById('diy-spin-val');
    this.sizeRange = document.getElementById('diy-size');
    this.sizeVal = document.getElementById('diy-size-val');
    this.twistRange = document.getElementById('diy-twist');
    this.twistVal = document.getElementById('diy-twist-val');
    this.snowToggle = document.getElementById('diy-snow');
    this.showerBtn = document.getElementById('diy-wish-shower');
    this.snapshotBtn = document.getElementById('diy-snapshot');
    this.tourBtn = document.getElementById('diy-tour-btn');
    this.zenBtn = document.getElementById('diy-zen-btn');
    this.uploadPhotoBtn = document.getElementById('diy-upload-photo');
    this.resetPhotoBtn = document.getElementById('diy-reset-photo');
    this.shareBtn = document.getElementById('diy-share-link');
    this.resetBtn = document.getElementById('diy-reset-all');
  }

  #bindEvents() {
    this.toggleBtn?.addEventListener('click', () => this.toggle());
    this.closeBtn?.addEventListener('click', () => this.setOpen(false));

    this.themeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-diy-theme');
        this.applyTheme(key);
      });
    });

    this.colorInput?.addEventListener('input', (e) => {
      const hex = e.target.value;
      if (!isValidHex(hex)) return;
      this.state.theme = 'custom';
      this.state.tintHex = hex;
      this.state.tintMix = 0.78;
      this.#syncDom();
      this.#emitVisuals();
      this.#saveToStorage();
      this.callbacks.onAccentChange?.(hex, '自定义色');
    });

    const commitText = () => {
      const l1 = (this.line1Input?.value || '').trim().slice(0, 28);
      const l2 = (this.line2Input?.value || '').trim().slice(0, 28);
      const lines = [l1, l2].filter(Boolean);
      if (lines.length === 0) return;
      this.state.line1 = l1;
      this.state.line2 = l2;
      this.#saveToStorage();
      this.callbacks.onUpdateText?.(lines, true);
    };

    this.applyTextBtn?.addEventListener('click', commitText);
    [this.line1Input, this.line2Input].forEach((input) => {
      input?.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          commitText();
        }
      });
    });

    this.bloomRange?.addEventListener('input', (e) => {
      this.state.bloomStrength = clamp(parseFloat(e.target.value) || 0.62, 0.2, 1.15);
      this.#syncDom();
      this.#emitVisuals();
      this.#saveToStorage();
    });

    this.spinRange?.addEventListener('input', (e) => {
      this.state.spinSpeed = clamp(parseFloat(e.target.value) || 0, 0, 0.50);
      this.#syncDom();
      this.#emitVisuals();
      this.#saveToStorage();
    });

    this.sizeRange?.addEventListener('input', (e) => {
      this.state.sizeScale = clamp(parseFloat(e.target.value) || 1.0, 0.65, 1.45);
      this.#syncDom();
      this.#emitVisuals();
      this.#saveToStorage();
    });

    this.twistRange?.addEventListener('input', (e) => {
      this.state.spiralTwist = clamp(parseFloat(e.target.value) || 0, 0, 2.4);
      this.#syncDom();
      this.#emitVisuals();
      this.#saveToStorage();
    });

    this.snowToggle?.addEventListener('change', (e) => {
      this.state.showSnow = Boolean(e.target.checked);
      this.#emitVisuals();
      this.#saveToStorage();
    });

    this.showerBtn?.addEventListener('click', () => {
      this.callbacks.onWishShower?.();
    });

    this.snapshotBtn?.addEventListener('click', () => {
      this.callbacks.onCaptureSnapshot?.();
    });

    this.tourBtn?.addEventListener('click', () => {
      this.callbacks.onToggleTour?.();
    });

    this.zenBtn?.addEventListener('click', () => {
      this.callbacks.onToggleZen?.();
    });

    this.uploadPhotoBtn?.addEventListener('click', () => {
      this.callbacks.onRequestUploadPhotos?.();
    });

    this.resetPhotoBtn?.addEventListener('click', () => {
      this.callbacks.onResetPhotos?.();
    });

    this.shareBtn?.addEventListener('click', () => {
      this.copyShareLink();
    });

    this.resetBtn?.addEventListener('click', () => {
      this.resetDefaults();
    });
  }

  #saveToStorage() {
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  #loadFromStorage() {
    try {
      const raw = window.localStorage?.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (saved.theme && (CONFIG.DIY_THEMES[saved.theme] || saved.theme === 'custom')) {
        this.state.theme = saved.theme;
      }
      if (isValidHex(saved.tintHex)) this.state.tintHex = saved.tintHex;
      if (typeof saved.tintMix === 'number') this.state.tintMix = clamp(saved.tintMix, 0, 1);
      if (typeof saved.line1 === 'string') this.state.line1 = saved.line1.slice(0, 28);
      if (typeof saved.line2 === 'string') this.state.line2 = saved.line2.slice(0, 28);
      if (typeof saved.bloomStrength === 'number') this.state.bloomStrength = clamp(saved.bloomStrength, 0.2, 1.15);
      if (typeof saved.spinSpeed === 'number') this.state.spinSpeed = clamp(saved.spinSpeed, 0, 0.50);
      if (typeof saved.sizeScale === 'number') this.state.sizeScale = clamp(saved.sizeScale, 0.65, 1.45);
      if (typeof saved.spiralTwist === 'number') this.state.spiralTwist = clamp(saved.spiralTwist, 0, 2.4);
      if (typeof saved.showSnow === 'boolean') this.state.showSnow = saved.showSnow;
    } catch {
      // Ignore corrupted local storage
    }
  }

  #loadFromUrl() {
    const params = new URLSearchParams(window.location.search);
    if (!params || Array.from(params.keys()).length === 0) return;

    const theme = params.get('theme');
    if (theme && CONFIG.DIY_THEMES[theme]) {
      const preset = CONFIG.DIY_THEMES[theme];
      this.state.theme = theme;
      this.state.tintHex = preset.tintHex;
      this.state.tintMix = preset.tintMix;
    }

    const tint = params.get('tint');
    if (tint) {
      const hex = tint.startsWith('#') ? tint : `#${tint}`;
      if (isValidHex(hex)) {
        this.state.tintHex = hex;
        this.state.tintMix = clamp(parseFloat(params.get('tmix') ?? '0.78') || 0.78, 0, 1);
        if (!theme || !CONFIG.DIY_THEMES[theme]) this.state.theme = 'custom';
      }
    }

    const t1 = params.get('t1');
    const t2 = params.get('t2');
    if (t1 !== null || t2 !== null) {
      this.state.line1 = (t1 || '').trim().slice(0, 28);
      this.state.line2 = (t2 || '').trim().slice(0, 28);
    }

    const bloom = parseFloat(params.get('bloom'));
    if (Number.isFinite(bloom)) this.state.bloomStrength = clamp(bloom, 0.2, 1.15);

    const spin = parseFloat(params.get('spin'));
    if (Number.isFinite(spin)) this.state.spinSpeed = clamp(spin, 0, 0.65);

    const size = parseFloat(params.get('size'));
    if (Number.isFinite(size)) this.state.sizeScale = clamp(size, 0.65, 1.45);

    const twist = parseFloat(params.get('twist'));
    if (Number.isFinite(twist)) this.state.spiralTwist = clamp(twist, 0, 2.4);

    const snow = params.get('snow');
    if (snow === '0' || snow === 'false') this.state.showSnow = false;
  }

  applyInitialState() {
    const preset = CONFIG.DIY_THEMES[this.state.theme];
    if (preset) {
      this.callbacks.onBasePalette?.(preset.basePalette);
    }
    this.#emitVisuals();
    if (this.state.theme === 'custom') {
      this.callbacks.onAccentChange?.(this.state.tintHex, '自定义色');
    } else if (preset && preset.tintMix > 0) {
      this.callbacks.onAccentChange?.(this.state.tintHex, preset.label);
    }
    const lines = [this.state.line1, this.state.line2].filter(Boolean);
    if (lines.length > 0) {
      this.callbacks.onUpdateText?.(lines, false);
    }
  }

  applyTheme(key) {
    const preset = CONFIG.DIY_THEMES[key];
    if (!preset) return;
    this.state.theme = key;
    this.state.tintHex = preset.tintHex;
    this.state.tintMix = preset.tintMix;
    this.callbacks.onBasePalette?.(preset.basePalette);
    this.#syncDom();
    this.#emitVisuals();
    this.#saveToStorage();
    this.callbacks.onAccentChange?.(preset.swatch, preset.tintMix > 0 ? preset.label : null);
    this.callbacks.onNotify?.(`已切换主题 · ${preset.label}`);
  }

  syncExternalPalette(paletteKey) {
    if (paletteKey === 'champagne' || paletteKey === 'aurora') {
      const preset = CONFIG.DIY_THEMES[paletteKey];
      this.state.theme = paletteKey;
      this.state.tintHex = preset.tintHex;
      this.state.tintMix = 0.0;
      this.#syncDom();
      this.#emitVisuals();
    }
  }

  resetDefaults() {
    this.state = {
      theme: 'champagne',
      tintHex: CONFIG.DIY_THEMES.champagne.tintHex,
      tintMix: 0.0,
      line1: 'Merry Christmas',
      line2: '2026',
      bloomStrength: CONFIG.bloom.strength,
      spinSpeed: CONFIG.easing.idleRotateSpeed,
      sizeScale: 1.0,
      spiralTwist: 0.0,
      showSnow: true,
    };
    try {
      window.localStorage?.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    this.callbacks.onBasePalette?.('champagne');
    this.callbacks.onUpdateText?.(['Merry Christmas', '2026'], false);
    this.callbacks.onResetPhotos?.(true);
    this.#syncDom();
    this.#emitVisuals();
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    this.callbacks.onNotify?.('已恢复默认电影级配置');
  }

  buildShareUrl() {
    const url = new URL(window.location.href);
    url.search = '';
    const p = url.searchParams;
    if (this.state.theme !== 'champagne') p.set('theme', this.state.theme);
    if (this.state.theme === 'custom') {
      p.set('tint', this.state.tintHex.replace('#', ''));
      p.set('tmix', this.state.tintMix.toFixed(2));
    }
    if (this.state.line1 !== 'Merry Christmas' || this.state.line2 !== '2026') {
      p.set('t1', this.state.line1);
      p.set('t2', this.state.line2);
    }
    if (Math.abs(this.state.bloomStrength - CONFIG.bloom.strength) > 0.02) {
      p.set('bloom', this.state.bloomStrength.toFixed(2));
    }
    if (Math.abs(this.state.spinSpeed - CONFIG.easing.idleRotateSpeed) > 0.01) {
      p.set('spin', this.state.spinSpeed.toFixed(2));
    }
    if (Math.abs(this.state.sizeScale - 1.0) > 0.02) {
      p.set('size', this.state.sizeScale.toFixed(2));
    }
    if (this.state.spiralTwist > 0.02) {
      p.set('twist', this.state.spiralTwist.toFixed(2));
    }
    if (!this.state.showSnow) {
      p.set('snow', '0');
    }
    return url.toString();
  }

  async copyShareLink() {
    const shareUrl = this.buildShareUrl();
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', shareUrl);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        this.callbacks.onNotify?.('专属 DIY 链接已复制，发给朋友即可看到你的定制圣诞树 ✨', 3000);
        return shareUrl;
      }
    } catch {
      // Fallback below
    }
    this.callbacks.onNotify?.('链接已更新至浏览器地址栏，可直接复制分享 ✨', 3000);
    return shareUrl;
  }

  setOpen(open) {
    this.isOpen = Boolean(open);
    this.drawer?.classList.toggle('is-open', this.isOpen);
    this.drawer?.setAttribute('aria-hidden', this.isOpen ? 'false' : 'true');
    this.toggleBtn?.classList.toggle('is-active', this.isOpen);
  }

  toggle() {
    this.setOpen(!this.isOpen);
  }

  setTourActive(active) {
    this.tourBtn?.classList.toggle('is-active', Boolean(active));
    if (this.tourBtn) {
      this.tourBtn.textContent = active ? '🎬 停止巡游' : '🎬 电影巡游';
    }
  }

  #syncDom() {
    this.themeBtns.forEach((btn) => {
      const k = btn.getAttribute('data-diy-theme');
      btn.classList.toggle('is-selected', k === this.state.theme);
    });
    if (this.colorInput) this.colorInput.value = this.state.tintHex;
    if (this.colorHexLabel) this.colorHexLabel.textContent = this.state.tintHex.toUpperCase();
    if (this.line1Input && document.activeElement !== this.line1Input) {
      this.line1Input.value = this.state.line1;
    }
    if (this.line2Input && document.activeElement !== this.line2Input) {
      this.line2Input.value = this.state.line2;
    }
    if (this.bloomRange) this.bloomRange.value = String(this.state.bloomStrength);
    if (this.bloomVal) this.bloomVal.textContent = this.state.bloomStrength.toFixed(2);
    if (this.spinRange) this.spinRange.value = String(this.state.spinSpeed);
    if (this.spinVal) this.spinVal.textContent = `${this.state.spinSpeed.toFixed(2)}×`;
    if (this.sizeRange) this.sizeRange.value = String(this.state.sizeScale);
    if (this.sizeVal) this.sizeVal.textContent = `${Math.round(this.state.sizeScale * 100)}%`;
    if (this.twistRange) this.twistRange.value = String(this.state.spiralTwist);
    if (this.twistVal) this.twistVal.textContent = this.state.spiralTwist.toFixed(2);
    if (this.snowToggle) this.snowToggle.checked = this.state.showSnow;
  }

  #emitVisuals() {
    this.callbacks.onVisualChange?.({
      bloomStrength: this.state.bloomStrength,
      spinSpeed: this.state.spinSpeed,
      sizeScale: this.state.sizeScale,
      spiralTwist: this.state.spiralTwist,
      customTintHex: this.state.tintHex,
      tintMix: this.state.tintMix,
      showSnow: this.state.showSnow,
    });
  }

  getState() {
    return { ...this.state, isOpen: this.isOpen };
  }
}
