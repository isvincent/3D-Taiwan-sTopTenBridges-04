/**
 * 智慧橋樑數位雙生多維度遙測儀表板（Digital Twin Telemetry HUD）
 * 即時渲染：主跨結構微撓度與風振諧波示波器、陣風風速與風向、斜索／桁架應力負載率、
 * 潮汐水文／峽谷落差、交通車流計數、大鵬灣即時開橋仰角計與 Tone.js 聲學頻譜儀。
 */

export class BridgeTelemetryDashboard {
  constructor(audioEngine) {
    this.audioEngine = audioEngine;
    this.currentBridge = null;
    this.specialActive = false;
    this.waveCanvas = document.getElementById('telemetry-wave-canvas');
    this.waveCtx = this.waveCanvas ? this.waveCanvas.getContext('2d') : null;
    this.historyDeflection = new Array(72).fill(0);
    this.historyCable = new Array(72).fill(0);
    this._accum = 0;

    this.els = {
      windVal: document.getElementById('tele-wind-val'),
      windDir: document.getElementById('tele-wind-dir'),
      deflectVal: document.getElementById('tele-deflect-val'),
      loadVal: document.getElementById('tele-load-val'),
      loadBar: document.getElementById('tele-load-bar'),
      waterLabel: document.getElementById('tele-water-label'),
      waterVal: document.getElementById('tele-water-val'),
      trafficVal: document.getElementById('tele-traffic-val'),
      trafficUnit: document.getElementById('tele-traffic-unit'),
      specLength: document.getElementById('spec-length'),
      specSpan: document.getElementById('spec-span'),
      specTower: document.getElementById('spec-tower'),
      specYear: document.getElementById('spec-year'),
      specCoords: document.getElementById('spec-coords'),
      mechanismStatus: document.getElementById('tele-mech-status'),
      spectrumWrap: document.getElementById('audio-spectrum-bars')
    };

    this._initSpectrumBars();
  }

  _initSpectrumBars() {
    if (!this.els.spectrumWrap) return;
    this.els.spectrumWrap.innerHTML = '';
    this.specBars = [];
    for (let i = 0; i < 12; i++) {
      const bar = document.createElement('span');
      bar.className = 'spec-bar';
      this.els.spectrumWrap.appendChild(bar);
      this.specBars.push(bar);
    }
  }

  setBridge(bridgeData) {
    this.currentBridge = bridgeData;
    this.specialActive = false;
    if (!bridgeData) return;

    const s = bridgeData.specs;
    const tb = bridgeData.telemetryBase;
    if (this.els.specLength) this.els.specLength.textContent = s.totalLength;
    if (this.els.specSpan) this.els.specSpan.textContent = s.mainSpan;
    if (this.els.specTower) this.els.specTower.textContent = s.towerHeight;
    if (this.els.specYear) this.els.specYear.textContent = s.completedYear;
    if (this.els.specCoords) {
      this.els.specCoords.textContent = `${bridgeData.coords[1].toFixed(4)}°N, ${bridgeData.coords[0].toFixed(4)}°E`;
    }
    if (this.els.windDir) this.els.windDir.textContent = tb.windDir;
    if (this.els.waterLabel) this.els.waterLabel.textContent = tb.waterLabel;
    if (this.els.trafficUnit) this.els.trafficUnit.textContent = tb.trafficUnit;

    this.historyDeflection.fill(0);
    this.historyCable.fill(0);
  }

  update(elapsed, dt, engineState = {}) {
    if (!this.currentBridge) return;
    this.specialActive = Boolean(engineState.specialActive);

    // 音訊頻譜柱每幀流暢更新
    if (this.specBars && this.audioEngine) {
      const levels = this.audioEngine.getSpectrumLevels(this.specBars.length);
      for (let i = 0; i < this.specBars.length; i++) {
        this.specBars[i].style.transform = `scaleY(${levels[i].toFixed(2)})`;
      }
    }

    // 遙測數值與示波器每 0.12 秒取樣更新一次，兼具真實感與高效能
    this._accum += dt;
    if (this._accum < 0.12) return;
    this._accum = 0;

    const tb = this.currentBridge.telemetryBase;
    const boost = this.specialActive ? 1.32 : 1.0;

    const wind = Math.max(0.8, tb.windSpeed * boost + Math.sin(elapsed * 1.3) * 0.9 + (Math.random() - 0.5) * 0.4);
    const deflect = tb.deflectionMm * boost + Math.sin(elapsed * 2.7) * (tb.deflectionMm * 0.22);
    const load = Math.min(94, Math.round(tb.cableLoadPct * (this.specialActive ? 1.12 : 1) + Math.sin(elapsed * 1.9) * 2.5));

    const waterDelta = tb.waterLevelM > 50 ? 0 : Math.sin(elapsed * 0.4) * 0.08;
    const water = tb.waterLevelM + waterDelta;

    let traffic = Math.round(tb.trafficRate * (this.specialActive ? 1.35 : 1) + Math.sin(elapsed * 0.8) * (tb.trafficRate * 0.06));
    if (this.currentBridge.id === 'dapeng' && engineState.basculeAngleDeg > 2) {
      traffic = 0; // 大鵬灣開橋柵欄放下期間，橋面通行流量歸零管制！
    }

    this.latest = { wind, deflect, load, water, traffic, trafficMax: tb.trafficRate * 1.6 };

    if (this.els.windVal) this.els.windVal.textContent = `${wind.toFixed(1)} m/s`;
    if (this.els.deflectVal) this.els.deflectVal.textContent = `±${Math.abs(deflect).toFixed(1)} mm`;
    if (this.els.loadVal) this.els.loadVal.textContent = `${load}%`;
    if (this.els.loadBar) this.els.loadBar.style.width = `${load}%`;
    if (this.els.waterVal) this.els.waterVal.textContent = `${water.toFixed(1)} m`;
    if (this.els.trafficVal) this.els.trafficVal.textContent = traffic.toLocaleString('zh-TW');

    if (this.els.mechanismStatus) {
      if (this.currentBridge.id === 'dapeng') {
        const deg = (engineState.basculeAngleDeg || 0).toFixed(1);
        this.els.mechanismStatus.textContent =
          deg > 0.5 ? `油壓活動橋面仰角：${deg}° / 75.0°（航道開啟管制中）` : '活動橋面閉鎖中（仰角 0.0°・抗震鎖銷正常）';
      } else {
        this.els.mechanismStatus.textContent = this.specialActive
          ? `動態展演中：${this.currentBridge.specialAction.activeLabel}`
          : '結構光纖感測與支承阻尼系統運作正常';
      }
    }

    // 推入示波器歷史佇列並重繪雙通道波形
    const normDef = Math.sin(elapsed * 3.4) * 0.45 * boost + Math.cos(elapsed * 7.1) * 0.22;
    const normCab = Math.cos(elapsed * 2.3) * 0.35 * boost + Math.sin(elapsed * 5.2) * 0.18;
    this.historyDeflection.push(normDef);
    this.historyDeflection.shift();
    this.historyCable.push(normCab);
    this.historyCable.shift();

    this._drawOscilloscope();
  }

  _drawOscilloscope() {
    if (!this.waveCtx || !this.waveCanvas) return;
    const ctx = this.waveCtx;
    const w = this.waveCanvas.width;
    const h = this.waveCanvas.height;

    ctx.clearRect(0, 0, w, h);

    // 格線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    for (let x = 0; x < w; x += 36) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();

    // 通道 A：主跨微撓度振動曲線（青藍）
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    this.historyDeflection.forEach((v, idx) => {
      const x = (idx / (this.historyDeflection.length - 1)) * w;
      const y = h / 2 - v * (h * 0.38);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 通道 B：主索／桁架張力諧波（琥珀金）
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    this.historyCable.forEach((v, idx) => {
      const x = (idx / (this.historyCable.length - 1)) * w;
      const y = h / 2 - v * (h * 0.32);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}
