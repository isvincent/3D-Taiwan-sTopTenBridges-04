/**
 * 儀表 HUD 系統（v2.0 優化新增）
 * - 鏡頭羅盤：依攝影機方位即時旋轉的方位盤（N／E／S／W）
 * - 攝影機儀表：高度、與焦點距離、俯仰角、FPS 幀率、模擬當地時刻
 * - 遙測面板類比指針儀表：風速計、結構負載率、即時車流量（Canvas 繪製、指針阻尼擺動）
 */

const TIME_BASE = { day: 10 * 60 + 30, sunset: 17 * 60 + 42, night: 21 * 60 + 8 };

function setupCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || canvas.width;
  const h = canvas.clientHeight || canvas.height;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

class AnalogGauge {
  constructor(canvas, { label, unit, max, color, decimals = 0, warn = 0.8 }) {
    this.canvas = canvas;
    this.opts = { label, unit, max, color, decimals, warn };
    this.value = 0;
    this.shown = 0;
    this.resize();
  }
  resize() {
    if (!this.canvas) return;
    Object.assign(this, setupCanvas(this.canvas));
  }
  set(v, max) {
    this.value = v;
    if (max) this.opts.max = max;
  }
  draw(dt) {
    if (!this.ctx) return;
    const { ctx, w, h } = this;
    const o = this.opts;
    // 指針阻尼趨近
    this.shown += (this.value - this.shown) * Math.min(1, dt * 6);
    const cx = w / 2;
    const cy = h * 0.5;
    const r = Math.min(w * 0.38, h * 0.4);
    const a0 = Math.PI * 0.8;
    const a1 = Math.PI * 2.2;
    ctx.clearRect(0, 0, w, h);

    // 底弧與警戒區
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(148,163,184,0.18)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(239,68,68,0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0 + (a1 - a0) * o.warn, a1);
    ctx.stroke();

    const t = Math.max(0, Math.min(1, this.shown / o.max));
    ctx.strokeStyle = o.color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a0 + (a1 - a0) * t);
    ctx.stroke();

    // 刻度
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(226,232,240,0.45)';
    for (let i = 0; i <= 10; i++) {
      const a = a0 + ((a1 - a0) * i) / 10;
      const r1 = r - 7;
      const r2 = r - (i % 5 === 0 ? 13 : 10);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // 指針
    const ang = a0 + (a1 - a0) * t;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * (r - 12), cy + Math.sin(ang) * (r - 12));
    ctx.stroke();
    ctx.fillStyle = o.color;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // 數值與標籤
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(`${this.shown.toFixed(o.decimals)}`, cx, cy + r * 0.62);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(`${o.label}（${o.unit}）`, cx, h - 3);
  }
}

export class InstrumentHUD {
  constructor(engine, dashboard) {
    this.engine = engine;
    this.dashboard = dashboard;
    this.compass = document.getElementById('hud-compass');
    this.els = {
      heading: document.getElementById('hud-heading'),
      alt: document.getElementById('hud-alt'),
      dist: document.getElementById('hud-dist'),
      pitch: document.getElementById('hud-pitch'),
      fps: document.getElementById('hud-fps'),
      clock: document.getElementById('hud-clock')
    };
    if (this.compass) Object.assign(this, { c: setupCanvas(this.compass) });

    this.gauges = [
      new AnalogGauge(document.getElementById('gauge-wind'), { label: '風速', unit: 'm/s', max: 30, color: '#38bdf8', decimals: 1, warn: 0.6 }),
      new AnalogGauge(document.getElementById('gauge-load'), { label: '負載', unit: '%', max: 100, color: '#f59e0b', warn: 0.85 }),
      new AnalogGauge(document.getElementById('gauge-traffic'), { label: '車流', unit: 'PCU/h', max: 1000, color: '#10b981', warn: 0.9 })
    ];

    this._acc = 0;
    this._frames = 0;
    this._fpsAcc = 0;
    this.fps = 60;
    this.clockStart = performance.now();
    window.addEventListener('resize', () => {
      if (this.compass) this.c = setupCanvas(this.compass);
      this.gauges.forEach((g) => g.resize());
    });
  }

  /* 面板展開後重新量測 canvas 尺寸 */
  refreshLayout() {
    this.gauges.forEach((g) => g.resize());
  }

  update(dt) {
    this._frames++;
    this._fpsAcc += dt;
    if (this._fpsAcc >= 0.5) {
      this.fps = this._frames / this._fpsAcc;
      this._frames = 0;
      this._fpsAcc = 0;
    }

    const lt = this.dashboard?.latest;
    if (lt) {
      this.gauges[0].set(lt.wind);
      this.gauges[1].set(lt.load);
      this.gauges[2].set(lt.traffic, Math.max(500, Math.ceil(lt.trafficMax / 500) * 500));
    }
    this.gauges.forEach((g) => g.draw(dt));

    this._acc += dt;
    if (this._acc < 0.08) return;
    this._acc = 0;

    const cam = this.engine.camera.position;
    const tgt = this.engine.controls.target;
    const dx = cam.x - tgt.x;
    const dz = cam.z - tgt.z;
    const dy = cam.y - tgt.y;
    const dist = Math.hypot(dx, dy, dz);
    // 場景 +z 視為南方：鏡頭看向 (tgt - cam)
    const headingRad = Math.atan2(-dx, dz); // 0 = 朝北(-z)
    let headingDeg = (((headingRad * 180) / Math.PI) + 360) % 360;
    const pitch = (Math.asin(Math.max(-1, Math.min(1, dy / (dist || 1)))) * 180) / Math.PI;

    if (this.els.heading) this.els.heading.textContent = `${headingDeg.toFixed(0).padStart(3, '0')}° ${this._dirName(headingDeg)}`;
    if (this.els.alt) this.els.alt.textContent = `${(cam.y * 2.2).toFixed(0)} m`;
    if (this.els.dist) this.els.dist.textContent = `${(dist * 2.2).toFixed(0)} m`;
    if (this.els.pitch) this.els.pitch.textContent = `${(-pitch).toFixed(0)}°`;
    if (this.els.fps) this.els.fps.textContent = `${this.fps.toFixed(0)}`;
    if (this.els.clock) {
      const base = TIME_BASE[this.engine.timeOfDay] ?? TIME_BASE.day;
      const mins = base + (performance.now() - this.clockStart) / 1000 / 10; // 10 秒 = 1 分鐘
      const hh = Math.floor(mins / 60) % 24;
      const mm = Math.floor(mins % 60);
      this.els.clock.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    this._drawCompass(headingRad);
  }

  resetClock() {
    this.clockStart = performance.now();
  }

  _dirName(d) {
    const names = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
    return names[Math.round(d / 45) % 8];
  }

  _drawCompass(headingRad) {
    if (!this.c) return;
    const { ctx, w, h } = this.c;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) / 2 - 3;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(6,16,31,0.78)';
    ctx.strokeStyle = 'rgba(56,189,248,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-headingRad);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const len = i % 9 === 0 ? 7 : 3.5;
      ctx.strokeStyle = i % 9 === 0 ? '#e2e8f0' : 'rgba(148,163,184,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.sin(a) * (r - 2), -Math.cos(a) * (r - 2));
      ctx.lineTo(Math.sin(a) * (r - 2 - len), -Math.cos(a) * (r - 2 - len));
      ctx.stroke();
    }
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [['N', 0, '#f87171'], ['E', 90, '#e2e8f0'], ['S', 180, '#e2e8f0'], ['W', 270, '#e2e8f0']].forEach(([t, deg, col]) => {
      const a = (deg * Math.PI) / 180;
      ctx.fillStyle = col;
      ctx.fillText(t, Math.sin(a) * (r - 15), -Math.cos(a) * (r - 15));
    });
    ctx.restore();

    // 固定的鏡頭朝向指標
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx - 5, cy + 6);
    ctx.lineTo(cx, cy + 3);
    ctx.lineTo(cx + 5, cy + 6);
    ctx.closePath();
    ctx.fill();
  }
}
