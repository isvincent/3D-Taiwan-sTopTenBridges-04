/**
 * Tone.js 程序化空間環境音訊與互動音效合成引擎
 * 免外部 MP3 音檔，純程式碼即時合成十大橋樑專屬環境音景（海浪、峽谷山風、溪流、車流）
 * 以及特色機關音效（船隻汽笛、五分車鳴笛、大鵬灣開橋警示鐘與油壓聲、UI 與人物對話提示音）。
 */

export class BridgeAudioEngine {
  constructor() {
    this.enabled = false;
    this.initialized = false;
    this.currentPreset = 'ocean';
    this._ambientLoopTimer = null;
  }

  async _ensureInit() {
    if (this.initialized) return true;
    const Tone = window.Tone;
    if (!Tone) return false;

    await Tone.start();

    // 主輸出音量與 FFT 頻譜分析器（供右上儀表板繪製動態聲學頻譜）
    this.analyser = new Tone.Analyser('fft', 32);
    this.masterGain = new Tone.Gain(0.55).connect(this.analyser).toDestination();

    // 環境背景白／粉紅／棕噪音＋自動低通濾波模擬海浪與風聲起伏
    this.noise = new Tone.Noise('pink');
    this.autoFilter = new Tone.AutoFilter({
      frequency: 0.14,
      baseFrequency: 160,
      octaves: 2.6
    }).connect(this.masterGain);
    this.autoFilter.start();

    this.noiseGain = new Tone.Gain(0.18).connect(this.autoFilter);
    this.noise.connect(this.noiseGain);

    // 和弦／空靈泛音與汽笛合成器
    this.reverb = new Tone.Reverb({ decay: 2.8, wet: 0.45 }).connect(this.masterGain);
    this.polySynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.08, decay: 0.4, sustain: 0.25, release: 1.4 }
    }).connect(this.reverb);
    this.polySynth.volume.value = -12;

    // 汽笛與機械低頻合成器
    this.hornSynth = new Tone.Synth({
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.18, decay: 0.3, sustain: 0.6, release: 0.9 }
    }).connect(this.reverb);
    this.hornSynth.volume.value = -15;

    this.initialized = true;
    return true;
  }

  async toggle() {
    const ok = await this._ensureInit();
    if (!ok) return false;

    this.enabled = !this.enabled;
    if (this.enabled) {
      this.noise.start();
      this.applyBridgePreset(this.currentPreset);
      this.playChime('on');
    } else {
      this.noise.stop();
      if (this._ambientLoopTimer) {
        clearInterval(this._ambientLoopTimer);
        this._ambientLoopTimer = null;
      }
    }
    return this.enabled;
  }

  applyBridgePreset(presetName) {
    this.currentPreset = presetName || 'ocean';
    if (!this.initialized || !this.enabled) return;

    const configs = {
      ocean: { type: 'brown', rate: 0.12, baseFreq: 140, gain: 0.24, notes: ['C4', 'G4', 'D5'] },
      estuary: { type: 'pink', rate: 0.16, baseFreq: 210, gain: 0.17, notes: ['D4', 'A4', 'F#5'] },
      rail_plain: { type: 'pink', rate: 0.32, baseFreq: 260, gain: 0.13, notes: ['G3', 'D4', 'B4'] },
      highway: { type: 'brown', rate: 0.45, baseFreq: 190, gain: 0.2, notes: ['A3', 'E4', 'C5'] },
      strait: { type: 'brown', rate: 0.22, baseFreq: 240, gain: 0.28, notes: ['E4', 'B4', 'G5'] },
      harbor: { type: 'brown', rate: 0.14, baseFreq: 155, gain: 0.2, notes: ['F3', 'C4', 'A4'] },
      baroque_river: { type: 'pink', rate: 0.18, baseFreq: 310, gain: 0.11, notes: ['C5', 'E5', 'G5', 'B5'] },
      mountain_ruin: { type: 'pink', rate: 0.1, baseFreq: 380, gain: 0.09, notes: ['A4', 'C5', 'E5'] },
      canyon: { type: 'pink', rate: 0.09, baseFreq: 420, gain: 0.16, notes: ['E4', 'G4', 'B4', 'D5'] },
      bascule_bay: { type: 'brown', rate: 0.15, baseFreq: 170, gain: 0.19, notes: ['G4', 'B4', 'D5'] }
    };

    const cfg = configs[this.currentPreset] || configs.ocean;
    this.noise.type = cfg.type;
    this.autoFilter.frequency.rampTo(cfg.rate, 0.8);
    this.autoFilter.baseFrequency = cfg.baseFreq;
    this.noiseGain.gain.rampTo(cfg.gain, 0.8);

    // 切換橋樑時播放柔和空間主題泛音
    this.polySynth.triggerAttackRelease(cfg.notes, '1.2n');

    if (this._ambientLoopTimer) clearInterval(this._ambientLoopTimer);
    this._ambientLoopTimer = setInterval(() => {
      if (!this.enabled) return;
      const pick = cfg.notes[Math.floor(Math.random() * cfg.notes.length)];
      this.polySynth.triggerAttackRelease(pick, '0.6n', undefined, 0.35);
    }, 6200);
  }

  playSpecialEffect(bridgeId) {
    if (!this.initialized || !this.enabled) return;
    const Tone = window.Tone;
    const now = Tone.now();

    if (bridgeId === 'dapeng') {
      // 大鵬灣開橋警示雙音鐘聲＋低頻油壓運轉聲
      this.polySynth.triggerAttackRelease(['E5', 'B5'], '0.2n', now);
      this.polySynth.triggerAttackRelease(['E5', 'B5'], '0.2n', now + 0.35);
      this.hornSynth.triggerAttackRelease('G2', '1.4n', now + 0.6);
    } else if (bridgeId === 'xiluo') {
      // 台糖五分車清脆懷舊雙汽笛
      this.hornSynth.triggerAttackRelease('A4', '0.28n', now);
      this.hornSynth.triggerAttackRelease('C#5', '0.55n', now + 0.32);
    } else if (bridgeId === 'nanfangao' || bridgeId === 'kinmen' || bridgeId === 'penghu') {
      // 漁船與海港低沉渾厚出港汽笛
      this.hornSynth.triggerAttackRelease('D3', '0.9n', now);
      this.hornSynth.triggerAttackRelease('A2', '1.1n', now + 0.15);
    } else {
      // 輕軌發車／光雕啟動和弦
      this.polySynth.triggerAttackRelease(['C4', 'G4', 'C5', 'E5'], '0.7n', now);
    }
  }

  playChime(type = 'click') {
    if (!this.initialized || !this.enabled) return;
    if (type === 'npc') {
      this.polySynth.triggerAttackRelease(['E5', 'A5'], '0.22n');
    } else if (type === 'on') {
      this.polySynth.triggerAttackRelease(['C4', 'E4', 'G4', 'C5'], '0.5n');
    } else {
      this.polySynth.triggerAttackRelease('G5', '0.08n', undefined, 0.4);
    }
  }

  getSpectrumLevels(barCount = 12) {
    if (!this.initialized || !this.enabled || !this.analyser) {
      return new Array(barCount).fill(0.08);
    }
    const values = this.analyser.getValue();
    const out = [];
    for (let i = 0; i < barCount; i++) {
      const db = values[i % values.length] || -100;
      const norm = Math.max(0.08, Math.min(1, (db + 92) / 62));
      out.push(norm);
    }
    return out;
  }
}
