/**
 * 擬真大氣環境系統（v2.0 優化新增）
 * - Three.js Sky 物理大氣散射天空（Rayleigh / Mie 散射）＋日夜三時段太陽仰角
 * - PMREM 環境貼圖：讓水面、鋼索、橋塔金屬反射真實天空
 * - 延伸至地平線的遠洋水面、程序化體積感雲層（隨時段變色、緩慢飄移）
 * - 依各橋生態設計的鳥群（金門鸕鷀、澎湖燕鷗、太魯閣小雨燕…），可點擊查看生態解說
 */

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

/* 各橋代表性鳥類（生態解說） */
const BIRD_PROFILES = {
  kinmen: { name: '鸕鷀', color: 0x1f2937, size: 1.25, speed: 0.22, count: 16, detail: '金門是東亞重要的鸕鷀度冬地，每年秋冬上萬隻鸕鷀自北方南下，黃昏時成群飛越金烈水道返回慈湖棲地，形成「鸕鷀歸巢」奇景。' },
  danjiang: { name: '小白鷺', color: 0xf8fafc, size: 1.0, speed: 0.18, count: 12, detail: '淡水河口兩岸的挖子尾與竹圍紅樹林自然保留區，是鷺科鳥類與招潮蟹的重要棲地，常見小白鷺沿河口低空滑翔覓食。' },
  xiluo: { name: '黃頭鷺', color: 0xfefce8, size: 0.95, speed: 0.17, count: 12, detail: '濁水溪沖積平原農田廣布，黃頭鷺與小白鷺常尾隨農耕機具啄食昆蟲，是西螺田野最熟悉的風景。' },
  gaoping: { name: '大冠鷲', color: 0x44403c, size: 1.6, speed: 0.12, count: 6, detail: '高屏溪中游兩岸淺山是猛禽大冠鷲的活動範圍，晴天上午常見牠們乘著熱氣流在河谷上空盤旋並發出嘹亮叫聲。' },
  penghu: { name: '燕鷗', color: 0xf1f5f9, size: 0.95, speed: 0.26, count: 18, detail: '澎湖群島是燕鷗的重要繁殖地，每年夏季玄武岩無人島上可見紅燕鷗、蒼燕鷗等夏候鳥成群育雛，於吼門水道上空捕魚。' },
  nanfangao: { name: '黑鳶', color: 0x3f2d20, size: 1.5, speed: 0.13, count: 7, detail: '黑鳶（老鷹）常在臺灣東北角漁港上空盤旋，撿拾漁船卸貨時落下的魚雜，是港區生態健康的指標猛禽。' },
  daxi: { name: '小白鷺', color: 0xf8fafc, size: 0.95, speed: 0.17, count: 10, detail: '大漢溪河階與溪床沙洲生態豐富，晨昏時分常見小白鷺、夜鷺沿著溪谷飛越大溪橋。' },
  longteng: { name: '大冠鷲', color: 0x44403c, size: 1.6, speed: 0.11, count: 5, detail: '苗栗三義的淺山森林是大冠鷲重要棲息地，油桐花季時常可見牠們在魚藤坪溪谷上空展翅盤旋。' },
  shanyue: { name: '小雨燕', color: 0x111827, size: 0.75, speed: 0.38, count: 22, detail: '立霧溪峽谷峭壁上的岩縫是小雨燕與洋燕築巢之處，鄰近的「燕子口」便因群燕穿梭於峽谷岩壁而得名。' },
  dapeng: { name: '小白鷺', color: 0xf8fafc, size: 0.95, speed: 0.18, count: 12, detail: '大鵬灣是臺灣最大的單口潟湖，紅樹林與蚵棚孕育豐富魚蝦，吸引鷺科與燕鷗等水鳥前來覓食。' }
};

/* 三時段大氣參數 */
const SKY_PRESETS = {
  day: { exposure: 0.42, elevation: 52, azimuth: 150, turbidity: 5.5, rayleigh: 1.2, mie: 0.004, mieG: 0.78, envIntensity: 0.55, cloud: 0xffffff, cloudOpacity: 0.78, birds: 1 },
  sunset: { exposure: 0.75, elevation: 1.2, azimuth: 200, turbidity: 10, rayleigh: 3.2, mie: 0.006, mieG: 0.86, envIntensity: 0.42, cloud: 0xff9466, cloudOpacity: 0.8, birds: 1 },
  night: { exposure: 0.12, elevation: -16, azimuth: 236, turbidity: 2, rayleigh: 0.35, mie: 0.002, mieG: 0.7, envIntensity: 0.16, cloud: 0x1e293b, cloudOpacity: 0.55, birds: 0 }
};

function makeCloudTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  // 多層柔邊圓疊加出蓬鬆積雲
  for (let i = 0; i < 14; i++) {
    const x = 30 + Math.random() * 68;
    const y = 46 + Math.random() * 36;
    const r = 18 + Math.random() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBird(color, size) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.12 * size, 0.55 * size, 4, 6), mat);
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 0.35 * size, 0, 0, 0.1 * size, 0, 1.1 * size], 3)
  );
  wingGeo.computeVertexNormals();
  const lw = new THREE.Group();
  const rw = new THREE.Group();
  const lMesh = new THREE.Mesh(wingGeo, mat);
  const rMesh = new THREE.Mesh(wingGeo, mat);
  rMesh.scale.z = -1;
  lw.add(lMesh);
  rw.add(rMesh);
  g.add(lw, rw);
  // 擴大點擊範圍
  const hit = new THREE.Mesh(new THREE.SphereGeometry(1.4 * size, 6, 6), new THREE.MeshBasicMaterial({ visible: false }));
  g.add(hit);
  g.userData.wings = [lw, rw];
  return g;
}

export class AtmosphereSystem {
  constructor(engine) {
    this.engine = engine;
    this.scene = engine.scene;
    this.renderer = engine.renderer;
    this.mode = 'day';
    this.birds = [];
    this.birdGroup = new THREE.Group();
    this.scene.add(this.birdGroup);

    this._initSky();
    this._initOcean();
    this._initClouds();
    this.setTime('day', true);
  }

  _initSky() {
    this.sky = new Sky();
    this.sky.scale.setScalar(820);
    this.scene.add(this.sky);
    this.sun = new THREE.Vector3();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(10);
    this.envScene.add(this.envSky);
    this.envRT = null;
    // 為天空加入亮度係數，避免 ACES 色調映射下天空過曝泛白
    for (const sky of [this.sky, this.envSky]) {
      const m = sky.material;
      m.uniforms.skyExposure = { value: 0.5 };
      m.fragmentShader = m.fragmentShader
        .replace('uniform vec3 up;', 'uniform vec3 up;\n\t\tuniform float skyExposure;')
        .replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * skyExposure, 1.0 );');
      m.needsUpdate = true;
    }
  }

  /* 延伸至地平線的遠洋／遠景平面，填補原本水面邊界 */
  _initOcean() {
    const w = this.engine.waterMesh;
    this.farOcean = new THREE.Mesh(
      new THREE.CircleGeometry(860, 48),
      new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.18, metalness: 0.4 })
    );
    this.farOcean.rotation.x = -Math.PI / 2;
    this.farOcean.position.y = -0.55;
    this.farOcean.receiveShadow = false;
    this.scene.add(this.farOcean);

    // 優化主水面材質：低粗糙度＋環境反射，呈現波光粼粼的鏡面效果
    const m = this.engine.waterMat;
    m.roughness = 0.1;
    m.metalness = 0.35;
    m.envMapIntensity = 1.15;
    m.transparent = true;
    m.opacity = 0.94;
    m.needsUpdate = true;
    this.mainWater = w;
  }

  _initClouds() {
    this.cloudGroup = new THREE.Group();
    const tex = makeCloudTexture();
    this.cloudMats = [];
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8, fog: false });
      this.cloudMats.push(mat);
      const s = new THREE.Sprite(mat);
      const ang = Math.random() * Math.PI * 2;
      const r = 260 + Math.random() * 300;
      s.position.set(Math.cos(ang) * r, 140 + Math.random() * 110, Math.sin(ang) * r);
      const sc = 70 + Math.random() * 90;
      s.scale.set(sc * 1.9, sc, 1);
      s.userData.speed = 1.2 + Math.random() * 2.2;
      this.cloudGroup.add(s);
    }
    this.scene.add(this.cloudGroup);
  }

  /* 切換時段：更新太陽位置、大氣散射參數、環境貼圖與雲色 */
  setTime(mode, instant = false) {
    this.mode = mode;
    const p = SKY_PRESETS[mode] || SKY_PRESETS.day;
    const phi = THREE.MathUtils.degToRad(90 - p.elevation);
    const theta = THREE.MathUtils.degToRad(p.azimuth);
    this.sun.setFromSphericalCoords(1, phi, theta);

    for (const sky of [this.sky, this.envSky]) {
      const u = sky.material.uniforms;
      u.turbidity.value = p.turbidity;
      u.rayleigh.value = p.rayleigh;
      u.mieCoefficient.value = p.mie;
      u.mieDirectionalG.value = p.mieG;
      u.sunPosition.value.copy(this.sun);
      u.skyExposure.value = p.exposure;
    }

    // 平行光源方向與天空太陽一致（夜晚改為月光方向）
    const sl = this.engine.sunLight;
    if (mode !== 'night') {
      const target = this.sun.clone().multiplyScalar(170);
      target.y = Math.max(target.y, 18);
      if (window.gsap && !instant) window.gsap.to(sl.position, { x: target.x, y: target.y, z: target.z, duration: 1.4 });
      else sl.position.copy(target);
    }

    // 太陽球僅在夜晚作為明月顯示（白天由大氣散射呈現真實日輪）
    if (this.engine.sunOrb) this.engine.sunOrb.visible = mode === 'night';

    // 夜間降低遠洋反射，避免地平線出現亮帶
    this.farOcean.material.envMapIntensity = mode === 'night' ? 0.08 : 1;
    this.engine.waterMat.envMapIntensity = mode === 'night' ? 0.5 : 1.15;

    // 重新產生 PMREM 環境貼圖
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(this.envScene);
    this.scene.environment = this.envRT.texture;
    if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = p.envIntensity;

    for (const m of this.cloudMats) {
      m.color.setHex(p.cloud);
      m.opacity = p.cloudOpacity;
    }
    this.birdGroup.visible = p.birds > 0;
  }

  /* 依橋樑生成在地鳥群 */
  setBridge(bridge, waterY = 0) {
    for (const b of this.birds) this.birdGroup.remove(b);
    this.birds = [];
    const prof = BIRD_PROFILES[bridge?.id] || BIRD_PROFILES.kinmen;
    const size = prof.size * 0.75;
    this.profile = prof;
    for (let i = 0; i < prof.count; i++) {
      const bird = createBird(prof.color, size);
      bird.userData = {
        ...bird.userData,
        interactType: 'inspect',
        category: '在地生態觀察',
        title: `${prof.name}｜${bridge?.name || ''}周邊鳥類`,
        detail: prof.detail,
        radius: 60 + Math.random() * 90,
        height: Math.max(waterY, 0) + 48 + Math.random() * 40,
        phase: Math.random() * Math.PI * 2,
        speed: prof.speed * (0.8 + Math.random() * 0.5),
        dir: i % 3 === 0 ? -1 : 1,
        flap: 6 + Math.random() * 4,
        cx: (Math.random() - 0.5) * 50,
        cz: (Math.random() - 0.5) * 60
      };
      // 子網格也指向同一份互動資料
      bird.traverse((c) => {
        if (c !== bird && c.isMesh) c.userData = { interactType: 'inspect', category: bird.userData.category, title: bird.userData.title, detail: bird.userData.detail };
      });
      this.birdGroup.add(bird);
      this.birds.push(bird);
    }
  }

  update(elapsed, dt) {
    // 遠洋與主水面同步高度、顏色與可見度
    const w = this.mainWater;
    this.farOcean.visible = w.visible;
    this.farOcean.position.y = w.position.y - 0.55;
    this.farOcean.material.color.copy(this.engine.waterMat.color).multiplyScalar(0.92);

    // 雲層緩慢繞行飄移
    this.cloudGroup.rotation.y += dt * 0.004;

    // 鳥群盤旋與振翅
    for (const b of this.birds) {
      const u = b.userData;
      const a = u.phase + elapsed * u.speed * u.dir;
      const x = u.cx + Math.cos(a) * u.radius;
      const z = u.cz + Math.sin(a) * u.radius * 0.7;
      const y = u.height + Math.sin(elapsed * 0.6 + u.phase) * 3;
      b.position.set(x, y, z);
      // 面向切線方向
      const tx = -Math.sin(a) * u.dir;
      const tz = Math.cos(a) * 0.7 * u.dir;
      b.rotation.y = Math.atan2(-tz, tx);
      b.rotation.z = -0.25 * u.dir;
      const flap = Math.sin(elapsed * u.flap + u.phase) * 0.7;
      u.wings[0].rotation.x = flap;
      u.wings[1].rotation.x = -flap;
    }
  }
}
