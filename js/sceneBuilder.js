/**
 * 臺灣十大著名橋樑 Three.js 核心 3D 場景引擎
 * 負責：WebGL 渲染、跨裝置觸控與滑鼠鏡頭控制、GSAP 運鏡、日／夕照／夜景光源切換、
 * 動態波浪水面、Raycaster 人物與建築互動拾取，以及十座橋樑高細節幾何結構與專屬動態機關。
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  getProceduralTexture,
  createInteractiveNPC,
  createRoadVehicle,
  createLightRailTrain,
  createSugarTrain,
  createRailBikeCart,
  createVessel,
  createWindTurbine,
  createMinnanHouse,
  createTempleGate
} from './worldAssets.js?v=2.0.0';
import { AtmosphereSystem } from './atmosphere.js?v=2.0.0';
import { AmbientLifeSystem } from './ambientLife.js?v=2.0.0';

export class BridgeSceneEngine {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks; // { onSelectNPC, onInspectObject, onManualInterrupt }

    this.currentBridge = null;
    this.timeOfDay = 'day'; // 'day' | 'sunset' | 'night'
    this.specialActive = false;

    // 動態更新集合
    this.bridgeRoot = new THREE.Group();
    this.vehicles = [];
    this.vessels = [];
    this.turbines = [];
    this.npcs = [];
    this.nightLights = [];
    this.emissiveMaterials = [];
    this.customUpdaters = [];

    // 大鵬灣開橋狀態機
    this.basculeState = {
      targetAngle: 0,
      currentAngle: 0,
      gateAngle: 0
    };

    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = { x: 0, y: 0 };

    this._initEngine();
    this._initEnvironment();
    // v2.0：擬真大氣（物理天空／環境反射／雲層／鳥群）與橋上生活人群
    this.atmosphere = new AtmosphereSystem(this);
    this.ambient = new AmbientLifeSystem(this, { onTalk: (u) => this.callbacks.onPersonTalk?.(u) });
    this.isPaused = false;
    document.addEventListener('visibilitychange', () => {
      this.isPaused = document.hidden;
      if (!this.isPaused) this.clock.getDelta();
    });
    this._bindEvents();
    requestAnimationFrame(() => this._animate());
  }

  /* ==========================================================================
   * 初始化渲染器、鏡頭與跨裝置 OrbitControls
   * ========================================================================== */
  _initEngine() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xcfe8ff, 0.0026);
    this.scene.background = new THREE.Color(0x93c5fd);

    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.5, 1800);
    this.camera.position.set(0, 38, 118);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(w, h);
    this.isMobile = window.matchMedia('(pointer: coarse)').matches || Math.min(w, h) < 640;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isMobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.rotateSpeed = 0.78;
    this.controls.zoomSpeed = 0.95;
    this.controls.panSpeed = 0.75;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 250;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN
    };

    // 使用者手動介入鏡頭時通知外部暫停自動巡航
    this.controls.addEventListener('start', () => {
      if (this._gsapTween) {
        this._gsapTween.kill();
        this._gsapTween = null;
      }
      if (this.callbacks.onManualInterrupt) {
        this.callbacks.onManualInterrupt();
      }
    });

    this.scene.add(this.bridgeRoot);
  }

  /* ==========================================================================
   * 全域環境（天空球、太陽／明月、繁星、光源、動態波浪水面）
   * ========================================================================== */
  _initEnvironment() {
    // 天光與環境光
    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 0.95);
    this.scene.add(this.hemiLight);

    // 主太陽／月光平行光源（帶柔和陰影）
    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.sunLight.position.set(85, 110, 65);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.isMobile ? 1024 : 2048, this.isMobile ? 1024 : 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 340;
    const d = 120;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    // 太陽／落日發光球體
    this.sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(11, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    this.sunOrb.position.set(-140, 95, -220);
    this.scene.add(this.sunOrb);

    // 夜間繁星粒子系統
    const starCount = 700;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 360 + Math.random() * 60;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) + 25;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xf8fafc, size: 1.6, transparent: true, opacity: 0 })
    );
    this.scene.add(this.starField);

    // 高解析動態波浪水面
    this.waterGeo = new THREE.PlaneGeometry(520, 420, 88, 68);
    this.waterGeo.rotateX(-Math.PI / 2);
    const posAttr = this.waterGeo.attributes.position;
    this.waterBaseXZ = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      this.waterBaseXZ[i * 2] = posAttr.getX(i);
      this.waterBaseXZ[i * 2 + 1] = posAttr.getZ(i);
    }
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0369a1,
      roughness: 0.22,
      metalness: 0.55,
      flatShading: false
    });
    this.waterMesh = new THREE.Mesh(this.waterGeo, this.waterMat);
    this.waterMesh.receiveShadow = true;
    this.waterAmplitude = 0.42;
    this.scene.add(this.waterMesh);
  }

  /* ==========================================================================
   * 切換白晝／夕照／夜景光源與橋體光雕
   * ========================================================================== */
  setTimeOfDay(mode) {
    this.timeOfDay = mode;
    const presets = {
      day: {
        bg: new THREE.Color(0x8ec5fc),
        fog: new THREE.Color(0xcfe8ff),
        sunColor: new THREE.Color(0xfffbeb),
        sunInt: 1.85,
        hemiInt: 0.95,
        sunPos: { x: 85, y: 115, z: 65 },
        orbPos: { x: -120, y: 115, z: -230 },
        orbColor: new THREE.Color(0xfef9c3),
        stars: 0,
        nightGlow: 0
      },
      sunset: {
        bg: new THREE.Color(0xe07a5f),
        fog: new THREE.Color(0xf2a679),
        sunColor: new THREE.Color(0xf97316),
        sunInt: 1.55,
        hemiInt: 0.65,
        sunPos: { x: -130, y: 26, z: -90 },
        orbPos: { x: -135, y: 24, z: -210 },
        orbColor: new THREE.Color(0xfb923c),
        stars: 0.22,
        nightGlow: 0.45
      },
      night: {
        bg: new THREE.Color(0x06101f),
        fog: new THREE.Color(0x09182e),
        sunColor: new THREE.Color(0x60a5fa),
        sunInt: 0.35,
        hemiInt: 0.28,
        sunPos: { x: -60, y: 95, z: -80 },
        orbPos: { x: 110, y: 115, z: -230 },
        orbColor: new THREE.Color(0xe2e8f0),
        stars: 0.92,
        nightGlow: 1.0
      }
    };

    const p = presets[mode] || presets.day;
    const gsapRef = window.gsap;

    if (gsapRef) {
      gsapRef.to(this.scene.background, { r: p.bg.r, g: p.bg.g, b: p.bg.b, duration: 1.2 });
      gsapRef.to(this.scene.fog.color, { r: p.fog.r, g: p.fog.g, b: p.fog.b, duration: 1.2 });
      gsapRef.to(this.sunLight.color, { r: p.sunColor.r, g: p.sunColor.g, b: p.sunColor.b, duration: 1.2 });
      gsapRef.to(this.sunLight, { intensity: p.sunInt, duration: 1.2 });
      gsapRef.to(this.hemiLight, { intensity: p.hemiInt, duration: 1.2 });
      if (!this.atmosphere) gsapRef.to(this.sunLight.position, { ...p.sunPos, duration: 1.4 });
      gsapRef.to(this.sunOrb.position, { ...p.orbPos, duration: 1.4 });
      gsapRef.to(this.starField.material, { opacity: p.stars, duration: 1.2 });
    } else {
      this.scene.background.copy(p.bg);
      this.scene.fog.color.copy(p.fog);
      this.sunLight.color.copy(p.sunColor);
      this.sunLight.intensity = p.sunInt;
      this.hemiLight.intensity = p.hemiInt;
      this.sunLight.position.set(p.sunPos.x, p.sunPos.y, p.sunPos.z);
      this.sunOrb.position.set(p.orbPos.x, p.orbPos.y, p.orbPos.z);
      this.starField.material.opacity = p.stars;
    }

    this.sunOrb.material.color.copy(p.orbColor);
    if (mode === 'night') this.sunLight.position.set(p.sunPos.x, p.sunPos.y, p.sunPos.z);
    this.atmosphere?.setTime(mode);
    this._applyNightIlluminations(p.nightGlow);
  }

  _applyNightIlluminations(factor) {
    const activeGlow = this.specialActive ? Math.max(factor, 0.85) : factor;
    for (const light of this.nightLights) {
      light.intensity = (light.userData.maxIntensity || 18) * activeGlow;
    }
    for (const mat of this.emissiveMaterials) {
      mat.emissiveIntensity = (mat.userData.baseEmissive || 0.9) * Math.max(0.12, activeGlow);
    }
  }

  /* ==========================================================================
   * 幾何輔助函式：立體鋼索、拋物線主懸索、夜景路燈與岸際陸地
   * ========================================================================== */
  _addCable(parent, p1, p2, radius = 0.09, material = null) {
    const v1 = new THREE.Vector3(...p1);
    const v2 = new THREE.Vector3(...p2);
    const diff = new THREE.Vector3().subVectors(v2, v1);
    const dist = diff.length();
    if (dist < 0.001) return null;
    const mat =
      material ||
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.65 });
    const geo = new THREE.CylinderGeometry(radius, radius, dist, 8);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(v1).addScaledVector(diff, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
    parent.add(mesh);
    return mesh;
  }

  _addSuspensionCable(parent, startPt, endPt, sag, segments = 24, radius = 0.14, mat = null, addHangersToY = null) {
    const vStart = new THREE.Vector3(...startPt);
    const vEnd = new THREE.Vector3(...endPt);
    const cableMat =
      mat || new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.3, metalness: 0.7 });
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = new THREE.Vector3().lerpVectors(vStart, vEnd, t);
      p.y -= 4 * sag * t * (1 - t);
      pts.push(p);
      if (addHangersToY !== null && i > 0 && i < segments && i % 2 === 0) {
        if (p.y > addHangersToY + 0.3) {
          this._addCable(parent, [p.x, p.y, p.z], [p.x, addHangersToY, p.z], radius * 0.45, cableMat);
        }
      }
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, segments * 2, radius, 8, false), cableMat);
    parent.add(tube);
    return tube;
  }

  _addNightLamp(parent, pos, color = 0xfef08a, maxIntensity = 22, addPointLight = false) {
    const bulbMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.2
    });
    bulbMat.userData = { baseEmissive: 1.35 };
    this.emissiveMaterials.push(bulbMat);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), bulbMat);
    bulb.position.set(...pos);
    parent.add(bulb);

    if (addPointLight) {
      const pl = new THREE.PointLight(color, 0, 38, 1.4);
      pl.position.set(...pos);
      pl.userData = { maxIntensity };
      parent.add(pl);
      this.nightLights.push(pl);
    }
  }

  _addLandMass(x, z, w, h, d, color = 0x3f6212) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.88 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, h / 2 - 1.5, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.bridgeRoot.add(mesh);
    return mesh;
  }

  _spawnStandardTraffic(deckY, minX = -95, maxX = 95, laneZ = 2.1, countPerDir = 4, kinds = ['car', 'bus']) {
    const palette = [0x38bdf8, 0xf8fafc, 0xf59e0b, 0xef4444, 0x10b981, 0xa855f7];
    for (const dir of [1, -1]) {
      for (let i = 0; i < countPerDir; i++) {
        const kind = kinds[(i + (dir > 0 ? 0 : 1)) % kinds.length];
        const col = palette[(i * 2 + (dir > 0 ? 0 : 1)) % palette.length];
        const v = createRoadVehicle(kind, col);
        const span = maxX - minX;
        v.position.set(minX + ((i + 0.5) / countPerDir) * span, deckY, dir > 0 ? laneZ : -laneZ);
        if (dir < 0) v.rotation.y = Math.PI;
        v.userData = {
          interactType: 'inspect',
          title: kind === 'bus' ? '城際客運巴士' : kind === 'scooter' ? '離島環島機車' : '通行自小客車',
          category: '即時橋面交通車流',
          detail: '依據橋樑雙向車道速限穩定行駛，夜間自動點亮車頭大燈與車尾警示紅燈。',
          dir,
          speed: (kind === 'scooter' ? 11 : 15) + (i % 3) * 2.2,
          minX,
          maxX,
          baseY: deckY
        };
        this.bridgeRoot.add(v);
        this.vehicles.push(v);
      }
    }
  }

  /* ==========================================================================
   * 載入指定橋樑 3D 場景
   * ========================================================================== */
  loadBridge(bridgeData, instantCam = false) {
    this.currentBridge = bridgeData;
    this.specialActive = false;
    this.basculeState = { targetAngle: 0, currentAngle: 0, gateAngle: 0 };

    // 清理前一場景物件與記憶體
    while (this.bridgeRoot.children.length > 0) {
      const child = this.bridgeRoot.children[0];
      this.bridgeRoot.remove(child);
      child.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
    }
    this.vehicles = [];
    this.vessels = [];
    this.turbines = [];
    this.npcs = [];
    this.nightLights = [];
    this.emissiveMaterials = [];
    this.customUpdaters = [];

    // 依橋樑 ID 建立專屬高精度 3D 幾何模型
    this.waterMesh.visible = true;
    this.waterMesh.position.y = 0;

    switch (bridgeData.id) {
      case 'kinmen':
        this._buildKinmen();
        break;
      case 'danjiang':
        this._buildDanjiang();
        break;
      case 'xiluo':
        this._buildXiluo();
        break;
      case 'gaoping':
        this._buildGaoping();
        break;
      case 'penghu':
        this._buildPenghu();
        break;
      case 'nanfangao':
        this._buildNanfangao();
        break;
      case 'daxi':
        this._buildDaxi();
        break;
      case 'longteng':
        this._buildLongteng();
        break;
      case 'shanyue':
        this._buildShanyue();
        break;
      case 'dapeng':
        this._buildDapeng();
        break;
      default:
        this._buildKinmen();
    }

    // 放置該橋樑專屬的可互動 3D 人物（NPC）
    for (const npcInfo of bridgeData.npcs || []) {
      const npcMesh = createInteractiveNPC(npcInfo);
      this.bridgeRoot.add(npcMesh);
      this.npcs.push(npcMesh);
    }

    // v2.0：在地鳥群與橋上行人／單車
    this.atmosphere?.setBridge(bridgeData, this.waterMesh.position.y);
    this.ambient?.setBridge(bridgeData);

    // 套用目前時段光照與夜景光雕強度
    this.setTimeOfDay(this.timeOfDay);

    // 移動鏡頭至該橋全景預設視角
    const { pos, target } = bridgeData.panoramaCam;
    if (instantCam) {
      this.camera.position.set(...pos);
      this.controls.target.set(...target);
      this.controls.update();
    } else {
      this.flyTo(pos, target, 1.5);
    }
  }

  /* ==========================================================================
   * 專屬動態機關切換（十座橋樑各自獨立互動展演）
   * ========================================================================== */
  toggleSpecialAction(forceState = null) {
    this.specialActive = forceState !== null ? forceState : !this.specialActive;
    if (!this.currentBridge) return this.specialActive;

    const id = this.currentBridge.id;
    if (id === 'dapeng') {
      // 大鵬灣 75 度開橋角度切換
      this.basculeState.targetAngle = this.specialActive ? THREE.MathUtils.degToRad(75) : 0;
    } else if (id === 'danjiang' && this.specialActive && this.timeOfDay === 'day') {
      // 淡江大橋專屬機關自動對位金色淡水夕照
      this.setTimeOfDay('sunset');
    } else if ((id === 'kinmen' || id === 'daxi') && this.specialActive && this.timeOfDay === 'day') {
      // 光雕展演在夜景／夕照更醒目，同步點亮燈組
      this._applyNightIlluminations(1.0);
    } else {
      this._applyNightIlluminations(this.timeOfDay === 'night' ? 1.0 : this.timeOfDay === 'sunset' ? 0.45 : 0);
    }

    return this.specialActive;
  }

  /* ==========================================================================
   * 第 01 站：金門大橋（五座高粱穗心脊背橋塔＋閩南古厝＋風獅爺＋金烈水道船隊）
   * ========================================================================== */
  _buildKinmen() {
    this.waterMat.color.setHex(0x075985);
    this.waterAmplitude = 0.52;

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });
    const pierMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.5 });
    const roadMat = new THREE.MeshStandardMaterial({ map: getProceduralTexture('road'), roughness: 0.8 });

    const deckY = 9.0;
    // 連續變斷面跨海箱型主樑與柏油橋面
    const girder = new THREE.Mesh(new THREE.BoxGeometry(204, 1.5, 11.4), concreteMat);
    girder.position.y = deckY - 0.78;
    girder.castShadow = true;
    girder.receiveShadow = true;
    const road = new THREE.Mesh(new THREE.BoxGeometry(204, 0.14, 9.6), roadMat);
    road.position.y = deckY + 0.02;
    road.receiveShadow = true;
    this.bridgeRoot.add(girder, road);

    // 兩側跨海防風護欄與漸變街燈
    for (const sz of [-5.5, 5.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(204, 0.75, 0.28), concreteMat);
      rail.position.set(0, deckY + 0.4, sz);
      this.bridgeRoot.add(rail);
    }
    for (let lx = -84; lx <= 84; lx += 14) {
      this._addNightLamp(this.bridgeRoot, [lx, deckY + 3.2, -5.3], 0xfef08a, 14, false);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.2, 6), pierMat);
      pole.position.set(lx, deckY + 1.6, -5.3);
      this.bridgeRoot.add(pole);
    }

    // 五座「高粱穗心」造型主塔與扇形外露預力鋼索
    const towerXs = [-64, -32, 0, 32, 64];
    const glowColors = [0xf59e0b, 0x38bdf8, 0xf43f5e, 0xa855f7, 0x10b981];

    towerXs.forEach((tx, idx) => {
      const towerGroup = new THREE.Group();
      towerGroup.position.x = tx;

      // 海床多樁防撞承台與深槽基樁
      const pileCap = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 2.6, 16), pierMat);
      pileCap.position.y = 1.1;
      const lowerPier = new THREE.Mesh(new THREE.BoxGeometry(2.6, deckY - 1.5, 4.4), pierMat);
      lowerPier.position.y = (deckY + 1.0) / 2;
      towerGroup.add(pileCap, lowerPier);

      // 高粱穗心塔柱：由橋面中央單柱向上優雅分叉如飽滿高粱穗瓣
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 9.5, 12), concreteMat);
      stem.position.y = deckY + 4.6;
      stem.castShadow = true;
      towerGroup.add(stem);

      // 穗心雙叉弧形瓣與中央主穗尖
      for (const side of [-1, 1]) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.75, 11.5, 10), concreteMat);
        frond.position.set(side * 1.15, deckY + 13.8, 0);
        frond.rotation.z = -side * 0.16;
        towerGroup.add(frond);
      }
      const centerEar = new THREE.Mesh(new THREE.ConeGeometry(0.82, 13.2, 12), concreteMat);
      centerEar.position.set(0, deckY + 14.8, 0);
      towerGroup.add(centerEar);

      // 高粱穗粒金色光雕燈點與夜間投射燈
      this._addNightLamp(towerGroup, [0, deckY + 17.5, 0], glowColors[idx], 36, true);

      // 脊背橋扇形雙側斜拉鋼索（矮塔大跨距力學特徵）
      for (let c = 1; c <= 5; c++) {
        const anchorY = deckY + 11.2 + c * 1.35;
        const spanDist = 3.5 + c * 2.55;
        this._addCable(this.bridgeRoot, [tx, anchorY, 0], [tx - spanDist, deckY + 0.3, 0], 0.08, cableMat);
        this._addCable(this.bridgeRoot, [tx, anchorY, 0], [tx + spanDist, deckY + 0.3, 0], 0.08, cableMat);
      }

      towerGroup.userData = {
        interactType: 'inspect',
        title: `金門大橋第 ${idx + 1} 號「高粱穗心」主塔`,
        category: '脊背橋核心結構與海事深樁',
        detail: '由金門鄉親票選之高粱穗心造型塔，下方承台打入堅硬海底花崗岩盤深槽基樁，可抗十級強風與六公尺大潮差。'
      };
      this.bridgeRoot.add(towerGroup);
    });

    // 兩端金門島嶼陸地、閩南紅磚燕尾古厝群與烈嶼風獅爺石雕
    this._addLandMass(-118, 0, 44, 10.4, 95, 0x4d7c0f);
    this._addLandMass(118, 0, 44, 10.4, 95, 0x3f6212);

    const house1 = createMinnanHouse();
    house1.position.set(-108, 8.9, -16);
    house1.rotation.y = 0.35;
    const house2 = createMinnanHouse();
    house2.position.set(-114, 8.9, 18);
    house2.rotation.y = -0.25;
    this.bridgeRoot.add(house1, house2);

    // 烈嶼（小金門）鎮風風獅爺石雕像
    const lionGroup = new THREE.Group();
    lionGroup.position.set(103, 8.9, 12);
    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.4, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8 })
    );
    pedestal.position.y = 0.7;
    const lionBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.95, 2.6, 10),
      new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.8 })
    );
    lionBody.position.y = 2.6;
    const lionHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xd6d3d1 })
    );
    lionHead.position.set(0, 4.1, 0);
    const redCape = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 1.8, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626 })
    );
    redCape.position.set(-0.2, 2.8, 0);
    lionGroup.add(pedestal, lionBody, lionHead, redCape);
    lionGroup.userData = {
      interactType: 'inspect',
      title: '烈嶼鎮風避邪「風獅爺」',
      category: '金門戰地與民俗信仰守護神',
      detail: '披著紅披風佇立於小金門橋頭岸際，數百年來守護離島聚落抵禦強勁東北季風。'
    };
    this.bridgeRoot.add(lionGroup);

    // 岸際風力發電機
    const wt = createWindTurbine(0.85);
    wt.position.set(-116, 8.9, -34);
    this.bridgeRoot.add(wt);
    this.turbines.push(wt);

    // 橋面車流＋離島醫療救護專車（啟動專屬機關時高速鳴笛閃燈通行）
    this._spawnStandardTraffic(deckY + 0.1, -96, 96, 2.2, 4, ['car', 'bus']);
    const ambulance = createRoadVehicle('ambulance');
    ambulance.position.set(-80, deckY + 0.1, 2.2);
    ambulance.userData = {
      interactType: 'inspect',
      title: '烈嶼—金門醫院跨海急診救護專車',
      category: '離島全天候醫療生命線',
      detail: '大橋通車後徹底擺脫夜間與濃霧渡輪停航限制，5 分鐘即可由小金門跨越金烈水道直達本島醫院。',
      dir: 1,
      speed: 22,
      minX: -96,
      maxX: 96,
      baseY: deckY + 0.1,
      isAmbulance: true
    };
    this.bridgeRoot.add(ambulance);
    this.vehicles.push(ambulance);

    // 金烈水道渡輪與廈門灣遠景貨櫃船
    const ferry = createVessel('fishing', 0x0284c7);
    ferry.position.set(-16, 0, -45);
    ferry.rotation.y = -Math.PI / 2;
    ferry.userData.vz = 6.5;
    ferry.userData.minZ = -110;
    ferry.userData.maxZ = 110;
    const cargo = createVessel('cargo', 0x1e293b);
    cargo.position.set(16, 0, 60);
    cargo.rotation.y = Math.PI / 2;
    cargo.userData.vz = -4.2;
    cargo.userData.minZ = -130;
    cargo.userData.maxZ = 130;
    this.bridgeRoot.add(ferry, cargo);
    this.vessels.push(ferry, cargo);

    // 高粱七彩光雕呼吸循環動畫
    this.customUpdaters.push((elapsed) => {
      if (this.specialActive) {
        this.nightLights.forEach((pl, i) => {
          const hue = (elapsed * 0.18 + i * 0.2) % 1;
          pl.color.setHSL(hue, 0.9, 0.58);
          pl.intensity = 46;
        });
      }
      const siren = ambulance.getObjectByName('sirenBar');
      if (siren) {
        const flash = Math.sin(elapsed * (this.specialActive ? 22 : 10)) > 0;
        siren.material.color.setHex(flash ? 0xef4444 : 0x3b82f6);
      }
    });
  }

  /* ==========================================================================
   * 第 02 站：淡江大橋（札哈・哈蒂 200m 流線單主塔＋淡海輕軌＋情人塔＋台北港起重機）
   * ========================================================================== */
  _buildDanjiang() {
    this.waterMat.color.setHex(0x0e7490);
    this.waterAmplitude = 0.38;

    const towerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.12 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.25 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.7 });
    const roadMat = new THREE.MeshStandardMaterial({ map: getProceduralTexture('road'), roughness: 0.78 });

    const deckY = 10.0;
    // 流線六角抗風鋼箱主樑
    const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(196, 1.35, 13.6), deckMat);
    mainDeck.position.y = deckY - 0.68;
    mainDeck.castShadow = true;
    const roadLeft = new THREE.Mesh(new THREE.BoxGeometry(196, 0.12, 4.2), roadMat);
    roadLeft.position.set(0, deckY + 0.02, 3.6);
    const roadRight = roadLeft.clone();
    roadRight.position.z = -3.6;
    // 中央淡海輕軌綠化植草軌道廊道
    const lrtBed = new THREE.Mesh(
      new THREE.BoxGeometry(196, 0.16, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
    );
    lrtBed.position.set(0, deckY + 0.04, 0);
    this.bridgeRoot.add(mainDeck, roadLeft, roadRight, lrtBed);

    // 札哈・哈蒂遺作：200m 比例流線 3D 曲面「雙手合十」單主塔（位於偏八里側 x = -22）
    const tx = -22;
    const towerGroup = new THREE.Group();
    towerGroup.position.x = tx;

    const caisson = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.6, 3.2, 24),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1 })
    );
    caisson.position.y = 1.2;
    towerGroup.add(caisson);

    // 使用雙條平滑 3D 曲線 TubeGeometry 雕塑由下而上收束、中段留出梭形鑽石開孔、頂部雙手合十交會的柔美主塔
    for (const sz of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 2.0, sz * 4.6),
        new THREE.Vector3(0, deckY + 2.0, sz * 5.8),
        new THREE.Vector3(0, deckY + 14.0, sz * 2.1),
        new THREE.Vector3(0, deckY + 26.0, sz * 1.65),
        new THREE.Vector3(0, deckY + 38.0, sz * 0.55),
        new THREE.Vector3(0, deckY + 52.0, 0)
      ]);
      const legTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 1.35, 14, false), towerMat);
      legTube.castShadow = true;
      towerGroup.add(legTube);
    }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.15, 8.5, 16), towerMat);
    spire.position.set(0, deckY + 55.5, 0);
    towerGroup.add(spire);

    this._addNightLamp(towerGroup, [0, deckY + 42, 0], 0xfb7185, 42, true);
    this._addNightLamp(towerGroup, [0, deckY + 22, 0], 0x38bdf8, 32, true);

    towerGroup.userData = {
      interactType: 'inspect',
      title: '札哈・哈蒂設計 200 公尺 3D 曲面單主塔',
      category: '世界最大跨距單塔不對稱斜張橋',
      detail: '靈感源自雲門舞集舞者躍起雙手合十祈福姿態，單塔不對稱配置讓 450 公尺主跨完全不落墩，守護淡水夕照天際線。'
    };
    this.bridgeRoot.add(towerGroup);

    // 不對稱巨型扇形斜張鋼索（右側淡水主跨長達 +86，左側八里側跨至 -72）
    for (let i = 1; i <= 11; i++) {
      const anchorY = deckY + 17 + i * 3.1;
      const rightX = tx + 8 + i * 7.2;
      const leftX = tx - 6 - i * 4.5;
      this._addCable(this.bridgeRoot, [tx, anchorY, 0], [rightX, deckY + 0.2, 0], 0.085, cableMat);
      if (leftX >= -94) {
        this._addCable(this.bridgeRoot, [tx, anchorY, 0], [leftX, deckY + 0.2, 0], 0.085, cableMat);
      }
    }

    // 側跨八里端輔助支承橋墩
    for (const px of [-58, -82]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, deckY - 1, 12), towerMat);
      p.position.set(px, (deckY - 1) / 2, 0);
      this.bridgeRoot.add(p);
    }

    // 隨斜索角度漸變傾斜的「琴弦景觀燈柱」
    for (let lx = -80; lx <= 85; lx += 11) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.8, 6), towerMat);
      pole.position.set(lx, deckY + 1.8, 6.4);
      pole.rotation.z = THREE.MathUtils.clamp((tx - lx) * 0.0045, -0.32, 0.32);
      this.bridgeRoot.add(pole);
    }

    // 兩岸地貌：右側淡水漁人碼頭情人塔、左側八里台北港貨櫃起重機與觀音山剪影
    this._addLandMass(115, 0, 46, 11.4, 110, 0x3f6212);
    this._addLandMass(-115, 0, 46, 11.4, 110, 0x365314);

    // 淡水漁人碼頭旋轉升降情人塔
    const loverTower = new THREE.Group();
    loverTower.position.set(106, 9.9, -24);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.2, 28, 14), towerMat);
    mast.position.y = 14;
    const cabin = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.2, 1.8, 20),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.6 })
    );
    cabin.position.y = 18;
    loverTower.add(mast, cabin);
    loverTower.userData = {
      interactType: 'inspect',
      title: '淡水漁人碼頭情人塔',
      category: '淡水河岸觀光地標',
      detail: '360 度全視野升降觀景塔，可與嶄新的淡江大橋及臺灣海峽落日同框遠眺。'
    };
    this.bridgeRoot.add(loverTower);

    // 八里台北港巨型紅色橋式貨櫃起重機
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    for (const cz of [-28, -12]) {
      const crane = new THREE.Group();
      crane.position.set(-108, 9.9, cz);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(4, 15, 4), craneMat);
      frame.position.y = 7.5;
      const boom = new THREE.Mesh(new THREE.BoxGeometry(16, 1.1, 1.6), craneMat);
      boom.position.set(3.5, 13.5, 0);
      crane.add(frame, boom);
      crane.userData = {
        interactType: 'inspect',
        title: '台北港智慧貨櫃橋式起重機',
        category: '北臺灣國際商港設施',
        detail: '淡江大橋通車後直接連結台北港物流園區與北海岸路網，大幅提升港埠運輸效率。'
      };
      this.bridgeRoot.add(crane);
    }

    // 觀音山遠景輪廓
    const mt = new THREE.Mesh(
      new THREE.ConeGeometry(46, 36, 9),
      new THREE.MeshStandardMaterial({ color: 0x1e3a2f, roughness: 0.95 })
    );
    mt.position.set(-95, 16, -120);
    mt.scale.set(1.5, 1, 0.9);
    this.bridgeRoot.add(mt);

    // 雙向車流＋中央淡海輕軌列車＋淡水河口風帆船
    this._spawnStandardTraffic(deckY + 0.1, -94, 94, 3.6, 4, ['car', 'bus']);

    const lrtTrain = createLightRailTrain();
    lrtTrain.position.set(-70, deckY + 0.15, 0);
    this.bridgeRoot.add(lrtTrain);

    const yacht = createVessel('sailboat', 0x0ea5e9);
    yacht.scale.setScalar(0.65);
    yacht.position.set(28, 0, -40);
    yacht.rotation.y = -Math.PI / 2;
    yacht.userData.vz = 5.5;
    yacht.userData.minZ = -105;
    yacht.userData.maxZ = 105;
    this.bridgeRoot.add(yacht);
    this.vessels.push(yacht);

    this.customUpdaters.push((elapsed, dt) => {
      // 淡海輕軌列車平穩穿梭（開啟專屬機關時加速頻繁發車）
      const speed = this.specialActive ? 22 : 11;
      lrtTrain.position.x += speed * dt;
      if (lrtTrain.position.x > 102) lrtTrain.position.x = -102;
      // 情人塔觀景艙緩慢升降旋轉
      cabin.position.y = 14 + Math.sin(elapsed * 0.5) * 8;
      cabin.rotation.y = elapsed * 0.4;
    });
  }

  /* ==========================================================================
   * 第 03 站：西螺大橋（鮮紅華倫式穿式鋼桁架長廊＋台糖五分車＋濁水溪西瓜田＋福興宮）
   * ========================================================================== */
  _buildXiluo() {
    this.waterMat.color.setHex(0x576f72); // 濁水溪黑泥灰藍水色
    this.waterAmplitude = 0.22;

    const redSteelMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.42,
      metalness: 0.48
    });
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
    const roadMat = new THREE.MeshStandardMaterial({ map: getProceduralTexture('road'), roughness: 0.85 });

    const deckY = 8.8;
    const road = new THREE.Mesh(new THREE.BoxGeometry(196, 0.7, 8.2), roadMat);
    road.position.y = deckY - 0.3;
    road.receiveShadow = true;
    this.bridgeRoot.add(road);

    // 橋面西側懷舊台糖五分車窄軌鐵道
    const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8 });
    for (const rz of [-2.9, -2.1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(196, 0.1, 0.09), railMat);
      rail.position.set(0, deckY + 0.08, rz);
      this.bridgeRoot.add(rail);
    }

    // 建立極具辨識度的多跨連續「華倫式穿式鋼桁架（Warren Truss）」紅色鋼鐵長廊
    const spanCount = 8;
    const spanLen = 22;
    const startX = -(spanCount * spanLen) / 2;
    const trussH = 6.8;
    const halfW = 4.2;

    for (let s = 0; s <= spanCount; s++) {
      const px = startX + s * spanLen;
      // 日治時期奠基之混凝土橢圓沉箱橋墩
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, deckY + 0.5, 9.6), pierMat);
      pier.position.set(px, (deckY - 0.5) / 2, 0);
      pier.castShadow = true;
      this.bridgeRoot.add(pier);

      if (s < spanCount) {
        const spanGroup = new THREE.Group();
        const x0 = px + 0.4;
        const x1 = px + spanLen - 0.4;
        const topY = deckY + trussH;

        for (const sz of [-halfW, halfW]) {
          // 上弦桿與下弦桿
          this._addCable(spanGroup, [x0 + 2.2, topY, sz], [x1 - 2.2, topY, sz], 0.24, redSteelMat);
          this._addCable(spanGroup, [x0, deckY + 0.2, sz], [x1, deckY + 0.2, sz], 0.24, redSteelMat);
          // 端斜柱
          this._addCable(spanGroup, [x0, deckY + 0.2, sz], [x0 + 2.2, topY, sz], 0.26, redSteelMat);
          this._addCable(spanGroup, [x1, deckY + 0.2, sz], [x1 - 2.2, topY, sz], 0.26, redSteelMat);

          // 華倫式 W 型三角斜腹桿與垂直吊桿
          const subPanels = 6;
          const innerStart = x0 + 2.2;
          const innerLen = x1 - 2.2 - innerStart;
          const step = innerLen / subPanels;
          for (let k = 0; k < subPanels; k++) {
            const ax = innerStart + k * step;
            const bx = ax + step;
            if (k % 2 === 0) {
              this._addCable(spanGroup, [ax, topY, sz], [bx, deckY + 0.2, sz], 0.16, redSteelMat);
            } else {
              this._addCable(spanGroup, [ax, deckY + 0.2, sz], [bx, topY, sz], 0.16, redSteelMat);
            }
            this._addCable(spanGroup, [ax, deckY + 0.2, sz], [ax, topY, sz], 0.12, redSteelMat);
          }
        }

        // 頂部橫向聯繫樑與交叉抗風支撐
        for (let tx = x0 + 2.2; tx <= x1 - 2.1; tx += 4.3) {
          this._addCable(spanGroup, [tx, topY, -halfW], [tx, topY, halfW], 0.16, redSteelMat);
        }
        this._addNightLamp(spanGroup, [(x0 + x1) / 2, topY - 0.3, 0], 0xfca5a5, 18, s % 2 === 0);

        spanGroup.userData = {
          interactType: 'inspect',
          title: `西螺大橋第 ${s + 1} 跨華倫式穿式鋼桁架`,
          category: '歷史建築（35 萬顆熱鉚釘工藝）',
          detail: '1952 年美援鋼材以手工高溫熱鉚釘組裝，全橋實長 1,939 公尺共 31 跨，當年完工高居遠東第一大橋。'
        };
        this.bridgeRoot.add(spanGroup);
      }
    }

    // 濁水溪河床黑泥沙洲與翠綠西螺西瓜田
    for (const [sx, sz, r] of [[-28, 22, 18], [32, -26, 22], [-5, -38, 15]]) {
      const sandbar = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.85, r, 1.2, 18),
        new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.95 })
      );
      sandbar.position.set(sx, 0.2, sz);
      this.bridgeRoot.add(sandbar);
      // 沙洲西瓜果實點綴
      const melonMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 });
      for (let m = 0; m < 8; m++) {
        const melon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), melonMat);
        melon.position.set(sx + (m - 3.5) * 2.1, 0.95, sz + ((m % 3) - 1) * 2.4);
        this.bridgeRoot.add(melon);
      }
    }

    // 兩岸平原與西螺橋頭福興宮太平媽牌樓
    this._addLandMass(-110, 0, 44, 9.8, 95, 0x4d7c0f);
    this._addLandMass(110, 0, 44, 9.8, 95, 0x3f6212);

    const templeGate = createTempleGate('西螺福興宮太平媽文化牌樓');
    templeGate.position.set(-96, 8.3, 0);
    templeGate.rotation.y = Math.PI / 2;
    this.bridgeRoot.add(templeGate);

    // 橋面景觀小客車＋台糖懷舊五分車甘蔗列車
    this._spawnStandardTraffic(deckY + 0.08, -88, 88, 1.8, 3, ['car']);

    const sugarTrain = createSugarTrain();
    sugarTrain.position.set(-80, deckY + 0.1, -2.5);
    this.bridgeRoot.add(sugarTrain);

    this.customUpdaters.push((elapsed, dt) => {
      const trainSpeed = this.specialActive ? 14 : 6.5;
      sugarTrain.position.x += trainSpeed * dt;
      if (sugarTrain.position.x > 92) sugarTrain.position.x = -92;
    });
  }

  /* ==========================================================================
   * 第 04 站：高屏溪斜張橋（183.5m 純白倒 Y 巨塔＋複合式主樑＋國道六車道＋佛光山遠景）
   * ========================================================================== */
  _buildGaoping() {
    this.waterMat.color.setHex(0x1d4ed8);
    this.waterAmplitude = 0.28;

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.1 });
    const redCableMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.4 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
    const roadMat = new THREE.MeshStandardMaterial({ map: getProceduralTexture('road'), roughness: 0.8 });

    const deckY = 10.2;
    // 主跨輕量鋼箱樑（右側 x > -24）與側跨厚重預力混凝土箱型樑（左側 x < -24）複合主樑表現
    const steelSpan = new THREE.Mesh(
      new THREE.BoxGeometry(126, 1.4, 15.2),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.35, roughness: 0.4 })
    );
    steelSpan.position.set(39, deckY - 0.72, 0);
    steelSpan.castShadow = true;

    const pcSpan = new THREE.Mesh(new THREE.BoxGeometry(78, 2.3, 15.2), concreteMat);
    pcSpan.position.set(-63, deckY - 1.15, 0);
    pcSpan.castShadow = true;

    const highway = new THREE.Mesh(new THREE.BoxGeometry(204, 0.14, 13.8), roadMat);
    highway.position.y = deckY + 0.02;
    highway.receiveShadow = true;
    this.bridgeRoot.add(steelSpan, pcSpan, highway);

    // 側跨密集配重輔助墩（左側高雄大樹端，主河道完全不落墩）
    for (const px of [-48, -70, -90]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, deckY - 1, 11), concreteMat);
      pier.position.set(px, (deckY - 1) / 2, 0);
      this.bridgeRoot.add(pier);
    }

    // 183.5 公尺比例純白「倒 Y 字型」摩天單橋塔（矗立於西岸 x = -24）
    const tx = -24;
    const tower = new THREE.Group();
    tower.position.x = tx;

    for (const sz of [-1, 1]) {
      const legCurve = new THREE.LineCurve3(
        new THREE.Vector3(0, 0, sz * 8.6),
        new THREE.Vector3(0, deckY + 26, 0)
      );
      const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 12, 1.55, 10, false), whiteMat);
      leg.castShadow = true;
      tower.add(leg);
    }
    // 橫樑托架與上方高聳垂直塔尖（總高直達 y = 66）
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 15.6), whiteMat);
    crossBeam.position.y = deckY - 1.4;
    const upperShaft = new THREE.Mesh(new THREE.BoxGeometry(2.9, 30, 2.7), whiteMat);
    upperShaft.position.y = deckY + 40;
    upperShaft.castShadow = true;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(1.8, 5, 8), whiteMat);
    tip.position.y = deckY + 57.5;
    tower.add(crossBeam, upperShaft, tip);

    this._addNightLamp(tower, [0, deckY + 58, 0], 0xef4444, 25, true);
    this._addNightLamp(tower, [0, deckY + 34, 4], 0xf8fafc, 45, true);

    // 高空探照光束（專屬機關開啟時旋轉掃描）
    const searchBeam = new THREE.Mesh(
      new THREE.ConeGeometry(9, 48, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    searchBeam.position.set(0, deckY + 56, 0);
    searchBeam.rotation.z = -0.9;
    tower.add(searchBeam);

    tower.userData = {
      interactType: 'inspect',
      title: '183.5 公尺純白倒 Y 型摩天橋塔',
      category: '國內首座複合式單塔不對稱斜張橋',
      detail: '高度約 60 層樓，完工當年於單塔不對稱斜張橋跨徑位居亞洲第一、世界第二，河床行水區中央完全不落墩。'
    };
    this.bridgeRoot.add(tower);

    // 鮮紅色套管不對稱扇形斜張鋼索群
    for (let i = 1; i <= 12; i++) {
      const ay = deckY + 25 + i * 2.4;
      const rx = tx + 8 + i * 8.8;
      const lx = tx - 6 - i * 5.4;
      if (rx <= 98) this._addCable(this.bridgeRoot, [tx, ay, 0], [rx, deckY + 0.3, 0], 0.095, redCableMat);
      if (lx >= -96) this._addCable(this.bridgeRoot, [tx, ay, 0], [lx, deckY + 0.3, 0], 0.095, redCableMat);
    }

    // 高雄大樹鳳梨丘陵與佛光山金色大佛遠景地標
    this._addLandMass(-82, 0, 92, 10.6, 110, 0x3f6212);
    this._addLandMass(115, 0, 44, 10.6, 110, 0x4d7c0f);

    const buddhaGroup = new THREE.Group();
    buddhaGroup.position.set(-88, 9.2, -72);
    const lotusBase = new THREE.Mesh(
      new THREE.BoxGeometry(14, 6, 14),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7 })
    );
    lotusBase.position.y = 3;
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.7 });
    const buddhaBody = new THREE.Mesh(new THREE.ConeGeometry(4.5, 13, 12), goldMat);
    buddhaBody.position.y = 12.5;
    const buddhaHead = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 12), goldMat);
    buddhaHead.position.y = 19.5;
    buddhaGroup.add(lotusBase, buddhaBody, buddhaHead);
    buddhaGroup.userData = {
      interactType: 'inspect',
      title: '高雄大樹佛光山大佛遠景',
      category: '高屏溪右岸人文宗教地標',
      detail: '座落於高屏溪西岸大樹丘陵，常與高屏溪斜張橋構成南臺灣經典的攝影同框畫面。'
    };
    this.bridgeRoot.add(buddhaGroup);

    // 國道三號雙向六車道高速密集車流
    this._spawnStandardTraffic(deckY + 0.1, -98, 98, 2.3, 5, ['car', 'bus', 'truck']);
    this._spawnStandardTraffic(deckY + 0.1, -98, 98, 4.9, 4, ['car']);

    this.customUpdaters.push((elapsed) => {
      searchBeam.material.opacity = this.specialActive ? 0.24 : 0;
      if (this.specialActive) {
        searchBeam.rotation.y = elapsed * 0.9;
      }
    });
  }

  /* ==========================================================================
   * 第 05 站：澎湖跨海大橋（純白半圓形橋頭拱門＋初代舊橋墩遺跡＋吼門急流＋中屯風車）
   * ========================================================================== */
  _buildPenghu() {
    this.waterMat.color.setHex(0x0d9488); // 澎湖翡翠珊瑚礁藍綠海色
    this.waterAmplitude = 0.56;

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.5 });
    const oldConcrete = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.95 });
    const roadMat = new THREE.MeshStandardMaterial({ map: getProceduralTexture('road'), roughness: 0.82 });

    const deckY = 8.4;
    const girder = new THREE.Mesh(new THREE.BoxGeometry(196, 1.35, 9.6), whiteMat);
    girder.position.y = deckY - 0.68;
    girder.castShadow = true;
    const road = new THREE.Mesh(new THREE.BoxGeometry(196, 0.12, 8.2), roadMat);
    road.position.y = deckY + 0.02;
    this.bridgeRoot.add(girder, road);

    // 中央「吼門水道」大跨距拱形鋼橋通航孔與多跨橋墩
    const centerArch = new THREE.Mesh(
      new THREE.TorusGeometry(18, 0.55, 10, 32, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.4 })
    );
    centerArch.position.set(0, deckY - 0.2, -4.5);
    const centerArch2 = centerArch.clone();
    centerArch2.position.z = 4.5;
    this.bridgeRoot.add(centerArch, centerArch2);

    for (let px = -76; px <= 76; px += 19) {
      if (Math.abs(px) < 18) continue; // 中央留出 38m 吼門水道通航大孔
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.7, deckY + 0.5, 12), whiteMat);
      pier.position.set(px, (deckY - 0.8) / 2, 0);
      this.bridgeRoot.add(pier);
    }

    // 最具代表性的白沙端與西嶼端「純白色半圓形跨海大橋拱門牌樓」
    for (const ax of [-48, 48]) {
      const archGate = new THREE.Group();
      archGate.position.set(ax, deckY, 0);
      for (const sz of [-4.9, 4.9]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 7.2, 1.5), whiteMat);
        pillar.position.set(0, 3.6, sz);
        pillar.castShadow = true;
        archGate.add(pillar);
      }
      const semiRing = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.72, 12, 28, Math.PI), whiteMat);
      semiRing.rotation.y = Math.PI / 2;
      semiRing.position.y = 7.0;
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 5.4), goldMat);
      plaque.position.y = 11.6;
      archGate.add(semiRing, plaque);
      this._addNightLamp(archGate, [0, 11.8, 0], 0xfef08a, 28, true);

      archGate.userData = {
        interactType: 'inspect',
        title: '澎湖跨海大橋經典純白半圓形牌樓拱門',
        category: '菊島第一觀光象徵地標',
        detail: '潔白拱門如海上明月橫跨縣道 203 線，上鑲「澎湖跨海大橋」金字，是全臺旅人到訪澎湖必留影的經典印記。'
      };
      this.bridgeRoot.add(archGate);
    }

    // 海面上平行保留的「1970 年第一代澎湖跨海大橋舊橋墩遺跡群」
    for (let ox = -72; ox <= 72; ox += 14) {
      const oldPier = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.2, 3.2), oldConcrete);
      oldPier.position.set(ox, 1.2, -13.5);
      oldPier.userData = {
        interactType: 'inspect',
        title: '1970 年第一代跨海大橋舊橋墩遺跡',
        category: '離島交通建設歷史見證',
        detail: '當年蛙人潛水夫冒著吼門惡浪築成遠東首座深海大橋；1996 年二代新橋拓建後，舊墩保留作為消波防撞與歷史紀念。'
      };
      this.bridgeRoot.add(oldPier);
    }

    // 白沙島（通梁古榕綠蔭與保安宮）與西嶼島（漁翁島銅像）、遠方中屯風力發電園區
    this._addLandMass(-112, 0, 40, 9.5, 92, 0x65a30d);
    this._addLandMass(112, 0, 40, 9.5, 92, 0x4d7c0f);

    const banyanTree = new THREE.Mesh(
      new THREE.CylinderGeometry(9, 10, 4.5, 16),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 })
    );
    banyanTree.position.set(-104, 10.5, 16);
    banyanTree.userData = {
      interactType: 'inspect',
      title: '白沙通梁三百歲古榕樹蔭',
      category: '國家級自然人文奇觀',
      detail: '位於白沙端橋頭保安宮前，單株老榕樹垂下近百條氣根蔓延成超過六百平方公尺的天然綠蔭涼亭。'
    };
    this.bridgeRoot.add(banyanTree);

    for (const wx of [-55, -25, 5]) {
      const wt = createWindTurbine(0.9);
      wt.position.set(wx, 0, -95);
      this.bridgeRoot.add(wt);
      this.turbines.push(wt);
    }

    // 菊島環島機車車隊與穿過吼門水道的澎湖海釣船隊
    this._spawnStandardTraffic(deckY + 0.08, -92, 92, 2.0, 5, ['scooter', 'car', 'bus']);

    for (let b = 0; b < 2; b++) {
      const boat = createVessel('fishing', b === 0 ? 0x0284c7 : 0x059669);
      boat.position.set(b === 0 ? -4 : 5, 0, -45 - b * 45);
      boat.rotation.y = -Math.PI / 2;
      boat.userData.vz = 8.5;
      boat.userData.minZ = -110;
      boat.userData.maxZ = 110;
      this.bridgeRoot.add(boat);
      this.vessels.push(boat);
    }
  }

  /* ==========================================================================
   * 第 06 站：南方澳跨港大橋（2022 重建三跨連續箱型梁新橋＋U 型漁港＋南天宮）
   * ========================================================================== */
  _buildNanfangao() {
    this.waterMat.color.setHex(0x0369a1);
    this.waterAmplitude = 0.3;

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38 });
    const finGoldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.18,
      roughness: 0.35
    });
    this.emissiveMaterials.push(finGoldMat);
    finGoldMat.userData = { baseEmissive: 0.85 };

    const roadMat = new THREE.MeshStandardMaterial({ map: getProceduralTexture('road'), roughness: 0.8 });

    // 拱起跨越航道的三跨連續流線橋面（中央高 y = 12.6，確保大型漁船 18m 比例通航淨空）
    const deckY = 12.6;
    const mainGirder = new THREE.Mesh(new THREE.BoxGeometry(156, 1.6, 10.6), concreteMat);
    mainGirder.position.y = deckY - 0.82;
    mainGirder.castShadow = true;
    const road = new THREE.Mesh(new THREE.BoxGeometry(156, 0.12, 8.8), roadMat);
    road.position.y = deckY + 0.02;
    this.bridgeRoot.add(mainGirder, road);

    // 橋體側面「鯖魚流線魚身與尾鰭」金色波浪景觀護欄
    for (const sz of [-5.4, 5.4]) {
      const fishBelly = new THREE.Mesh(new THREE.BoxGeometry(118, 1.15, 0.26), finGoldMat);
      fishBelly.position.set(0, deckY + 0.45, sz);
      this.bridgeRoot.add(fishBelly);
    }

    // 三跨連續預力混凝土箱型梁（懸臂工法）：橋墩處梁深加大、跨中變淺的「變斷面」曲線梁腹
    // （重建新橋無橋塔、無斜拉索，以波浪與鯖魚意象裝飾梁側）
    const waveBlueMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.2 });
    for (const px of [-30, 30]) {
      const pGroup = new THREE.Group();
      pGroup.position.x = px;
      // 雙柱式橋墩
      for (const pz of [-2.6, 2.6]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, deckY - 5, 2.4), concreteMat);
        pier.position.set(0, (deckY - 5) / 2 - 0.5, pz);
        pier.castShadow = true;
        pGroup.add(pier);
      }
      // 變斷面梁腹：墩頂深 5.2、向兩側以拋物線漸淺
      const half = 26;
      const shape = new THREE.Shape();
      shape.moveTo(-half, 0);
      for (let i = 0; i <= 24; i++) {
        const x = -half + (i / 24) * half * 2;
        const t = 1 - Math.abs(x) / half;
        shape.lineTo(x, -(0.2 + 4.6 * t * t));
      }
      shape.lineTo(half, 0);
      shape.closePath();
      const haunch = new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 8.6, bevelEnabled: false, curveSegments: 4 }),
        concreteMat
      );
      haunch.position.set(0, deckY - 1.6, -4.3);
      haunch.castShadow = true;
      pGroup.add(haunch);

      // 梁側鯖魚意象：流線魚身條帶與魚眼
      for (const sz of [-4.36, 4.36]) {
        const fish = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), waveBlueMat);
        fish.scale.set(9, 1.1, 0.12);
        fish.position.set(0, deckY - 3.1, sz);
        const eye = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.12, 8, 18), finGoldMat);
        eye.position.set(px < 0 ? -6.4 : 6.4, deckY - 2.9, sz * 1.01);
        pGroup.add(fish, eye);
      }
      this._addNightLamp(pGroup, [0, deckY + 4.2, 5.6], 0xfbbf24, 30, true);
      this._addNightLamp(pGroup, [0, deckY + 4.2, -5.6], 0xfbbf24, 30, false);
      for (const sz of [-5.6, 5.6]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4, 8), concreteMat);
        post.position.set(0, deckY + 2, sz);
        pGroup.add(post);
      }

      pGroup.userData = {
        interactType: 'inspect',
        title: '三跨連續預力混凝土箱型梁（變斷面梁腹）',
        category: '2022 年重建新橋結構',
        detail: '新橋捨棄舊橋的鋼拱與吊索，改採懸臂工法施築的三跨連續預力混凝土箱型梁：墩頂梁深最大、跨中漸淺，結構冗餘度高、易於檢測維護，設計使用年限 100 年；梁側以鯖魚與浪花意象點綴。'
      };
      this.bridgeRoot.add(pGroup);
    }

    // 護欄上方的浪花波形景觀板
    for (const sz of [-5.45, 5.45]) {
      for (let i = 0; i < 26; i++) {
        const wave = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.12, 6, 16, Math.PI), waveBlueMat);
        wave.position.set(-75 + i * 6, deckY + 1.0, sz);
        this.bridgeRoot.add(wave);
      }
    }

    // U 字型南方澳環港碼頭、蘇澳翠綠山巒與南天宮金媽祖廟
    this._addLandMass(-96, -15, 38, 13.8, 130, 0x365314);
    this._addLandMass(96, -15, 38, 13.8, 130, 0x3f6212);
    this._addLandMass(0, -88, 160, 8.0, 32, 0x475569); // 漁港內碼頭岸壁

    const mazuTemple = createTempleGate('南方澳南天宮金媽祖廟');
    mazuTemple.position.set(0, 6.5, -78);
    this.bridgeRoot.add(mazuTemple);

    // 港內停泊漁船與動態出港的「鯖魚圍網漁船隊」
    for (let p = -2; p <= 2; p++) {
      if (p === 0) continue;
      const docked = createVessel('fishing', p % 2 === 0 ? 0x0284c7 : 0xdc2626);
      docked.position.set(p * 18, 0, -64);
      this.bridgeRoot.add(docked);
    }

    for (let f = 0; f < 3; f++) {
      const boat = createVessel('fishing', [0xeab308, 0x0284c7, 0x10b981][f]);
      boat.position.set((f - 1) * 7, 0, -55 + f * 35);
      boat.rotation.y = -Math.PI / 2;
      boat.userData.vz = 7.5;
      boat.userData.minZ = -60;
      boat.userData.maxZ = 105;
      boat.userData.title = `南方澳第 ${f + 1} 號鯖魚圍網漁船`;
      this.bridgeRoot.add(boat);
      this.vessels.push(boat);
    }

    this._spawnStandardTraffic(deckY + 0.1, -76, 76, 2.1, 3, ['car', 'truck']);
  }

  /* ==========================================================================
   * 第 07 站：大溪橋（巴洛克圓頂浮雕宮廷雙牌樓＋旋轉巨型木陀螺＋大漢溪崖壁景觀電梯）
   * ========================================================================== */
  _buildDaxi() {
    this.waterMat.color.setHex(0x1e6091);
    this.waterAmplitude = 0.18;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe7dfd3, roughness: 0.55 });
    const domeMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.38, metalness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.22,
      roughness: 0.3
    });
    goldMat.userData = { baseEmissive: 1.1 };
    this.emissiveMaterials.push(goldMat);

    const walkMat = new THREE.MeshStandardMaterial({
      map: getProceduralTexture('stone_walk'),
      roughness: 0.75
    });

    const deckY = 8.6;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(128, 1.1, 7.6), stoneMat);
    deck.position.y = deckY - 0.55;
    deck.castShadow = true;
    const walkway = new THREE.Mesh(new THREE.BoxGeometry(128, 0.12, 6.4), walkMat);
    walkway.position.y = deckY + 0.02;
    this.bridgeRoot.add(deck, walkway);

    // 13 跨復古圓拱橋墩意象
    for (let px = -52; px <= 52; px += 13) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.8, deckY, 7.8), stoneMat);
      pier.position.set(px, deckY / 2 - 0.5, 0);
      this.bridgeRoot.add(pier);
    }

    // 兩座華麗「巴洛克式歐風圓頂浮雕牌樓索塔」（x = -32.5 與 x = 32.5）
    for (const tx of [-32.5, 32.5]) {
      const gate = new THREE.Group();
      gate.position.set(tx, deckY, 0);

      // 四根科林斯古典雙柱與山牆拱門
      for (const sz of [-3.4, -2.1, 2.1, 3.4]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 8.2, 14), stoneMat);
        col.position.set(0, 4.1, sz);
        col.castShadow = true;
        gate.add(col);
      }
      const entablature = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 8.4), stoneMat);
      entablature.position.y = 9.0;
      // 中央高聳巴洛克皇冠圓頂穹隆與兩側小尖塔
      const mainDome = new THREE.Mesh(new THREE.SphereGeometry(2.3, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), domeMat);
      mainDome.position.y = 10.2;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.4, 10), goldMat);
      spire.position.y = 13.4;
      gate.add(entablature, mainDome, spire);

      for (const sz of [-3.2, 3.2]) {
        const subDome = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.6, 10), domeMat);
        subDome.position.set(0, 11.3, sz);
        gate.add(subDome);
      }

      this._addNightLamp(gate, [0, 11.5, 0], 0xfbbf24, 38, true);

      gate.userData = {
        interactType: 'inspect',
        title: '大溪橋巴洛克式圓頂浮雕牌樓主塔',
        category: '桃園十大觀光地標（浪漫情人橋）',
        detail: '融合 1934 年日治雙孔吊橋弧線與大溪和平老街大正時期巴洛克洗石子雕花牌樓，夜間點亮宮廷金色光雕。'
      };
      this.bridgeRoot.add(gate);
    }

    // 雙側復古弧形主懸索與直吊索、歐風雙頭古典宮廷路燈
    for (const sz of [-3.5, 3.5]) {
      this._addSuspensionCable(this.bridgeRoot, [-32.5, deckY + 11.2, sz], [32.5, deckY + 11.2, sz], 5.6, 22, 0.11, goldMat, deckY + 0.4);
      this._addSuspensionCable(this.bridgeRoot, [-62, deckY + 1.0, sz], [-32.5, deckY + 11.2, sz], 1.6, 10, 0.1, goldMat, deckY + 0.4);
      this._addSuspensionCable(this.bridgeRoot, [32.5, deckY + 11.2, sz], [62, deckY + 1.0, sz], 1.6, 10, 0.1, goldMat, deckY + 0.4);
    }
    for (let lx = -54; lx <= 54; lx += 9) {
      for (const sz of [-3.2, 3.2]) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.09, 2.8, 8),
          new THREE.MeshStandardMaterial({ color: 0x1e293b })
        );
        post.position.set(lx, deckY + 1.4, sz);
        this.bridgeRoot.add(post);
        this._addNightLamp(this.bridgeRoot, [lx, deckY + 2.9, sz], 0xfef08a, 10, false);
      }
    }

    // 溪西廣場與溪東大漢溪高聳「河階崖壁＋透明升降景觀電梯」直通大溪老街
    this._addLandMass(-82, 0, 42, 9.6, 85, 0x4d7c0f);
    this._addLandMass(88, 0, 52, 24.0, 95, 0x365314); // 溪東高聳大溪河階臺地

    const elevatorShaft = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 16, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.42 })
    );
    elevatorShaft.position.set(62.5, deckY + 7.5, -5.2);
    const elevatorCar = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.6, 2.4),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.35 })
    );
    elevatorCar.position.set(62.5, deckY + 3, -5.2);
    elevatorShaft.userData = {
      interactType: 'inspect',
      title: '大溪中正公園河階崖壁透明景觀電梯',
      category: '無障礙歷史街區串聯設施',
      detail: '克服大漢溪東岸近二十公尺高的河階地形落差，讓徒步過橋旅客免爬陡梯即可輕鬆直達大溪中正公園與和平老街。'
    };
    this.bridgeRoot.add(elevatorShaft, elevatorCar);

    // 大溪橋頭「巨型彩繪木陀螺」民俗動態裝置（啟動專屬機關時高速旋轉傾斜舞動！）
    const topGroup = new THREE.Group();
    topGroup.position.set(0, deckY + 0.1, 0);
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.02, 0.5, 10), stoneMat);
    peg.position.y = 0.25;
    const coneBody = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 1.9, 20),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 })
    );
    coneBody.rotation.x = Math.PI;
    coneBody.position.y = 1.4;
    const ringBand = new THREE.Mesh(
      new THREE.CylinderGeometry(1.47, 1.25, 0.36, 20),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 })
    );
    ringBand.position.y = 1.85;
    const topCap = new THREE.Mesh(
      new THREE.SphereGeometry(1.44, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 })
    );
    topCap.position.y = 2.05;
    topGroup.add(peg, coneBody, ringBand, topCap);
    topGroup.userData = {
      interactType: 'inspect',
      title: '大溪傳統木藝「百斤彩繪大陀螺」',
      category: '桃園大溪無形民俗文化象徵',
      detail: '源自大溪神桌樟木工藝的民俗絕技，點擊下方「轉動大溪巨型陀螺」即可觀賞陀螺高速旋轉與宮廷光雕秀！'
    };
    this.bridgeRoot.add(topGroup);

    this.customUpdaters.push((elapsed, dt) => {
      const spinSpeed = this.specialActive ? 18 : 2.2;
      topGroup.rotation.y += spinSpeed * dt;
      topGroup.rotation.z = Math.sin(elapsed * 4) * (this.specialActive ? 0.06 : 0.14);
      elevatorCar.position.y = deckY + 7.5 + Math.sin(elapsed * 0.6) * 5.8;
    });
  }

  /* ==========================================================================
   * 第 08 站：龍騰斷橋（百年糯米紅磚圓拱斷橋群＋33m 二代高空鐵橋＋鐵道自行車＋油桐花雪）
   * ========================================================================== */
  _buildLongteng() {
    // 縮小水面為三義魚藤坪溪山谷溪流，兩側建立蒼翠山谷草坡
    this.waterMat.color.setHex(0x2d6a4f);
    this.waterAmplitude = 0.12;

    const grassGround = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 320),
      new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.95 })
    );
    grassGround.rotation.x = -Math.PI / 2;
    grassGround.position.y = 0.4;
    grassGround.receiveShadow = true;
    this.bridgeRoot.add(grassGround);

    // 中央蜿蜒魚藤坪溪河道
    const stream = new THREE.Mesh(
      new THREE.BoxGeometry(240, 0.3, 22),
      new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.2, metalness: 0.5 })
    );
    stream.position.set(0, 0.45, 0);
    this.bridgeRoot.add(stream);

    // 百年窯燒糯米紅磚材質（程序化磚縫貼圖）
    const brickMat = new THREE.MeshStandardMaterial({
      map: getProceduralTexture('brick'),
      roughness: 0.85
    });
    const supportSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });

    // 東側（x = 10）：龍騰斷橋（魚藤坪斷橋）北段 4 座紅磚拱墩遺構＋南段榕樹盤根 2 座殘墩
    const ruinX = 10;
    const northZs = [-38, -26, -14, -2];
    northZs.forEach((pz, idx) => {
      const pierGroup = new THREE.Group();
      pierGroup.position.set(ruinX, 0.4, pz);

      const h = idx === 3 ? 16.5 : 14.5; // 第四號橋墩最高、頂部有 921 大地震二次震落缺口
      const column = new THREE.Mesh(new THREE.BoxGeometry(5.6, h, 3.8), brickMat);
      column.position.y = h / 2;
      column.castShadow = true;
      column.receiveShadow = true;
      pierGroup.add(column);

      // 花崗石拱基腰線
      const belt = new THREE.Mesh(
        new THREE.BoxGeometry(6.0, 0.65, 4.2),
        new THREE.MeshStandardMaterial({ color: 0xd6d3d1 })
      );
      belt.position.y = 9.5;
      pierGroup.add(belt);

      // 拱橋半圓磚拱圈（第 1～3 墩相連完整磚拱，第 4 墩呈震撼的半截懸空斷裂殘拱！）
      if (idx < 3) {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(6.0, 1.45, 10, 22, Math.PI), brickMat);
        arch.rotation.y = Math.PI / 2;
        arch.position.set(0, 10.2, 6.0);
        arch.castShadow = true;
        const spandrel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.6, 10.5), brickMat);
        spandrel.position.set(0, 15.8, 6.0);
        pierGroup.add(arch, spandrel);

        // 預防性古蹟保護黑色鋼構內支撐架
        if (idx === 1) {
          const frame = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.22, 8, 18, Math.PI), supportSteelMat);
          frame.rotation.y = Math.PI / 2;
          frame.position.set(0, 10.2, 6.0);
          pierGroup.add(frame);
        }
      } else {
        // 第 4 號橋墩：1935 關刀山地震＋1999 九二一地震雙重震斷缺口遺構
        const brokenArch = new THREE.Mesh(new THREE.TorusGeometry(5.5, 1.4, 10, 14, Math.PI * 0.42), brickMat);
        brokenArch.rotation.y = Math.PI / 2;
        brokenArch.position.set(0, 11.2, 5.5);
        pierGroup.add(brokenArch);
      }

      this._addNightLamp(pierGroup, [3.2, 1.5, 0], 0xf97316, 26, idx % 2 === 0);

      pierGroup.userData = {
        interactType: 'inspect',
        title: `龍騰斷橋（魚藤坪斷橋）北段第 ${idx + 1} 號糯米紅磚拱墩`,
        category: '1907 年鐵道古蹟（雙世紀強震見證）',
        detail:
          idx === 3
            ? '第四號橋墩於 1935 年關刀山大地震斷裂後，1999 年 921 大地震再次震落上半部殘拱，一橋銘刻臺灣兩場世紀震災。'
            : '全程無鋼筋水泥，嚴選高溫窯燒紅磚搭配石灰糯米漿砌築圓拱，曾被譽為「臺灣鐵路藝術極品」。'
      };
      this.bridgeRoot.add(pierGroup);
    });

    // 南段被老榕樹氣根盤繞共生的 2 座紅磚殘墩
    for (const sz of [22, 34]) {
      const southPier = new THREE.Mesh(new THREE.BoxGeometry(5.4, 12.5, 3.8), brickMat);
      southPier.position.set(ruinX, 6.6, sz);
      southPier.castShadow = true;
      const banyan = new THREE.Mesh(
        new THREE.SphereGeometry(4.2, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.9 })
      );
      banyan.position.set(ruinX, 13.5, sz);
      southPier.userData = {
        interactType: 'inspect',
        title: '龍騰斷橋南段「老榕盤根共生」殘墩',
        category: '自然與人文交融奇景',
        detail: '震後荒廢數十年間，野生榕樹種子於紅磚縫隙萌芽，粗壯氣根緊緊包覆百年紅磚墩體共生。'
      };
      this.bridgeRoot.add(southPier, banyan);
    }

    // 西側平行矗立（x = -24）：1938 年建高達 33 公尺比例的「二代魚藤坪高空鋼鈑樑鐵橋」＋鐵道自行車
    const ironBridgeX = -24;
    const ironY = 17.5;
    const girderMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.65 });
    const tallPierMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });

    const steelDeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 136), girderMat);
    steelDeck.position.set(ironBridgeX, ironY - 0.9, 0);
    steelDeck.castShadow = true;
    this.bridgeRoot.add(steelDeck);

    for (let tz = -48; tz <= 48; tz += 24) {
      const tallPier = new THREE.Mesh(new THREE.BoxGeometry(3.4, ironY - 1.5, 2.6), tallPierMat);
      tallPier.position.set(ironBridgeX, (ironY - 1.5) / 2, tz);
      tallPier.castShadow = true;
      this.bridgeRoot.add(tallPier);
    }

    // 舊山線鐵道自行車（Rail Bike）車隊沿高空鐵橋行駛
    const railBikes = [];
    const bikeColors = [0xf97316, 0x10b981, 0x0ea5e9];
    for (let b = 0; b < 3; b++) {
      const cart = createRailBikeCart(bikeColors[b]);
      cart.rotation.y = -Math.PI / 2;
      cart.position.set(ironBridgeX, ironY + 0.05, -36 + b * 14);
      this.bridgeRoot.add(cart);
      railBikes.push(cart);
    }

    // 三義客家「五月雪油桐花瓣」飄落粒子系統
    const petalCount = 360;
    const petalPos = new Float32Array(petalCount * 3);
    for (let i = 0; i < petalCount; i++) {
      petalPos[i * 3] = (Math.random() - 0.5) * 110;
      petalPos[i * 3 + 1] = Math.random() * 34 + 1;
      petalPos[i * 3 + 2] = (Math.random() - 0.5) * 110;
    }
    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
    const petals = new THREE.Points(
      petalGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, transparent: true, opacity: 0.35 })
    );
    this.bridgeRoot.add(petals);

    this.customUpdaters.push((elapsed, dt) => {
      const bikeSpeed = this.specialActive ? 11 : 4.8;
      for (const cart of railBikes) {
        cart.position.z += bikeSpeed * dt;
        if (cart.position.z > 62) cart.position.z = -62;
      }
      // 桐花飄雪動態（啟動專屬機關時漫天飛雪）
      petals.material.opacity = this.specialActive ? 0.92 : 0.25;
      const arr = petalGeo.attributes.position.array;
      for (let i = 0; i < petalCount; i++) {
        arr[i * 3 + 1] -= (this.specialActive ? 3.2 : 1.2) * dt;
        arr[i * 3] += Math.sin(elapsed + i) * 0.03;
        if (arr[i * 3 + 1] < 0.8) arr[i * 3 + 1] = 34;
      }
      petalGeo.attributes.position.needsUpdate = true;
    });
  }

  /* ==========================================================================
   * 第 09 站：山月吊橋（太魯閣千仞大理石峽谷＋153m 深谷立霧溪＋單塔岩壁直錨＋雲霧山嵐）
   * ========================================================================== */
  _buildShanyue() {
    // 將立霧溪急流壓深至 y = -28，營造橋面高懸於峽谷深淵上方（y = 18，視覺垂直落差近 50 單位）的極致震撼！
    this.waterMesh.position.y = -28;
    this.waterMat.color.setHex(0x0d9488); // 立霧溪大理石碧綠溪水
    this.waterAmplitude = 0.72;

    const marbleMat = new THREE.MeshStandardMaterial({
      map: getProceduralTexture('marble'),
      roughness: 0.82
    });
    const whiteSteel = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.5 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.75 });

    // 兩岸拔地而起的太魯閣垂直大理石峽谷斷崖（北岸布洛灣 x < -38，南岸巴達岡峭壁 x > 38）
    for (const side of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        const cliffH = side < 0 && Math.abs(i) <= 1 ? 48 : 88 + Math.abs(i) * 10;
        const cliff = new THREE.Mesh(new THREE.BoxGeometry(42, cliffH, 34), marbleMat);
        cliff.position.set(side * (58 + Math.abs(i) * 4), cliffH / 2 - 30, i * 28);
        cliff.castShadow = true;
        cliff.receiveShadow = true;
        this.bridgeRoot.add(cliff);
      }
    }
    // 北岸布洛灣河階翠綠臺地（y = 18）與背後更高聳的大理石岩壁（提供北岸主懸索「岩壁直錨」）
    const terrace = new THREE.Mesh(
      new THREE.BoxGeometry(46, 4, 52),
      new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.9 })
    );
    terrace.position.set(-56, 16.0, 0);
    const northAnchorCliff = new THREE.Mesh(new THREE.BoxGeometry(24, 55, 42), marbleMat);
    northAnchorCliff.position.set(-72, 36, 0);
    this.bridgeRoot.add(terrace, northAnchorCliff);

    // 布洛灣太魯閣族傳統斜頂竹屋（伊達斯廳文化意象）
    const bambooHut = new THREE.Group();
    bambooHut.position.set(-52, 18.0, -14);
    const hutBody = new THREE.Mesh(
      new THREE.BoxGeometry(7, 3.2, 5),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 })
    );
    hutBody.position.y = 1.6;
    const hutRoof = new THREE.Mesh(
      new THREE.ConeGeometry(5.5, 2.8, 4),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 })
    );
    hutRoof.rotation.y = Math.PI / 4;
    hutRoof.position.y = 4.5;
    bambooHut.add(hutBody, hutRoof);
    bambooHut.userData = {
      interactType: 'inspect',
      title: '布洛灣臺地太魯閣族傳統竹屋聚落',
      category: '太魯閣族人文遺址（Bruwan 回音之地）',
      detail: '布洛灣昔日為太魯閣族人河階部落，山月吊橋北岸入口即設於此，實現全線無階梯友善峽谷體驗。'
    };
    this.bridgeRoot.add(bambooHut);

    // 高空無障礙筆直吊橋橋面（y = 18.0，中央嵌有半透明金屬防風透視格柵！）
    const deckY = 18.0;
    for (const sz of [-1.4, 1.4]) {
      const sideWalk = new THREE.Mesh(
        new THREE.BoxGeometry(78, 0.35, 1.3),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 })
      );
      sideWalk.position.set(0, deckY - 0.15, sz);
      const handrail = new THREE.Mesh(new THREE.BoxGeometry(78, 1.15, 0.12), whiteSteel);
      handrail.position.set(0, deckY + 0.6, sz * 1.48);
      this.bridgeRoot.add(sideWalk, handrail);
    }
    // 中央鏤空防風透視金屬格柵（低頭可直接望見下方碧綠立霧溪深淵）
    const grate = new THREE.Mesh(
      new THREE.BoxGeometry(76, 0.18, 1.4),
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        metalness: 0.8,
        roughness: 0.3,
        transparent: true,
        opacity: 0.52
      })
    );
    grate.position.set(0, deckY - 0.08, 0);
    grate.userData = {
      interactType: 'inspect',
      title: '橋面中央鏤空防風透視金屬格柵',
      category: '峽谷風洞減振與高空視覺設計',
      detail: '讓立霧溪峽谷強勁的上升亂流直接穿透橋面大幅降低風振，旅客低頭即可直視 153 公尺深淵急流！'
    };
    this.bridgeRoot.add(grate);

    // 南岸唯一一座 24 公尺「月」字造型潔白橋塔（x = 24）
    const tx = 24;
    const moonTower = new THREE.Group();
    moonTower.position.set(tx, deckY, 0);
    for (const sz of [-2.4, 2.4]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 18.5, 1.1), whiteSteel);
      col.position.set(0, 8.2, sz);
      col.castShadow = true;
      moonTower.add(col);
    }
    // 「月」字雙橫樑象形構造
    for (const by of [11.5, 16.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.85, 5.8), whiteSteel);
      beam.position.y = by;
      moonTower.add(beam);
    }
    this._addNightLamp(moonTower, [0, 17.5, 0], 0x34d399, 32, true);
    moonTower.userData = {
      interactType: 'inspect',
      title: '南岸 24 公尺象形「月」字單橋塔',
      category: '第 19 屆公共工程金質獎優等',
      detail: '呼應百年「山月橋」之名設計成月字形，搭配北岸大理石岩壁直接預力岩錨，形成獨特的不對稱單塔雙跨吊橋。'
    };
    this.bridgeRoot.add(moonTower);

    // 不對稱主懸索：由南岸山壁 → 南岸月字塔頂 → 跨越深谷直錨於北岸高聳大理石山壁！
    for (const sz of [-2.35, 2.35]) {
      this._addSuspensionCable(
        this.bridgeRoot,
        [-60, deckY + 17.0, sz],
        [tx, deckY + 17.2, sz],
        10.8,
        28,
        0.13,
        cableMat,
        deckY + 0.1
      );
      this._addSuspensionCable(
        this.bridgeRoot,
        [tx, deckY + 17.2, sz],
        [44, deckY + 2.0, sz],
        1.4,
        10,
        0.12,
        cableMat,
        deckY + 0.1
      );
      // 橋底雙側水平拋物線「峽谷抗風穩定索」
      this._addSuspensionCable(
        this.bridgeRoot,
        [-36, deckY - 1.5, sz * 3.8],
        [36, deckY - 1.5, sz * 3.8],
        -2.2,
        16,
        0.07,
        cableMat,
        null
      );
    }

    // 太魯閣峽谷飄動立體雲霧山嵐團
    const clouds = [];
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.28,
      roughness: 1
    });
    for (let c = 0; c < 10; c++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(6 + (c % 3) * 3, 12, 10), cloudMat);
      puff.scale.set(1.8, 0.55, 1.2);
      puff.position.set((c - 4.5) * 9, 4 + (c % 4) * 5, -55 + c * 12);
      this.bridgeRoot.add(puff);
      clouds.push(puff);
    }

    this.customUpdaters.push((elapsed, dt) => {
      cloudMat.opacity = this.specialActive ? 0.62 : 0.22;
      clouds.forEach((puff, idx) => {
        puff.position.z += (this.specialActive ? 5.5 : 1.8) * dt;
        puff.position.x += Math.sin(elapsed * 0.5 + idx) * 0.03;
        if (puff.position.z > 65) puff.position.z = -65;
      });
    });
  }

  /* ==========================================================================
   * 第 10 站：大鵬灣跨海大橋（風帆造型單塔＋全臺唯一 75° 油壓動態開啟橋面＋高桅帆船入港）
   * ========================================================================== */
  _buildDapeng() {
    this.waterMat.color.setHex(0x0284c7);
    this.waterAmplitude = 0.34;

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 });
    const blueCableMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.5 });
    const steelLeafMat = new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.35, metalness: 0.45 });
    const roadMat = new THREE.MeshStandardMaterial({ map: getProceduralTexture('road'), roughness: 0.8 });

    const deckY = 9.6;

    // 左段固定斜張主橋面（x = -92 至 x = 14）與右段固定引橋（x = 36 至 x = 92），中間 x = 14..36 為 22m 活動開啟航道！
    const leftDeck = new THREE.Mesh(new THREE.BoxGeometry(106, 1.35, 11.2), whiteMat);
    leftDeck.position.set(-39, deckY - 0.68, 0);
    leftDeck.castShadow = true;
    const leftRoad = new THREE.Mesh(new THREE.BoxGeometry(106, 0.12, 9.6), roadMat);
    leftRoad.position.set(-39, deckY + 0.02, 0);

    const rightDeck = new THREE.Mesh(new THREE.BoxGeometry(56, 1.35, 11.2), whiteMat);
    rightDeck.position.set(64, deckY - 0.68, 0);
    rightDeck.castShadow = true;
    const rightRoad = new THREE.Mesh(new THREE.BoxGeometry(56, 0.12, 9.6), roadMat);
    rightRoad.position.set(64, deckY + 0.02, 0);
    this.bridgeRoot.add(leftDeck, leftRoad, rightDeck, rightRoad);

    // 支承橋墩與油壓機房大基座（x = 14 為開橋旋轉樞紐機房墩）
    for (const px of [-68, -42, 14, 36, 64]) {
      const w = px === 14 ? 4.8 : 2.2;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(w, deckY - 0.5, 11.4), whiteMat);
      pier.position.set(px, (deckY - 1.2) / 2, 0);
      this.bridgeRoot.add(pier);
    }

    // 【全臺唯一】20 公尺油壓活動開啟鋼橋面（樞紐設於 x = 14, y = deckY - 0.4）
    const basculePivot = new THREE.Group();
    basculePivot.position.set(14, deckY - 0.4, 0);

    const movableLeaf = new THREE.Mesh(new THREE.BoxGeometry(22, 1.15, 11.0), steelLeafMat);
    movableLeaf.position.set(11, -0.2, 0);
    movableLeaf.castShadow = true;
    const leafRoad = new THREE.Mesh(new THREE.BoxGeometry(21.8, 0.12, 9.5), roadMat);
    leafRoad.position.set(11, 0.42, 0);
    basculePivot.add(movableLeaf, leafRoad);

    basculePivot.userData = {
      interactType: 'inspect',
      title: '大鵬灣 20 公尺油壓活動開啟鋼橋面（仰角 0°–75°）',
      category: '全臺灣唯一活動開啟式跨海大橋機構',
      detail: '配備雙組高推力油壓推進缸與抗震閉鎖卡榫，可於兩分鐘內平穩仰起 75 度，讓高桅杆大型帆船無淨空限制進出潟湖。'
    };
    this.bridgeRoot.add(basculePivot);

    // 雙側油壓伸縮推進活塞桿視覺機構
    const pistons = [];
    const pistonMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.25 });
    for (const sz of [-4.6, 4.6]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 8, 10), pistonMat);
      rod.position.set(16.5, 5.2, sz);
      this.bridgeRoot.add(rod);
      pistons.push(rod);
    }

    // 開橋兩端自動升降紅白交通管制柵欄與閃爍警示紅燈
    const gates = [];
    const warnBulbs = [];
    const gateMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    for (const [gx, gz, side] of [[11, 4.6, 1], [39, -4.6, -1]]) {
      const gPivot = new THREE.Group();
      gPivot.position.set(gx, deckY + 1.0, gz);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 8.6), gateMat);
      bar.position.set(0, 0, -side * 4.2);
      // 初設為垂直舉起（通行狀態 rotation.x = side * Math.PI/2）
      gPivot.rotation.x = side * (Math.PI / 2);
      gPivot.userData = { side };
      gPivot.add(bar);

      const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, 0.45), whiteMat);
      post.position.set(gx, deckY + 0.7, gz);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0x450a0a })
      );
      bulb.position.set(gx, deckY + 1.55, gz);
      this.bridgeRoot.add(post, gPivot, bulb);
      gates.push(gPivot);
      warnBulbs.push(bulb);
    }

    // 71 公尺「風帆造型 A 字單橋塔」（位於 x = -14）：正面呈 A 字、側面展開白色優美風帆弧翼
    const tx = -14;
    const sailTower = new THREE.Group();
    sailTower.position.x = tx;

    for (const sz of [-1, 1]) {
      const legCurve = new THREE.LineCurve3(
        new THREE.Vector3(0, 0, sz * 6.4),
        new THREE.Vector3(0, deckY + 29, 0)
      );
      const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 10, 1.15, 10, false), whiteMat);
      leg.castShadow = true;
      sailTower.add(leg);
    }
    // 風帆弧形側翼板
    const sailShape = new THREE.Shape();
    sailShape.moveTo(0, deckY + 3);
    sailShape.quadraticCurveTo(6.2, deckY + 15, 0, deckY + 31);
    sailShape.lineTo(-1.2, deckY + 31);
    sailShape.lineTo(-1.2, deckY + 3);
    sailShape.closePath();
    const sailWing = new THREE.Mesh(
      new THREE.ExtrudeGeometry(sailShape, { depth: 0.5, bevelEnabled: false }),
      whiteMat
    );
    sailWing.position.z = -0.25;
    sailTower.add(sailWing);

    // 每日一色彩虹霓虹光雕燈
    this._addNightLamp(sailTower, [0, deckY + 24, 0], 0x818cf8, 42, true);
    sailTower.userData = {
      interactType: 'inspect',
      title: '71 公尺「揚帆啟航」A 字風帆單橋塔',
      category: '臺灣第一座可開啟式橋梁地標',
      detail: '側面看宛如飽滿揚起的白色船帆，正面則呈穩固抗風的 A 字結構，入夜後每日變換紅橙黃綠藍靛紫七彩霓虹光雕。'
    };
    this.bridgeRoot.add(sailTower);

    // 藍色系斜張鋼索群（拉起左側固定斜張跨段）
    for (let i = 1; i <= 7; i++) {
      const ay = deckY + 12 + i * 2.4;
      this._addCable(this.bridgeRoot, [tx, ay, 0], [tx + 3.2 * i, deckY + 0.3, 0], 0.085, blueCableMat);
      this._addCable(this.bridgeRoot, [tx, ay, 0], [tx - 4.8 * i, deckY + 0.3, 0], 0.085, blueCableMat);
    }

    // 大鵬灣潟湖出海口兩岸半島與遠方海平面上的「小琉球」島嶼輪廓
    this._addLandMass(-110, 0, 42, 10.6, 95, 0x4d7c0f);
    this._addLandMass(110, 0, 42, 10.6, 95, 0x3f6212);

    const xiaoliuqiu = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 34, 6.5, 18),
      new THREE.MeshStandardMaterial({ color: 0x1e3a3a, roughness: 0.95 })
    );
    xiaoliuqiu.position.set(35, 1.5, -175);
    xiaoliuqiu.scale.set(1.6, 1, 0.65);
    xiaoliuqiu.userData = {
      interactType: 'inspect',
      title: '遠眺珊瑚礁離島「小琉球（琉球嶼）」',
      category: '屏東東港外海地理景觀',
      detail: '天氣晴朗時自大鵬灣跨海大橋向西南海面遠眺，即可清晰望見全臺唯一珊瑚礁島嶼小琉球的平緩島影。'
    };
    this.bridgeRoot.add(xiaoliuqiu);

    // 橋面車流（當開橋啟動時會自動在柵欄前安全停等！）
    this._spawnStandardTraffic(deckY + 0.08, -88, 88, 2.2, 4, ['car', 'bus']);

    // 高桅杆重型帆船隊（穿過 x = 25 的開啟航道進入大鵬灣潟湖！）
    const sailboats = [];
    for (let s = 0; s < 3; s++) {
      const boat = createVessel('sailboat', [0x0284c7, 0xf43f5e, 0x10b981][s]);
      boat.position.set(25 + (s - 1) * 3.2, 0, 34 + s * 28);
      boat.rotation.y = Math.PI / 2;
      this.bridgeRoot.add(boat);
      sailboats.push(boat);
    }

    // 開橋機構、柵欄、油壓桿、車流管制與高桅帆船穿橋協同更新器
    this.customUpdaters.push((elapsed, dt) => {
      const opening = this.basculeState.targetAngle > 0.01;

      // 1. 先放下交通柵欄，閉合時最後才升起柵欄
      const targetGate = opening ? 1 : this.basculeState.currentAngle < 0.04 ? 0 : 1;
      this.basculeState.gateAngle = THREE.MathUtils.lerp(this.basculeState.gateAngle, targetGate, dt * 3.5);
      gates.forEach((g) => {
        const s = g.userData.side;
        g.rotation.x = s * (Math.PI / 2) * (1 - this.basculeState.gateAngle);
      });

      // 警示紅燈閃爍
      const flash = (opening || this.basculeState.currentAngle > 0.03) && Math.sin(elapsed * 12) > 0;
      warnBulbs.forEach((b) => b.material.color.setHex(flash ? 0xff2222 : 0x450a0a));

      // 2. 柵欄放下超過七成後，油壓缸平穩舉起 20m 活動橋面至 75 度
      if (!opening || this.basculeState.gateAngle > 0.7) {
        this.basculeState.currentAngle = THREE.MathUtils.lerp(
          this.basculeState.currentAngle,
          this.basculeState.targetAngle,
          dt * 1.15
        );
      }
      basculePivot.rotation.z = this.basculeState.currentAngle;

      // 油壓推進桿隨橋面仰角伸縮傾斜
      pistons.forEach((rod) => {
        const lift = Math.sin(this.basculeState.currentAngle) * 6.5;
        rod.scale.y = 1 + lift * 0.12;
        rod.position.y = 4.8 + lift * 0.45;
        rod.rotation.z = -this.basculeState.currentAngle * 0.35;
      });

      // 3. 高桅杆帆船隊：若橋面已開啟超過 45 度則穿橋入港；未開橋時在港外安全待命巡航
      const safeToPass = this.basculeState.currentAngle > THREE.MathUtils.degToRad(45);
      sailboats.forEach((boat, idx) => {
        boat.rotation.z = Math.sin(elapsed * 1.6 + idx) * 0.04;
        if (safeToPass) {
          boat.position.z -= 11.5 * dt;
          if (boat.position.z < -95) boat.position.z = 95;
        } else {
          // 若未開橋且帆船位於橋前（z > 16），停在橋外海面待命
          if (boat.position.z > 20 || boat.position.z < -14) {
            boat.position.z -= 3.5 * dt;
            if (boat.position.z < 22 && boat.position.z > 14) boat.position.z = 22 + idx * 14;
            if (boat.position.z < -95) boat.position.z = 85;
          }
        }
      });

      // 夜間七彩霓虹光雕自動幻彩
      if (this.timeOfDay === 'night' || this.specialActive) {
        this.nightLights.forEach((pl) => {
          pl.color.setHSL((elapsed * 0.08) % 1, 0.85, 0.6);
        });
      }
    });
  }

  /* ==========================================================================
   * GSAP 鏡頭平滑飛行、一鍵回到全景、人物聚焦與投影座標計算
   * ========================================================================== */
  flyTo(pos, target, duration = 1.6, onComplete = null) {
    if (this._gsapTween) {
      this._gsapTween.kill();
      this._gsapTween = null;
    }

    const gsapRef = window.gsap;
    if (!gsapRef) {
      this.camera.position.set(...pos);
      this.controls.target.set(...target);
      this.controls.update();
      if (onComplete) onComplete();
      return;
    }

    const state = {
      cx: this.camera.position.x,
      cy: this.camera.position.y,
      cz: this.camera.position.z,
      tx: this.controls.target.x,
      ty: this.controls.target.y,
      tz: this.controls.target.z
    };

    this._gsapTween = gsapRef.to(state, {
      cx: pos[0],
      cy: pos[1],
      cz: pos[2],
      tx: target[0],
      ty: target[1],
      tz: target[2],
      duration,
      ease: 'power2.inOut',
      onUpdate: () => {
        this.camera.position.set(state.cx, state.cy, state.cz);
        this.controls.target.set(state.tx, state.ty, state.tz);
        this.controls.update();
      },
      onComplete: () => {
        this._gsapTween = null;
        if (onComplete) onComplete();
      }
    });
  }

  resetToPanorama(duration = 1.3) {
    if (!this.currentBridge) return;
    const { pos, target } = this.currentBridge.panoramaCam;
    this.flyTo(pos, target, duration);
  }

  focusOnNPC(npcId) {
    const npcGroup = this.npcs.find((n) => n.userData.npcData.id === npcId);
    if (!npcGroup) return null;

    // 觸發人物熱情揮手致意動畫
    npcGroup.userData.waveTimer = 4.2;

    const p = npcGroup.position;
    const zOffset = p.z >= 0 ? 7.5 : -7.5;
    const xOffset = p.x >= 0 ? -4.5 : 4.5;
    // 讓人物面向鏡頭方向
    npcGroup.lookAt(p.x + xOffset, p.y, p.z + zOffset);

    this.flyTo(
      [p.x + xOffset, p.y + 3.2, p.z + zOffset],
      [p.x, p.y + 1.35, p.z],
      1.35
    );
    return npcGroup.userData.npcData;
  }

  getProjectedNPCLabels() {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return [];

    const proj = new THREE.Vector3();
    return this.npcs.map((npcGroup) => {
      proj.copy(npcGroup.position);
      proj.y += 2.35;
      proj.project(this.camera);
      const visible = proj.z < 1 && proj.x >= -1.05 && proj.x <= 1.05 && proj.y >= -1.05 && proj.y <= 1.05;
      const x = (proj.x * 0.5 + 0.5) * rect.width;
      const y = (-proj.y * 0.5 + 0.5) * rect.height;
      return {
        id: npcGroup.userData.npcData.id,
        name: npcGroup.userData.npcData.name,
        role: npcGroup.userData.npcData.role,
        x,
        y,
        visible
      };
    });
  }

  /* ==========================================================================
   * 滑鼠與觸控點擊拾取（Raycasting 人物對話與建築載具檢測）與視窗 RWD 自適應
   * ========================================================================== */
  _bindEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const hit = this._raycastAt(e.clientX, e.clientY) || this.ambient?.pick(this.raycaster);
      dom.style.cursor = hit ? 'pointer' : 'grab';
    });

    dom.addEventListener('pointerup', (e) => {
      const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moveDist > 7) return; // 區分拖曳旋轉與單純點擊

      const hit = this._raycastAt(e.clientX, e.clientY);
      const person = this.ambient?.pick(this.raycaster);
      if (person && (!hit || hit.interactType !== 'npc')) {
        this.ambient.talkTo(person);
        return;
      }
      if (!hit) return;

      if (hit.interactType === 'npc' && this.callbacks.onSelectNPC) {
        this.focusOnNPC(hit.npcData.id);
        this.callbacks.onSelectNPC(hit.npcData);
      } else if (hit.interactType === 'inspect' && this.callbacks.onInspectObject) {
        this.callbacks.onInspectObject(hit);
      }
    });

    window.addEventListener('resize', () => this.resize());
  }

  _raycastAt(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets = this.atmosphere ? [...this.bridgeRoot.children, this.atmosphere.birdGroup] : this.bridgeRoot.children;
    const intersects = this.raycaster.intersectObjects(targets, true);

    for (const hit of intersects) {
      let curr = hit.object;
      while (curr && curr !== this.bridgeRoot && curr !== this.scene) {
        if (curr.userData && curr.userData.interactType) {
          return curr.userData;
        }
        curr = curr.parent;
      }
    }
    return null;
  }

  /* 拍照：立即渲染一幀並輸出 PNG */
  captureScreenshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /* ==========================================================================
   * 主動畫更新迴圈（波浪、車流、船舶搖擺、風機旋轉、NPC 揮手與專屬機關）
   * ========================================================================== */
  _animate() {
    requestAnimationFrame(() => this._animate());
    if (this.isPaused) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 1. 動態海浪／溪流頂點波紋更新
    if (this.waterMesh.visible) {
      const posAttr = this.waterGeo.attributes.position;
      const amp = this.waterAmplitude * (this.specialActive && this.currentBridge?.id === 'penghu' ? 1.65 : 1);
      for (let i = 0; i < posAttr.count; i++) {
        const x = this.waterBaseXZ[i * 2];
        const z = this.waterBaseXZ[i * 2 + 1];
        const wave =
          Math.sin(x * 0.075 + elapsed * 1.6) * amp * 0.6 +
          Math.cos(z * 0.09 + elapsed * 1.35) * amp * 0.45;
        posAttr.setY(i, wave);
      }
      posAttr.needsUpdate = true;
      this.waterGeo.computeVertexNormals();
    }

    // 2. 橋面雙向車流運動（含大鵬灣開橋時柵欄前自動安全停等邏輯！）
    const isDapengBlocked =
      this.currentBridge?.id === 'dapeng' &&
      (this.basculeState.gateAngle > 0.15 || this.basculeState.currentAngle > 0.02);

    const speedBoost =
      this.specialActive && this.currentBridge?.id === 'gaoping' ? 1.75 : 1.0;

    for (const v of this.vehicles) {
      const ud = v.userData;
      if (isDapengBlocked) {
        // 大鵬灣活動橋段位於 x = 11 .. 39，讓靠近柵欄的車輛停等，已過橋的繼續駛離
        if (ud.dir > 0 && v.position.x > 3 && v.position.x < 10.5) continue;
        if (ud.dir < 0 && v.position.x < 47 && v.position.x > 39.5) continue;
        // 避免開橋瞬間仍在活動葉片上的車懸空，快速移至安全側
        if (v.position.x >= 10.5 && v.position.x <= 39.5) {
          v.position.x = ud.dir > 0 ? 41 : 9;
        }
      }

      const mult = ud.isAmbulance && this.specialActive ? 1.65 : speedBoost;
      v.position.x += ud.dir * ud.speed * mult * dt;
      if (ud.dir > 0 && v.position.x > ud.maxX) v.position.x = ud.minX;
      if (ud.dir < 0 && v.position.x < ud.minX) v.position.x = ud.maxX;
    }

    // 3. 船舶航行與波浪流體俯仰搖擺（Pitch & Roll）
    const boatBoost =
      this.specialActive && (this.currentBridge?.id === 'nanfangao' || this.currentBridge?.id === 'penghu')
        ? 1.75
        : 1.0;
    for (const ship of this.vessels) {
      const ud = ship.userData;
      if (ud.vz) {
        ship.position.z += ud.vz * boatBoost * dt;
        if (ud.vz > 0 && ship.position.z > ud.maxZ) ship.position.z = ud.minZ;
        if (ud.vz < 0 && ship.position.z < ud.minZ) ship.position.z = ud.maxZ;
      }
      ship.position.y = Math.sin(elapsed * 1.8 + ship.position.x) * 0.16;
      ship.rotation.z = Math.sin(elapsed * 1.4 + ship.position.z * 0.1) * 0.045;
    }

    // 4. 風力發電機葉片旋轉
    const windRot = this.specialActive ? 2.8 : 1.35;
    for (const wt of this.turbines) {
      if (wt.userData.rotor) {
        wt.userData.rotor.rotation.x += windRot * dt;
      }
    }

    // 5. 可互動 3D 人物呼吸微動、腳底互動光環脈衝與揮手致意動畫
    for (const npc of this.npcs) {
      const ud = npc.userData;
      const phase = elapsed * 2.2 + ud.phaseOffset;
      ud.bodyRoot.position.y = Math.abs(Math.sin(phase * 0.7)) * 0.035;
      const ringScale = 1 + Math.sin(phase * 1.4) * 0.12;
      ud.ring.scale.set(ringScale, ringScale, 1);

      if (ud.waveTimer > 0) {
        ud.waveTimer -= dt;
        ud.rightArmPivot.rotation.z = 2.45 + Math.sin(elapsed * 11) * 0.38;
      } else {
        // 平時偶爾輕微擺手示意可互動
        ud.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
          ud.rightArmPivot.rotation.z,
          0.12 + Math.sin(phase * 0.5) * 0.08,
          dt * 5
        );
      }
    }

    // 6. 各橋專屬自訂動畫更新器
    for (const fn of this.customUpdaters) {
      fn(elapsed, dt);
    }

    this.atmosphere?.update(elapsed, dt);
    this.ambient?.update(elapsed, dt);

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.frameCount = (this.frameCount || 0) + 1;

    if (this.callbacks.onFrame) {
      this.callbacks.onFrame(elapsed, dt, this);
    }
  }
}
