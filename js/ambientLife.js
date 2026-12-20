/**
 * 橋上生活人群系統（v2.0 優化新增）
 * 在各橋人行道上生成會走路、騎單車的旅客、居民、慢跑者與學生：
 * - 程序化步行動畫（雙腿交錯擺動、手臂反向擺盪、身體上下起伏），單車輪圈實際轉動
 * - 點擊任何路人：停下腳步、轉身面向鏡頭揮手，頭頂冒出對話泡泡，說出與該橋相關的心得
 */

import * as THREE from 'three';

/* 各橋人行動線（y：步道高度、z：步道中心線、x 範圍、是否允許單車） */
const WALKWAYS = {
  kinmen: { y: 9.6, lanes: [5.2, -5.2], minX: -88, maxX: 88, walkers: 9, bikes: 3 },
  danjiang: { y: 10.6, lanes: [5.8, -5.8], minX: -86, maxX: 86, walkers: 9, bikes: 3 },
  xiluo: { y: 9.2, lanes: [3.8, -3.6], minX: -84, maxX: 84, walkers: 8, bikes: 3 },
  gaoping: { y: 10.6, lanes: [6.2, -6.2], minX: -40, maxX: 40, walkers: 3, bikes: 0 },
  penghu: { y: 8.8, lanes: [4.4, -4.4], minX: -86, maxX: 86, walkers: 8, bikes: 3 },
  nanfangao: { y: 13, lanes: [4.4, -4.4], minX: -70, maxX: 70, walkers: 8, bikes: 2 },
  daxi: { y: 9, lanes: [2.6, 0.9, -0.9, -2.6], minX: -46, maxX: 46, walkers: 14, bikes: 0 },
  longteng: { y: 1.8, lanes: [12.5, 14.5], minX: -6, maxX: 34, walkers: 6, bikes: 0 },
  shanyue: { y: 18.2, lanes: [0.55, -0.55], minX: -30, maxX: 32, walkers: 8, bikes: 0 },
  dapeng: { y: 10.6, lanes: [5.2, -5.0], minX: -84, maxX: 4, walkers: 6, bikes: 2 }
};

/* 路人角色與通用台詞（{name} 會替換為橋名） */
const PERSONAS = [
  { role: '自由行旅客', shirt: 0xf97316, lines: ['第一次來{name}，比照片上還要壯觀！', '我已經拍了兩百張照片了，每個角度都好美。'] },
  { role: '在地阿嬤', shirt: 0xbe185d, lines: ['我每天傍晚都來{name}散步，看著它從無到有。', '少年仔，記得多喝水，這裡風很大喔！'] },
  { role: '慢跑愛好者', shirt: 0x22c55e, lines: ['在{name}上晨跑，迎著風超級舒服！', '來回一趟剛好是我的熱身距離。'] },
  { role: '高中生', shirt: 0x2563eb, lines: ['地理課剛好教到這裡，今天來實地考察！', '老師說要觀察橋型結構，我在畫素描。'] },
  { role: '外國背包客', shirt: 0xeab308, lines: ['Amazing bridge! 臺灣的橋真的很有特色。', 'I love Taiwan! 下一站要去夜市吃小吃。'] },
  { role: '橋樑攝影迷', shirt: 0x7c3aed, lines: ['等一下的夕陽是{name}最美的時刻。', '我專門收集臺灣各地名橋的照片。'] },
  { role: '退休工程師', shirt: 0x475569, lines: ['看這伸縮縫與支承設計，細節做得很扎實。', '一座好橋要兼顧耐久、安全與美感。'] },
  { role: '帶小孩的爸爸', shirt: 0x0891b2, lines: ['帶孩子來看橋，順便教他認識家鄉。', '小朋友最喜歡數橋下經過的船和車！'] }
];

const SKIN = [0xf1c6a5, 0xe0ac86, 0xc68e6a, 0xf5d0b5];
const PANTS = [0x1e293b, 0x334155, 0x1d4ed8, 0x78350f, 0x0f172a];

function makeWalker(persona, isChild = false) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[Math.floor(Math.random() * SKIN.length)], roughness: 0.65 });
  const shirt = new THREE.MeshStandardMaterial({ color: persona.shirt, roughness: 0.6 });
  const pants = new THREE.MeshStandardMaterial({ color: PANTS[Math.floor(Math.random() * PANTS.length)], roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 });

  const legGeo = new THREE.CapsuleGeometry(0.095, 0.5, 4, 8);
  const legs = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.12 * s, 0.78, 0);
    const leg = new THREE.Mesh(legGeo, pants);
    leg.position.y = -0.36;
    leg.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.26), dark);
    shoe.position.set(0, -0.73, 0.05);
    pivot.add(leg, shoe);
    body.add(pivot);
    legs.push(pivot);
  }
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.46, 6, 10), shirt);
  torso.position.y = 1.12;
  torso.castShadow = true;
  body.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), skin);
  head.position.y = 1.62;
  body.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), dark);
  hair.position.y = 1.64;
  body.add(hair);

  const arms = [];
  const armGeo = new THREE.CapsuleGeometry(0.065, 0.42, 4, 8);
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.29 * s, 1.36, 0);
    const arm = new THREE.Mesh(armGeo, shirt);
    arm.position.y = -0.24;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), skin);
    hand.position.y = -0.5;
    pivot.add(arm, hand);
    body.add(pivot);
    arms.push(pivot);
  }

  // 隨機配件：遮陽傘、後背包、相機
  const acc = Math.random();
  if (acc < 0.22) {
    const umb = new THREE.Group();
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(0.62, 0.28, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: [0xf472b6, 0x60a5fa, 0xfacc15][Math.floor(Math.random() * 3)], side: THREE.DoubleSide, roughness: 0.6 })
    );
    canopy.position.y = 0.62;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6), dark);
    pole.position.y = 0.3;
    umb.add(canopy, pole);
    umb.position.set(0, -0.48, 0.05);
    arms[0].add(umb);
    arms[0].userData.holding = true;
  } else if (acc < 0.5) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.18), new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.7 }));
    pack.position.set(0, 1.18, -0.24);
    body.add(pack);
  } else if (acc < 0.65) {
    const cam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.09), dark);
    cam.position.set(0, 1.0, 0.22);
    body.add(cam);
  }

  if (isChild) root.scale.setScalar(0.62);
  root.userData = { legs, arms, body, kind: 'walker' };
  return root;
}

function makeCyclist(persona) {
  const root = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: [0xef4444, 0x22d3ee, 0xfacc15][Math.floor(Math.random() * 3)], metalness: 0.5, roughness: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.8 });
  const wheels = [];
  for (const x of [-0.55, 0.55]) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 20), tireMat);
    w.add(tire);
    // 輻條：轉動時清楚可見
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.015, 0.015), frameMat);
      sp.rotation.z = (i * Math.PI) / 4;
      w.add(sp);
    }
    w.position.set(x, 0.38, 0);
    root.add(w);
    wheels.push(w);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.05), frameMat);
  bar.position.set(0, 0.72, 0);
  bar.rotation.z = 0.08;
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), frameMat);
  post.position.set(-0.18, 0.62, 0);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.5), frameMat);
  handle.position.set(0.5, 0.98, 0);
  root.add(bar, post, handle);

  const rider = makeWalker(persona);
  rider.position.set(-0.12, 0.2, 0);
  rider.rotation.y = Math.PI / 2;
  rider.userData.legs.forEach((l) => (l.rotation.x = -1.1));
  rider.userData.arms.forEach((a) => (a.rotation.x = -1.2));
  rider.userData.body.rotation.x = 0.35;
  root.add(rider);
  root.userData = { wheels, rider, kind: 'bike' };
  return root;
}

export class AmbientLifeSystem {
  constructor(engine, callbacks = {}) {
    this.engine = engine;
    this.callbacks = callbacks; // { onTalk(person) }
    this.people = [];
    this.group = new THREE.Group();
    engine.scene.add(this.group);
    this.bubble = document.createElement('div');
    this.bubble.className = 'person-bubble hidden';
    document.body.appendChild(this.bubble);
    this.talking = null;
    this._v = new THREE.Vector3();
  }

  setBridge(bridge) {
    for (const p of this.people) this.group.remove(p);
    this.people = [];
    this._hideBubble();
    this.bridge = bridge;
    const cfg = WALKWAYS[bridge?.id];
    if (!cfg) return;

    const total = cfg.walkers + cfg.bikes;
    for (let i = 0; i < total; i++) {
      const isBike = i >= cfg.walkers;
      const persona = PERSONAS[(i * 3 + bridge.order.charCodeAt(1)) % PERSONAS.length];
      const isChild = !isBike && Math.random() < 0.15;
      const obj = isBike ? makeCyclist(persona) : makeWalker(persona, isChild);
      const lane = cfg.lanes[i % cfg.lanes.length];
      const dir = Math.random() < 0.5 ? 1 : -1;
      const x = cfg.minX + Math.random() * (cfg.maxX - cfg.minX);
      obj.position.set(x, cfg.y, lane + (Math.random() - 0.5) * 0.5);
      const line = persona.lines[Math.floor(Math.random() * persona.lines.length)].replaceAll('{name}', bridge.name);
      Object.assign(obj.userData, {
        interactType: 'inspect',
        isPerson: true,
        category: isBike ? '橋上單車騎士' : '橋上往來行人',
        title: isChild ? '跟著家人出遊的小朋友' : persona.role,
        detail: isChild ? `我長大也要蓋一座像${bridge.name}一樣厲害的橋！` : line,
        dir,
        speed: isBike ? 3.6 + Math.random() * 1.6 : 1.0 + Math.random() * 0.6,
        minX: cfg.minX,
        maxX: cfg.maxX,
        phase: Math.random() * 10,
        pause: 0
      });
      obj.rotation.y = dir > 0 ? (isBike ? 0 : Math.PI / 2) : isBike ? Math.PI : -Math.PI / 2;
      // 透明擴大點擊碰撞體（手機手指也容易點中）
      const hitBox = new THREE.Mesh(
        new THREE.CylinderGeometry(isBike ? 1.0 : 0.7, isBike ? 1.0 : 0.7, 2.2, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.y = 1.1;
      obj.add(hitBox);
      // 讓子網格點擊時回傳到人物根節點
      obj.traverse((c) => {
        if (c.isMesh) c.userData.personRoot = obj;
      });
      this.group.add(obj);
      this.people.push(obj);
    }
  }

  /* 由場景引擎的 raycast 呼叫：回傳是否命中路人 */
  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.people, true);
    if (!hits.length) return null;
    const root = hits[0].object.userData.personRoot;
    return root || null;
  }

  talkTo(person) {
    const u = person.userData;
    u.pause = 5;
    this.talking = person;
    // 轉身面向鏡頭
    const cam = this.engine.camera.position;
    person.userData.savedRot = person.rotation.y;
    person.rotation.y = Math.atan2(cam.x - person.position.x, cam.z - person.position.z);
    this.bubble.innerHTML = `<b>${u.title}</b>${u.detail}`;
    this.bubble.classList.remove('hidden');
    if (this.callbacks.onTalk) this.callbacks.onTalk(u);
  }

  _hideBubble() {
    this.bubble.classList.add('hidden');
    this.talking = null;
  }

  update(elapsed, dt) {
    const blockedDapeng =
      this.bridge?.id === 'dapeng' && (this.engine.basculeState?.currentAngle || 0) > 0.02;
    for (const p of this.people) {
      const u = p.userData;
      if (u.pause > 0) {
        u.pause -= dt;
        // 停下揮手
        if (u.kind === 'walker') {
          u.legs.forEach((l) => (l.rotation.x *= 0.85));
          u.arms[1].rotation.x = -2.6 + Math.sin(elapsed * 10) * 0.35;
          u.arms[1].rotation.z = 0.3;
        }
        if (u.pause <= 0) {
          p.rotation.y = u.savedRot ?? p.rotation.y;
          if (u.kind === 'walker') u.arms[1].rotation.z = 0;
          if (this.talking === p) this._hideBubble();
        }
        continue;
      }
      const sp = u.speed * (blockedDapeng ? 0.4 : 1);
      p.position.x += u.dir * sp * dt;
      if (p.position.x > u.maxX || p.position.x < u.minX) {
        u.dir *= -1;
        p.position.x = THREE.MathUtils.clamp(p.position.x, u.minX, u.maxX);
        p.rotation.y += Math.PI;
      }
      if (u.kind === 'walker') {
        const t = elapsed * sp * 4.2 + u.phase;
        const swing = Math.sin(t) * 0.55;
        u.legs[0].rotation.x = swing;
        u.legs[1].rotation.x = -swing;
        if (!u.arms[0].userData.holding) u.arms[0].rotation.x = -swing * 0.8;
        u.arms[1].rotation.x = swing * 0.8;
        u.body.position.y = Math.abs(Math.cos(t)) * 0.04;
      } else {
        u.wheels.forEach((w) => (w.rotation.z -= (sp / 0.34) * dt));
        const t = elapsed * sp * 2 + u.phase;
        const legs = u.rider.userData.legs;
        legs[0].rotation.x = -1.1 + Math.sin(t) * 0.45;
        legs[1].rotation.x = -1.1 - Math.sin(t) * 0.45;
      }
    }

    // 對話泡泡跟隨人物頭頂
    if (this.talking) {
      const rect = this.engine.renderer.domElement.getBoundingClientRect();
      this._v.copy(this.talking.position);
      this._v.y += 2.3 * this.talking.scale.y;
      this._v.project(this.engine.camera);
      if (this._v.z > 1) {
        this.bubble.style.opacity = '0';
      } else {
        this.bubble.style.opacity = '1';
        this.bubble.style.left = `${((this._v.x * 0.5 + 0.5) * rect.width).toFixed(1)}px`;
        this.bubble.style.top = `${((-this._v.y * 0.5 + 0.5) * rect.height).toFixed(1)}px`;
      }
    }
  }
}
