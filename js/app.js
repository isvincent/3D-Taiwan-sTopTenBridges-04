/**
 * 臺灣十大著名橋樑 3D 互動導覽網站 — 主控制器 (App Controller)
 * 整合：Three.js 3D 引擎、GSAP 自動與手動導覽狀態機、Tone.js 空間環境音訊、
 * MapLibre 臺灣地理雷達、數位雙生遙測儀表板、人物互動對話系統、RWD 面板控制與 PWA 安裝快取。
 */

import { BRIDGES_DATA } from './bridgesData.js?v=2.0.0';
import { BridgeSceneEngine } from './sceneBuilder.js?v=2.0.0';
import { BridgeAudioEngine } from './audioEngine.js?v=2.0.0';
import { TaiwanBridgeMiniMap } from './miniMap.js?v=2.0.0';
import { BridgeTelemetryDashboard } from './dashboard.js?v=2.0.0';
import { InstrumentHUD } from './hud.js?v=2.0.0';

class TaiwanBridges3DApp {
  constructor() {
    this.currentIndex = 0;
    this.currentTab = 'geography'; // 'geography' | 'history' | 'culture' | 'awards'
    this.timeModes = ['day', 'sunset', 'night'];
    this.timeLabels = {
      day: '☀️ 晴朗白晝',
      sunset: '🌅 金色夕照',
      night: '🌙 璀璨夜色'
    };
    this.timeModeIdx = 0;

    // 自動巡航導覽狀態機
    this.isAutoTour = false;
    this.tourShotIdx = 0;
    this.tourTimer = null;
    this.tourProgressInterval = null;

    // 人物對話狀態
    this.activeNPC = null;
    this.npcLineIdx = 0;
    this.inspectHideTimer = null;

    // PWA 安裝事件暫存
    this.deferredInstallPrompt = null;

    this._buildBridgeTabs();
    this._bindUIEvents();
    this._initModules();
    this._initPWA();

    // 依螢幕寬度決定預設面板：手機全收合；中尺寸只開文史；大螢幕開文史＋儀表板；地圖預設收合避免遮擋
    const vw = window.innerWidth;
    const openStory = vw > 980;
    const openTele = vw > 1366;
    document.getElementById('story-panel')?.classList.toggle('collapsed', !openStory);
    document.getElementById('telemetry-panel')?.classList.toggle('collapsed', !openTele);
    document.getElementById('minimap-drawer')?.classList.add('hidden');
    document.getElementById('btn-toggle-story')?.classList.toggle('active', openStory);
    document.getElementById('btn-toggle-telemetry')?.classList.toggle('active', openTele);
    document.getElementById('btn-toggle-map')?.classList.remove('active');

    // 語音解說（Web Speech API）
    this.narrationOn = false;
    this._buildIntro();

    // 載入首站：01 金門大橋
    this.selectBridge(0, true);
    const loading = document.getElementById('intro-loading');
    if (loading) loading.textContent = '✓ 3D 場景已就緒，請選擇導覽方式';

    // PWA 捷徑／分享連結：?bridge=danjiang 直接開啟指定橋樑；?tour=1 直接開始自動導覽
    const params = new URLSearchParams(location.search);
    const startIdx = BRIDGES_DATA.findIndex((b) => b.id === params.get('bridge'));
    if (startIdx > 0) this.selectBridge(startIdx, true);
    if (startIdx >= 0 || params.get('tour') === '1') {
      document.getElementById('intro-splash')?.classList.add('closing');
      if (params.get('tour') === '1') this.startAutoTour();
    }
  }

  _initModules() {
    this.audio = new BridgeAudioEngine();
    this.dashboard = new BridgeTelemetryDashboard(this.audio);

    const canvasContainer = document.getElementById('canvas-container');
    this.sceneEngine = new BridgeSceneEngine(canvasContainer, {
      onSelectNPC: (npcData) => this.openNPCDialogue(npcData),
      onInspectObject: (info) => this.showInspectToast(info),
      onManualInterrupt: () => {
        if (this.isAutoTour) {
          this.stopAutoTour('已偵測到手動操控鏡頭，自動切換為自由探索模式');
        }
      },
      onPersonTalk: (u) => {
        this.audio.playChime('npc');
        if (this.narrationOn && !this.isAutoTour) this.narrate(u.detail);
      },
      onFrame: (elapsed, dt, engine) => {
        const eng = engine || this.sceneEngine;
        if (!eng) return;
        this.hud?.update(dt);
        this._syncNPCOverlayLabels();
        const basculeDeg = ((eng.basculeState?.currentAngle || 0) * 180) / Math.PI;
        this.dashboard.update(elapsed, dt, {
          specialActive: eng.specialActive,
          basculeAngleDeg: basculeDeg
        });
      }
    });

    this.hud = new InstrumentHUD(this.sceneEngine, this.dashboard);

    try {
      this.miniMap = new TaiwanBridgeMiniMap('taiwan-minimap', BRIDGES_DATA, (idx) => {
        this.audio.playChime('click');
        if (this.isAutoTour) this.stopAutoTour();
        this.selectBridge(idx);
      });
    } catch (err) {
      console.warn('小地圖初始化提示：', err);
    }
  }

  /* ==========================================================================
   * 十大橋樑切換與文史資料渲染
   * ========================================================================== */
  _buildBridgeTabs() {
    const strip = document.getElementById('bridge-selector-strip');
    if (!strip) return;
    strip.innerHTML = '';

    BRIDGES_DATA.forEach((b, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bridge-tab-btn';
      btn.dataset.index = String(idx);
      btn.innerHTML = `<span class="b-num">${b.order}</span><span>${b.name}</span>`;
      btn.addEventListener('click', () => {
        this.audio.playChime('click');
        if (this.isAutoTour) this.stopAutoTour();
        this.selectBridge(idx);
      });
      strip.appendChild(btn);
    });
  }

  selectBridge(index, instantCam = false) {
    const safeIdx = (index + BRIDGES_DATA.length) % BRIDGES_DATA.length;
    this.currentIndex = safeIdx;
    const bridge = BRIDGES_DATA[safeIdx];

    // 更新頂部按鈕高亮並自動捲動至視野內
    document.querySelectorAll('.bridge-tab-btn').forEach((btn, i) => {
      const isAct = i === safeIdx;
      btn.classList.toggle('active', isAct);
      if (isAct) {
        btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    });

    // 關閉前一站人物對話框與物件檢測卡
    this.closeNPCDialogue();
    document.getElementById('inspect-toast')?.classList.add('hidden');

    // 更新 3D 場景、音景、遙測儀表板與 MapLibre 小地圖
    this.sceneEngine?.loadBridge(bridge, instantCam);
    this.audio?.applyBridgePreset(bridge.audioPreset);
    this.dashboard?.setBridge(bridge);
    this.miniMap?.focusBridge(bridge);

    // 更新左側文史面板標題與內容
    document.getElementById('story-region-pill').textContent = `${bridge.order}｜${bridge.region}`;
    document.getElementById('story-bridge-name').textContent = bridge.name;
    document.getElementById('story-bridge-subtitle').textContent = bridge.subtitle;
    document.getElementById('story-bridge-location').textContent = `📍 ${bridge.location}｜${bridge.bridgeType}`;

    this.renderStoryTab(this.currentTab);
    this._renderNPCQuickButtons(bridge);
    this._updateSpecialActionButton(bridge, false);
    this._rebuildFloatingNPCTags(bridge);
  }

  renderStoryTab(tabName) {
    this.currentTab = tabName;
    const bridge = BRIDGES_DATA[this.currentIndex];
    const body = document.getElementById('story-body');
    if (!bridge || !body) return;

    document.querySelectorAll('.story-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    if (tabName === 'awards') {
      const items = bridge.awards
        .map(
          (a) => `
          <li class="award-item">
            <span class="award-year">🏆 ${a.year} 年</span>
            <div class="award-title">${a.title}</div>
            <div class="award-org">頒發／認證機構：${a.org}</div>
          </li>`
        )
        .join('');
      body.innerHTML = `<ul class="award-list">${items}</ul>`;
    } else {
      const paragraphs = bridge[tabName] || [];
      body.innerHTML = paragraphs.map((p) => `<p>${p}</p>`).join('');
    }
  }

  _renderNPCQuickButtons(bridge) {
    const wrap = document.getElementById('npc-quick-list');
    if (!wrap) return;
    wrap.innerHTML = '';

    (bridge.npcs || []).forEach((npc) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'npc-quick-btn';
      btn.innerHTML = `<strong>💬 ${npc.name}</strong><span>${npc.role}</span>`;
      btn.addEventListener('click', () => {
        if (this.isAutoTour) this.stopAutoTour();
        this.sceneEngine.focusOnNPC(npc.id);
        this.openNPCDialogue(npc);
      });
      wrap.appendChild(btn);
    });
  }

  _rebuildFloatingNPCTags(bridge) {
    const layer = document.getElementById('npc-overlay-layer');
    if (!layer) return;
    layer.innerHTML = '';
    this.floatingTagEls = new Map();

    (bridge.npcs || []).forEach((npc) => {
      const tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'npc-floating-tag';
      tag.innerHTML = `<span class="npc-dot"></span><span>${npc.name}（點擊互動）</span>`;
      tag.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.isAutoTour) this.stopAutoTour();
        this.sceneEngine.focusOnNPC(npc.id);
        this.openNPCDialogue(npc);
      });
      layer.appendChild(tag);
      this.floatingTagEls.set(npc.id, tag);
    });
  }

  _syncNPCOverlayLabels() {
    if (!this.floatingTagEls || this.floatingTagEls.size === 0) return;
    const coords = this.sceneEngine.getProjectedNPCLabels();
    for (const item of coords) {
      const el = this.floatingTagEls.get(item.id);
      if (!el) continue;
      if (!item.visible) {
        el.style.display = 'none';
      } else {
        el.style.display = 'inline-flex';
        el.style.left = `${item.x.toFixed(1)}px`;
        el.style.top = `${item.y.toFixed(1)}px`;
      }
    }
  }

  /* ==========================================================================
   * 人物互動對話系統 & 3D 建築／載具點擊檢測卡
   * ========================================================================== */
  openNPCDialogue(npcData) {
    this.activeNPC = npcData;
    this.npcLineIdx = 0;
    this.audio.playChime('npc');

    const modal = document.getElementById('dialogue-modal');
    document.getElementById('dlg-avatar').textContent = npcData.name.slice(0, 1);
    document.getElementById('dlg-name').textContent = npcData.name;
    document.getElementById('dlg-role').textContent = npcData.role;
    this._renderNPCLine();
    modal?.classList.remove('hidden');
  }

  _renderNPCLine() {
    if (!this.activeNPC) return;
    const allLines = [this.activeNPC.greeting, ...(this.activeNPC.dialogue || [])];
    const text = allLines[this.npcLineIdx] || allLines[0];
    document.getElementById('dlg-content').textContent = `「${text}」`;
    document.getElementById('dlg-step-indicator').textContent = `訪談段落 ${this.npcLineIdx + 1} / ${allLines.length}`;

    const nextBtn = document.getElementById('btn-dlg-next');
    if (nextBtn) {
      nextBtn.textContent = this.npcLineIdx < allLines.length - 1 ? '下一段故事 ▶' : '重頭聆聽 ↺';
    }
  }

  closeNPCDialogue() {
    this.activeNPC = null;
    document.getElementById('dialogue-modal')?.classList.add('hidden');
  }

  showInspectToast(info) {
    this.audio.playChime('click');
    const toast = document.getElementById('inspect-toast');
    if (!toast) return;

    document.getElementById('inspect-cat').textContent = `🔍 3D 實體檢測｜${info.category || '橋樑設施'}`;
    document.getElementById('inspect-title').textContent = info.title || '結構元件';
    document.getElementById('inspect-detail').textContent = info.detail || '';
    toast.classList.remove('hidden');

    if (this.inspectHideTimer) clearTimeout(this.inspectHideTimer);
    this.inspectHideTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 6500);
  }

  /* ==========================================================================
   * 自動導覽巡航狀態機（GSAP 多鏡位運鏡＋專屬機關自動展演＋跨橋連播）
   * ========================================================================== */
  toggleAutoTour() {
    if (this.isAutoTour) {
      this.stopAutoTour();
    } else {
      this.startAutoTour();
    }
  }

  startAutoTour() {
    this.isAutoTour = true;
    this.tourShotIdx = 0;
    this.closeNPCDialogue();

    const btn = document.getElementById('btn-auto-tour');
    if (btn) {
      btn.classList.add('active');
      btn.innerHTML = '⏸ 暫停導覽';
    }
    document.getElementById('tour-caption-bar')?.classList.remove('hidden');
    this._runNextTourShot();
  }

  _renderTourMeta(total) {
    const counter = document.getElementById('tour-counter');
    if (counter) counter.textContent = `橋 ${this.currentIndex + 1}/${BRIDGES_DATA.length}・鏡位 ${this.tourShotIdx + 1}/${total}`;
    const dots = document.getElementById('tour-dots');
    if (dots) {
      dots.innerHTML = BRIDGES_DATA.map((b, i) => `<i class="${i < this.currentIndex ? 'done' : i === this.currentIndex ? 'now' : ''}" title="${b.name}"></i>`).join('');
    }
  }

  /* 手動跳轉導覽鏡位（delta = ±1） */
  stepTour(delta) {
    if (!this.isAutoTour) return;
    if (this.tourTimer) clearTimeout(this.tourTimer);
    this._shotToken = (this._shotToken || 0) + 1;
    // _runNextTourShot 執行後索引已 +1，故「目前鏡位」為 tourShotIdx - 1
    let target = this.tourShotIdx - 1 + delta;
    if (target < 0) {
      this.selectBridge(this.currentIndex - 1);
      target = (BRIDGES_DATA[this.currentIndex].tourShots || []).length - 1;
    }
    this.tourShotIdx = Math.max(0, target);
    this._runNextTourShot();
  }

  /**
   * 語音朗讀：依標點切成短句排隊播放（避免 Chrome 長句朗讀到一半被截斷），
   * 全部唸完才呼叫 onEnd。回傳 true 表示已開始朗讀。
   */
  narrate(text, onEnd = null) {
    if (!this.narrationOn || !('speechSynthesis' in window) || !text) return false;
    const synth = window.speechSynthesis;
    const token = (this._speechToken = (this._speechToken || 0) + 1);
    synth.cancel();
    const parts = text.match(/[^，。！？；、,!?;]+[，。！？；、,!?;]?/g) || [text];
    // 合併過短片段，減少停頓
    const chunks = [];
    for (const p of parts) {
      if (chunks.length && (chunks[chunks.length - 1] + p).length < 28) chunks[chunks.length - 1] += p;
      else chunks.push(p);
    }
    const voice = synth.getVoices().find((v) => /zh[-_]TW/i.test(v.lang)) || synth.getVoices().find((v) => /^zh/i.test(v.lang));
    this._utterances = chunks.map((c, i) => {
      const u = new SpeechSynthesisUtterance(c);
      u.lang = 'zh-TW';
      u.rate = 1.05;
      if (voice) u.voice = voice;
      if (i === chunks.length - 1) {
        const done = () => {
          // 被 cancel() 中斷的舊朗讀也會觸發 end，用 token 排除
          if (token === this._speechToken && onEnd) onEnd();
        };
        u.onend = done;
        u.onerror = done;
      }
      synth.speak(u);
      return u; // 保留參照，避免被回收導致 onend 不觸發
    });
    return true;
  }

  /* 依字數估算閱讀／朗讀所需秒數 */
  _estimateSeconds(text, speaking) {
    const n = text.replace(/[\s【】]/g, '').length;
    return speaking ? n / 4.2 + 1.5 : n / 5 + 2;
  }

  setNarration(on) {
    this.narrationOn = on && 'speechSynthesis' in window;
    const btn = document.getElementById('btn-narration');
    btn?.classList.toggle('active', this.narrationOn);
    if (btn) btn.textContent = this.narrationOn ? '🗣️ 解說開啟' : '🗣️ 語音解說';
    if (!this.narrationOn && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  _buildIntro() {
    const route = document.getElementById('intro-route');
    if (route) route.innerHTML = BRIDGES_DATA.map((b) => `<li><b>${b.order}</b>${b.name.replace(/（.*）/, '')}</li>`).join('');
    const splash = document.getElementById('intro-splash');
    const close = () => splash?.classList.add('closing');
    const enableAudio = async () => {
      if (!this.audio.enabled) {
        const on = await this.audio.toggle();
        const btn = document.getElementById('btn-audio-toggle');
        btn?.classList.toggle('active', on);
        if (btn) btn.textContent = on ? '🔊 音景開啟' : '🔇 啟動音景';
      }
    };
    document.getElementById('btn-intro-tour')?.addEventListener('click', async () => {
      close();
      this.setNarration(true);
      await enableAudio();
      this.startAutoTour();
    });
    document.getElementById('btn-intro-free')?.addEventListener('click', () => {
      close();
      enableAudio();
    });
    splash?.addEventListener('transitionend', () => splash.remove());
  }

  takePhoto() {
    const url = this.sceneEngine.captureScreenshot();
    const a = document.createElement('a');
    const b = BRIDGES_DATA[this.currentIndex];
    a.href = url;
    a.download = `${b.order}-${b.name}-3D.png`;
    a.click();
    this.audio.playChime('click');
    this.showInspectToast({ category: '拍照', title: '已儲存 3D 畫面', detail: `${b.name} 的目前視角已存成 PNG 圖檔。` });
  }

  stopAutoTour(customMsg = null) {
    this._shotToken = (this._shotToken || 0) + 1;
    this._speechToken = (this._speechToken || 0) + 1;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.isAutoTour = false;
    if (this.tourTimer) clearTimeout(this.tourTimer);
    if (this.tourProgressInterval) clearInterval(this.tourProgressInterval);

    const btn = document.getElementById('btn-auto-tour');
    if (btn) {
      btn.classList.remove('active');
      btn.innerHTML = '▶ 自動導覽';
    }

    const captionBar = document.getElementById('tour-caption-bar');
    if (customMsg && captionBar) {
      document.getElementById('tour-caption-text').textContent = `💡 ${customMsg}`;
      document.getElementById('tour-progress-line').style.width = '0%';
      setTimeout(() => {
        if (!this.isAutoTour) captionBar.classList.add('hidden');
      }, 2400);
    } else {
      captionBar?.classList.add('hidden');
    }
  }

  _runNextTourShot() {
    if (!this.isAutoTour) return;
    const bridge = BRIDGES_DATA[this.currentIndex];
    const shots = bridge.tourShots || [];

    if (this.tourShotIdx >= shots.length) {
      // 當前橋樑三個深度鏡位巡禮完畢，自動前往下一座著名橋樑！
      const nextIdx = (this.currentIndex + 1) % BRIDGES_DATA.length;
      this.selectBridge(nextIdx);
      this.tourShotIdx = 0;
      this.tourTimer = setTimeout(() => this._runNextTourShot(), 900);
      return;
    }

    const shot = shots[this.tourShotIdx];
    const durationSec = shot.duration || 6.5;

    // 在第 2 個鏡位自動觸發該橋樑專屬動態機關（如大鵬灣 75 度開橋秀、淡江輕軌、西螺五分車）
    if (this.tourShotIdx === 1 && !this.sceneEngine.specialActive) {
      const active = this.sceneEngine.toggleSpecialAction(true);
      this._updateSpecialActionButton(bridge, active);
      this.audio.playSpecialEffect(bridge.id);
    }

    // 同步切換文史頁籤讓使用者閱讀對應重點
    const tabSequence = ['geography', 'history', 'culture'];
    this.renderStoryTab(tabSequence[this.tourShotIdx % tabSequence.length]);

    document.getElementById('tour-caption-text').textContent = `${bridge.order} ${bridge.name}｜${shot.caption}`;
    this._renderTourMeta(shots.length);
    const progEl = document.getElementById('tour-progress-line');
    if (progEl) progEl.style.width = '0%';

    this.sceneEngine.flyTo(shot.pos, shot.target, 2.6);

    // 每一段的停留時間：至少要讓字幕讀完；開啟語音時等旁白唸完再換段
    const shotToken = (this._shotToken = (this._shotToken || 0) + 1);
    const spoken = `${bridge.name}。${shot.caption.replace(/【.*?】/, '')}`;
    const minSec = Math.max(shot.duration || 6.5, this._estimateSeconds(shot.caption, false));
    const startTime = performance.now();
    let estSec = minSec;
    let speechDone = true;

    const advance = () => {
      if (!this.isAutoTour || shotToken !== this._shotToken) return;
      if (this.tourTimer) clearTimeout(this.tourTimer);
      this._runNextTourShot();
    };
    const tryAdvance = () => {
      if (!this.isAutoTour || shotToken !== this._shotToken) return;
      const elapsed = (performance.now() - startTime) / 1000;
      if (!speechDone) return;
      if (elapsed >= minSec) advance();
      else {
        if (this.tourTimer) clearTimeout(this.tourTimer);
        this.tourTimer = setTimeout(advance, (minSec - elapsed) * 1000);
      }
    };

    if (this.narrationOn) {
      speechDone = false;
      const speaking = this.narrate(spoken, () => {
        // 旁白唸完後停頓 1.2 秒再換段
        setTimeout(() => {
          speechDone = true;
          tryAdvance();
        }, 1200);
      });
      if (speaking) {
        estSec = Math.max(minSec, this._estimateSeconds(spoken, true) + 1.2);
        // 保險：瀏覽器未回報 end 事件時，依估算時間的 1.8 倍強制換段
        if (this.tourTimer) clearTimeout(this.tourTimer);
        this.tourTimer = setTimeout(() => {
          speechDone = true;
          tryAdvance();
        }, (estSec * 1.8 + 3) * 1000);
      } else {
        speechDone = true;
      }
    }
    if (speechDone) {
      if (this.tourTimer) clearTimeout(this.tourTimer);
      this.tourTimer = setTimeout(advance, minSec * 1000);
    }

    if (this.tourProgressInterval) clearInterval(this.tourProgressInterval);
    this.tourProgressInterval = setInterval(() => {
      if (!this.isAutoTour || shotToken !== this._shotToken) return;
      const t = (performance.now() - startTime) / 1000;
      const pct = speechDone && t >= minSec ? 100 : Math.min(98, (t / estSec) * 100);
      if (progEl) progEl.style.width = `${pct.toFixed(1)}%`;
    }, 100);

    this.tourShotIdx++;
  }

  /* ==========================================================================
   * UI 按鈕、鍵盤快捷鍵與 RWD 抽屜互斥控制
   * ========================================================================== */
  _updateSpecialActionButton(bridge, isActive) {
    const btn = document.getElementById('btn-special-action');
    if (!btn || !bridge) return;
    btn.classList.toggle('active', isActive);
    btn.innerHTML = `⚡ ${isActive ? bridge.specialAction.activeLabel : bridge.specialAction.label}`;
    btn.title = bridge.specialAction.description;
  }

  _togglePanelOnMobileExclusive(targetId, btnId) {
    const panel = document.getElementById(targetId);
    const btn = document.getElementById(btnId);
    if (!panel) return;

    const isHiddenClass = targetId === 'minimap-drawer' ? 'hidden' : 'collapsed';
    const willOpen = panel.classList.contains(isHiddenClass);

    // 在手機螢幕上展開任一抽屜時，自動收起另外兩個抽屜避免重疊
    if (window.innerWidth <= 980 && willOpen) {
      if (targetId !== 'story-panel') {
        document.getElementById('story-panel')?.classList.add('collapsed');
        document.getElementById('btn-toggle-story')?.classList.remove('active');
      }
      if (targetId !== 'telemetry-panel') {
        document.getElementById('telemetry-panel')?.classList.add('collapsed');
        document.getElementById('btn-toggle-telemetry')?.classList.remove('active');
      }
      if (targetId !== 'minimap-drawer') {
        document.getElementById('minimap-drawer')?.classList.add('hidden');
        document.getElementById('btn-toggle-map')?.classList.remove('active');
      }
    }

    // 桌面右側欄：儀表板與地圖共用空間，螢幕高度不足時互斥展開
    if (window.innerWidth > 980 && willOpen && window.innerHeight < 1050) {
      if (targetId === 'minimap-drawer') {
        document.getElementById('telemetry-panel')?.classList.add('collapsed');
        document.getElementById('btn-toggle-telemetry')?.classList.remove('active');
      } else if (targetId === 'telemetry-panel') {
        document.getElementById('minimap-drawer')?.classList.add('hidden');
        document.getElementById('btn-toggle-map')?.classList.remove('active');
      }
    }

    panel.classList.toggle(isHiddenClass, !willOpen);
    btn?.classList.toggle('active', willOpen);
    if (targetId === 'telemetry-panel' && willOpen) setTimeout(() => this.hud?.refreshLayout(), 320);

    if (targetId === 'minimap-drawer' && willOpen) {
      setTimeout(() => this.miniMap.resize(), 120);
    }
  }

  _bindUIEvents() {
    // 文史四大頁籤切換
    document.querySelectorAll('.story-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playChime('click');
        this.renderStoryTab(btn.dataset.tab);
      });
    });

    // 頂部面板顯示開關（支援 RWD 抽屜）
    document.getElementById('btn-toggle-story')?.addEventListener('click', () => {
      this._togglePanelOnMobileExclusive('story-panel', 'btn-toggle-story');
    });
    document.getElementById('btn-close-story')?.addEventListener('click', () => {
      document.getElementById('story-panel')?.classList.add('collapsed');
      document.getElementById('btn-toggle-story')?.classList.remove('active');
    });

    document.getElementById('btn-toggle-telemetry')?.addEventListener('click', () => {
      this._togglePanelOnMobileExclusive('telemetry-panel', 'btn-toggle-telemetry');
    });
    document.getElementById('btn-close-telemetry')?.addEventListener('click', () => {
      document.getElementById('telemetry-panel')?.classList.add('collapsed');
      document.getElementById('btn-toggle-telemetry')?.classList.remove('active');
    });

    document.getElementById('btn-toggle-map')?.addEventListener('click', () => {
      this._togglePanelOnMobileExclusive('minimap-drawer', 'btn-toggle-map');
    });
    document.getElementById('btn-map-all')?.addEventListener('click', () => {
      this.miniMap.showAllTaiwan();
    });
    document.getElementById('btn-map-close')?.addEventListener('click', () => {
      document.getElementById('minimap-drawer')?.classList.add('hidden');
      document.getElementById('btn-toggle-map')?.classList.remove('active');
    });

    // 底部中央操控台按鈕
    document.getElementById('btn-prev-bridge')?.addEventListener('click', () => {
      this.audio.playChime('click');
      if (this.isAutoTour) this.stopAutoTour();
      this.selectBridge(this.currentIndex - 1);
    });

    document.getElementById('btn-next-bridge')?.addEventListener('click', () => {
      this.audio.playChime('click');
      if (this.isAutoTour) this.stopAutoTour();
      this.selectBridge(this.currentIndex + 1);
    });

    document.getElementById('btn-auto-tour')?.addEventListener('click', () => {
      this.audio.playChime('click');
      this.toggleAutoTour();
    });

    document.getElementById('btn-reset-panorama')?.addEventListener('click', () => {
      this.audio.playChime('click');
      if (this.isAutoTour) this.stopAutoTour();
      this.closeNPCDialogue();
      this.sceneEngine.resetToPanorama();
    });

    document.getElementById('btn-special-action')?.addEventListener('click', () => {
      const bridge = BRIDGES_DATA[this.currentIndex];
      const active = this.sceneEngine.toggleSpecialAction();
      this._updateSpecialActionButton(bridge, active);
      if (active) {
        this.audio.playSpecialEffect(bridge.id);
        this.showInspectToast({
          category: '專屬動態機關展演',
          title: bridge.specialAction.activeLabel,
          detail: bridge.specialAction.description
        });
      }
    });

    document.getElementById('btn-time-cycle')?.addEventListener('click', (e) => {
      this.audio.playChime('click');
      this.timeModeIdx = (this.timeModeIdx + 1) % this.timeModes.length;
      const mode = this.timeModes[this.timeModeIdx];
      this.sceneEngine.setTimeOfDay(mode);
      e.currentTarget.textContent = this.timeLabels[mode];
    });

    document.getElementById('btn-audio-toggle')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const on = await this.audio.toggle();
      btn.classList.toggle('active', on);
      btn.textContent = on ? '🔊 音景開啟' : '🔇 啟動音景';
    });

    document.getElementById('btn-photo')?.addEventListener('click', () => this.takePhoto());
    document.getElementById('btn-narration')?.addEventListener('click', () => {
      this.audio.playChime('click');
      this.setNarration(!this.narrationOn);
    });
    document.getElementById('btn-tour-prev')?.addEventListener('click', () => this.stepTour(-1));
    document.getElementById('btn-tour-next')?.addEventListener('click', () => this.stepTour(1));
    const help = document.getElementById('help-modal');
    document.getElementById('btn-help')?.addEventListener('click', () => help?.classList.toggle('hidden'));
    document.getElementById('btn-help-close')?.addEventListener('click', () => help?.classList.add('hidden'));

    // 人物對話視窗控制
    document.getElementById('btn-dlg-next')?.addEventListener('click', () => {
      if (!this.activeNPC) return;
      this.audio.playChime('npc');
      const total = 1 + (this.activeNPC.dialogue?.length || 0);
      this.npcLineIdx = (this.npcLineIdx + 1) % total;
      this._renderNPCLine();
    });
    document.getElementById('btn-dlg-close')?.addEventListener('click', () => {
      this.closeNPCDialogue();
      this.sceneEngine.resetToPanorama(1.1);
    });

    // 鍵盤導覽快捷鍵
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (document.getElementById('intro-splash') && !document.getElementById('intro-splash').classList.contains('closing')) return;
      if (e.key === 't' || e.key === 'T') {
        document.getElementById('btn-time-cycle')?.click();
        return;
      }
      if (e.key === 'p' || e.key === 'P') {
        this.takePhoto();
        return;
      }
      if (e.key === 'Escape') {
        document.getElementById('help-modal')?.classList.add('hidden');
        this.closeNPCDialogue();
        return;
      }
      if (e.key === 'ArrowRight') {
        if (this.isAutoTour) this.stopAutoTour();
        this.selectBridge(this.currentIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        if (this.isAutoTour) this.stopAutoTour();
        this.selectBridge(this.currentIndex - 1);
      } else if (e.key === 'r' || e.key === 'R') {
        if (this.isAutoTour) this.stopAutoTour();
        this.sceneEngine.resetToPanorama();
      } else if (e.key === ' ') {
        e.preventDefault();
        this.toggleAutoTour();
      }
    });
  }

  /* ==========================================================================
   * PWA Service Worker 註冊與安裝至主畫面提示
   * ========================================================================== */
  _initPWA() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Service Worker 註冊提示：', err);
        });
      });
    }

    const installBtn = document.getElementById('btn-pwa-install');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      if (installBtn) installBtn.hidden = false;
    });

    installBtn?.addEventListener('click', async () => {
      if (!this.deferredInstallPrompt) return;
      this.deferredInstallPrompt.prompt();
      await this.deferredInstallPrompt.userChoice;
      this.deferredInstallPrompt = null;
      installBtn.hidden = true;
    });
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => {
    window.taiwanBridgesApp = new TaiwanBridges3DApp();
  });
} else {
  window.taiwanBridgesApp = new TaiwanBridges3DApp();
}
