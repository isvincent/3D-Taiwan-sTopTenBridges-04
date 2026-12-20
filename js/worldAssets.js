/**
 * Three.js 程序化紋理材質、擬真可互動 3D 人物（NPC）、動態載具（車／船／列車）與特色建築資產工廠
 * 完全以純程式碼即時生成高細節 3D 幾何與 Canvas 貼圖，免外部模型下載延遲並支援 PWA 完全離線運行。
 */

import * as THREE from 'three';

/* ============================================================================
 * 1. 程序化 Canvas 貼圖快取工廠（紅磚、太魯閣大理石、柏油車道、復古石板）
 * ============================================================================ */
const textureCache = new Map();

export function getProceduralTexture(type) {
  if (textureCache.has(type)) return textureCache.get(type);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (type === 'brick') {
    // 龍騰斷橋百年窯燒糯米紅磚紋理
    ctx.fillStyle = '#c8bfb3'; // 石灰糯米灰漿底色
    ctx.fillRect(0, 0, 512, 512);
    const rows = 16;
    const cols = 8;
    const bh = 512 / rows;
    const bw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const shade = Math.floor(Math.random() * 32 - 16);
        const red = Math.min(220, Math.max(135, 178 + shade));
        const green = Math.min(105, Math.max(52, 74 + Math.floor(shade * 0.5)));
        const blue = Math.min(85, Math.max(38, 54 + Math.floor(shade * 0.4)));
        ctx.fillStyle = `rgb(${red},${green},${blue})`;
        ctx.fillRect(c * bw + offset + 2, r * bh + 2, bw - 4, bh - 4);
      }
    }
  } else if (type === 'marble') {
    // 太魯閣峽谷大理石摺皺岩層紋理
    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 65; i++) {
      ctx.beginPath();
      const yStart = Math.random() * 512;
      ctx.moveTo(0, yStart);
      for (let x = 0; x <= 512; x += 32) {
        ctx.lineTo(x, yStart + Math.sin(x * 0.02 + i) * 26 + (Math.random() - 0.5) * 14);
      }
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(241,245,249,0.35)' : 'rgba(51,65,85,0.32)';
      ctx.lineWidth = 2 + Math.random() * 6;
      ctx.stroke();
    }
  } else if (type === 'road') {
    // 雙向柏油公路與標線
    ctx.fillStyle = '#272e3a';
    ctx.fillRect(0, 0, 512, 512);
    // 柏油顆粒感
    for (let i = 0; i < 2500; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    // 雙側白實線
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 26, 512, 8);
    ctx.fillRect(0, 478, 512, 8);
    // 中央雙黃線
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 246, 512, 6);
    ctx.fillRect(0, 260, 512, 6);
    // 車道虛線
    ctx.fillStyle = '#cbd5e1';
    for (let x = 16; x < 512; x += 64) {
      ctx.fillRect(x, 136, 34, 5);
      ctx.fillRect(x, 370, 34, 5);
    }
  } else if (type === 'stone_walk') {
    // 大溪橋復古石板步道紋理
    ctx.fillStyle = '#8b735b';
    ctx.fillRect(0, 0, 512, 512);
    const step = 64;
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += step) {
        const v = Math.floor(Math.random() * 22 - 11);
        ctx.fillStyle = `rgb(${152 + v},${128 + v},${106 + v})`;
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (type === 'road') tex.repeat.set(14, 1);
  if (type === 'brick') tex.repeat.set(3, 3);
  if (type === 'marble') tex.repeat.set(2, 3);
  if (type === 'stone_walk') tex.repeat.set(16, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(type, tex);
  return tex;
}

/* ============================================================================
 * 2. 擬真可互動 3D 人物模型（含服裝、帽飾、手持裝備、揮手動畫樞紐與發光腳環）
 * ============================================================================ */
export function createInteractiveNPC(npcData) {
  const group = new THREE.Group();
  group.position.set(...npcData.position);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4c7a5, roughness: 0.65 });
  const coatMat = new THREE.MeshStandardMaterial({ color: npcData.outfitColor || '#0284c7', roughness: 0.55 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });

  // 人物身體主群組（方便做呼吸微動）
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  // 雙腿與鞋子
  const legGeo = new THREE.CapsuleGeometry(0.11, 0.56, 6, 10);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.14, 0.44, 0);
  leftLeg.castShadow = true;
  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.14;
  bodyRoot.add(leftLeg, rightLeg);

  const shoeGeo = new THREE.BoxGeometry(0.18, 0.11, 0.3);
  const leftShoe = new THREE.Mesh(shoeGeo, darkMat);
  leftShoe.position.set(-0.14, 0.06, 0.05);
  const rightShoe = leftShoe.clone();
  rightShoe.position.x = 0.14;
  bodyRoot.add(leftShoe, rightShoe);

  // 軀幹與反光背心條／領口細節
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.54, 8, 14), coatMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  bodyRoot.add(torso);

  if (npcData.hatType === 'helmet') {
    // 工程師螢光反光背心條紋
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xfacc15,
      emissiveIntensity: 0.25
    });
    const strip = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.252, 0.08, 16), stripMat);
    strip.position.y = 1.05;
    bodyRoot.add(strip);
  }

  // 頭部與五官
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 16), skinMat);
  head.position.y = 1.66;
  head.castShadow = true;
  bodyRoot.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.026, 8, 8);
  const leftEye = new THREE.Mesh(eyeGeo, darkMat);
  leftEye.position.set(-0.07, 1.68, 0.185);
  const rightEye = leftEye.clone();
  rightEye.position.x = 0.07;
  bodyRoot.add(leftEye, rightEye);

  // 帽飾系統（工程帽、斗笠、鴨舌帽、貝雷帽、太魯閣族織紋頭帶）
  if (npcData.hatType === 'helmet') {
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.1 });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.235, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      helmetMat
    );
    dome.position.y = 1.7;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.03, 16), helmetMat);
    brim.position.set(0, 1.71, 0.03);
    bodyRoot.add(dome, brim);
  } else if (npcData.hatType === 'straw') {
    const strawMat = new THREE.MeshStandardMaterial({ color: 0xd9a05b, roughness: 0.85 });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.22, 20), strawMat);
    cone.position.y = 1.85;
    bodyRoot.add(cone);
  } else if (npcData.hatType === 'beret') {
    const beretMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
    const beret = new THREE.Mesh(new THREE.SphereGeometry(0.23, 16, 10), beretMat);
    beret.scale.set(1.05, 0.48, 1.05);
    beret.position.set(0.03, 1.83, 0);
    bodyRoot.add(beret);
  } else if (npcData.hatType === 'headband') {
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.6 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.218, 0.218, 0.075, 18), bandMat);
    band.position.y = 1.75;
    bodyRoot.add(band);
  } else {
    // 鴨舌帽
    const capMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.55 });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.225, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      capMat
    );
    dome.position.y = 1.7;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.18), capMat);
    visor.position.set(0, 1.71, 0.19);
    bodyRoot.add(dome, visor);
  }

  // 左臂（手持工程檢測平板或單眼相機）
  const armGeo = new THREE.CapsuleGeometry(0.075, 0.44, 6, 10);
  const leftArm = new THREE.Mesh(armGeo, coatMat);
  leftArm.position.set(-0.33, 1.14, 0.08);
  leftArm.rotation.x = -0.45;
  bodyRoot.add(leftArm);

  const tablet = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.16, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.4 })
  );
  tablet.position.set(-0.32, 0.98, 0.26);
  tablet.rotation.x = -0.6;
  bodyRoot.add(tablet);

  // 右臂樞紐（用於揮手互動動畫）
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.32, 1.36, 0);
  const rightArm = new THREE.Mesh(armGeo, coatMat);
  rightArm.position.set(0.03, -0.22, 0);
  rightArmPivot.add(rightArm);
  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), skinMat);
  rightHand.position.set(0.03, -0.48, 0);
  rightArmPivot.add(rightHand);
  bodyRoot.add(rightArmPivot);

  // 腳下發光脈衝互動光環
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.62, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  // 透明擴大點擊碰撞體（讓手機手指更容易點中人物）
  const hitBox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.85, 2.3, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitBox.position.y = 1.15;
  hitBox.userData = { interactType: 'npc', npcData, parentNpcGroup: group };
  group.add(hitBox);

  // 讓人物所有子網格也指向同一個互動資料
  group.traverse((child) => {
    if (child.isMesh) {
      child.userData = { interactType: 'npc', npcData, parentNpcGroup: group };
    }
  });

  group.userData = {
    interactType: 'npc',
    npcData,
    rightArmPivot,
    ring,
    bodyRoot,
    waveTimer: 0,
    phaseOffset: Math.random() * Math.PI * 2
  };

  return group;
}

/* ============================================================================
 * 3. 動態交通載具工廠（轎車、客運巴士、救護專車、淡海輕軌、台糖五分車、鐵道自行車）
 * ============================================================================ */
export function createRoadVehicle(kind = 'car', color = 0x38bdf8) {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.15, metalness: 0.7 });
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  if (kind === 'bus' || kind === 'truck') {
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.2 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.45, 1.35), bodyMat);
    body.position.y = 0.95;
    body.castShadow = true;
    const win = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.52, 1.38), glassMat);
    win.position.y = 1.18;
    group.add(body, win);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 1.1), headLightMat);
    hl.position.set(2.11, 0.65, 0);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 1.1), tailLightMat);
    tl.position.set(-2.11, 0.65, 0);
    group.add(hl, tl);
  } else if (kind === 'ambulance') {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.25, 1.25), whiteMat);
    body.position.y = 0.82;
    body.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.94, 0.22, 1.27), redMat);
    stripe.position.y = 0.78;
    const siren = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.16, 0.75),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    siren.position.set(0.5, 1.52, 0);
    siren.name = 'sirenBar';
    group.add(body, stripe, siren);
  } else if (kind === 'scooter') {
    // 澎湖環島雙輪機車與騎士剪影
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 0.42), bodyMat);
    base.position.y = 0.42;
    const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.45, 6, 8), bodyMat);
    rider.position.set(-0.05, 0.88, 0);
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15 })
    );
    helm.position.set(-0.02, 1.26, 0);
    group.add(base, rider, helm);
  } else {
    // 標準轎車
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.56, 1.16), bodyMat);
    lower.position.y = 0.48;
    lower.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.46, 1.02), glassMat);
    cabin.position.set(-0.1, 0.94, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 1.0), bodyMat);
    roof.position.set(-0.1, 1.18, 0);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.92), headLightMat);
    hl.position.set(1.21, 0.5, 0);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.92), tailLightMat);
    tl.position.set(-1.21, 0.5, 0);
    group.add(lower, cabin, roof, hl, tl);
  }

  // 車輪
  if (kind !== 'scooter') {
    const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.18, 12);
    wheelGeo.rotateX(Math.PI / 2);
    const wx = kind === 'bus' || kind === 'truck' ? 1.35 : 0.75;
    const wz = 0.58;
    for (const sx of [-wx, wx]) {
      for (const sz of [-wz, wz]) {
        const w = new THREE.Mesh(wheelGeo, darkMat);
        w.position.set(sx, 0.24, sz);
        group.add(w);
      }
    }
  }

  return group;
}

export function createLightRailTrain() {
  // 淡江大橋中央水藍色淡海輕軌三節編組列車
  const train = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.35 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.8 });

  for (let i = -1; i <= 1; i++) {
    const car = new THREE.Group();
    car.position.x = i * 5.6;
    const shell = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.55, 1.42), bodyMat);
    shell.position.y = 0.95;
    shell.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.18, 1.3), whiteMat);
    roof.position.y = 1.78;
    const windows = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.65, 1.45), winMat);
    windows.position.y = 1.12;
    car.add(shell, roof, windows);
    train.add(car);
  }
  train.userData = {
    interactType: 'inspect',
    title: '淡海輕軌八里延伸線列車',
    category: '軌道大眾運輸共構',
    detail: '行駛於淡江大橋預留中央軌道走廊，採用無架空線超級電容儲能設計，不遮擋河口天際線。'
  };
  return train;
}

export function createSugarTrain() {
  // 西螺大橋台糖懷舊藍黃五分車頭＋甘蔗車廂編組
  const train = new THREE.Group();
  const locoMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
  const caneMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.85 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });

  // 德馬牌柴油機車頭
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.25, 1.15), locoMat);
  hood.position.set(4.5, 0.85, 0);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.65, 1.22), locoMat);
  cab.position.set(3.4, 1.05, 0);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.2, 1.18), stripeMat);
  stripe.position.set(4.5, 0.65, 0);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.45, 10), frameMat);
  chimney.position.set(5.2, 1.65, 0);
  train.add(hood, cab, stripe, chimney);

  // 三節滿載甘蔗的五分車台車
  for (let i = 0; i < 3; i++) {
    const cx = 0.4 - i * 3.1;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.22, 1.15), frameMat);
    bed.position.set(cx, 0.42, 0);
    const load = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.82, 1.02), caneMat);
    load.position.set(cx, 0.94, 0);
    train.add(bed, load);
  }

  train.userData = {
    interactType: 'inspect',
    title: '台糖五分車（762mm 窄軌甘蔗列車）',
    category: '歷史鐵公路並用記憶',
    detail: '1953 至 1979 年間於西螺大橋西側車道鋪設窄軌通行，寫下火車與汽車在鋼桁架內並肩行駛的傳奇歷史。'
  };
  return train;
}

export function createRailBikeCart(color = 0xf97316) {
  // 龍騰斷橋西側二代鋼橋「舊山線鐵道自行車」遮陽棚四輪小車
  const cart = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.26, 1.15), frameMat);
  base.position.y = 0.35;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 1.2), canopyMat);
  canopy.position.y = 1.48;
  cart.add(base, canopy);

  const poleGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8);
  for (const px of [-0.8, 0.8]) {
    for (const pz of [-0.5, 0.5]) {
      const pole = new THREE.Mesh(poleGeo, frameMat);
      pole.position.set(px, 0.92, pz);
      cart.add(pole);
    }
  }
  // 兩位乘坐遊客剪影
  const pMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.6 });
  for (const pz of [-0.28, 0.28]) {
    const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.42, 6, 8), pMat);
    rider.position.set(0, 0.82, pz);
    cart.add(rider);
  }
  cart.userData = {
    interactType: 'inspect',
    title: '舊山線鐵道自行車（Rail Bike）',
    category: '文化資產活化載具',
    detail: '行駛於海拔 33 公尺高的二代魚藤坪鐵橋，以低碳電動輔助帶領遊客從空中平視百年龍騰斷橋。'
  };
  return cart;
}

/* ============================================================================
 * 4. 船舶與風機工廠（鯖魚漁船、跨海渡輪／貨輪、大鵬灣高桅杆重型帆船、風力發電機）
 * ============================================================================ */
export function createVessel(type = 'fishing', hullColor = 0x0284c7) {
  const ship = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.45 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });

  if (type === 'sailboat') {
    // 大鵬灣高桅杆重型帆船（桅杆高達 15 公尺，需開橋方可通過！）
    const hull = new THREE.Mesh(new THREE.ConeGeometry(1.4, 7.2, 6), hullMat);
    hull.rotation.z = -Math.PI / 2;
    hull.scale.set(1, 1, 0.55);
    hull.position.y = 0.45;
    ship.add(hull);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 15.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6 })
    );
    mast.position.set(0.3, 7.8, 0);
    ship.add(mast);

    // 主風帆與前帆
    const sailShape = new THREE.Shape();
    sailShape.moveTo(0, 0);
    sailShape.lineTo(-4.2, 0.4);
    sailShape.lineTo(0, 12.8);
    sailShape.closePath();
    const sailMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      side: THREE.DoubleSide
    });
    const mainSail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), sailMat);
    mainSail.position.set(0.2, 1.6, 0);
    ship.add(mainSail);

    const jibShape = new THREE.Shape();
    jibShape.moveTo(0.2, 0.2);
    jibShape.lineTo(2.8, 0.5);
    jibShape.lineTo(0.2, 10.6);
    jibShape.closePath();
    const jibSail = new THREE.Mesh(new THREE.ShapeGeometry(jibShape), sailMat);
    jibSail.position.set(0.25, 1.6, 0);
    ship.add(jibSail);

    ship.userData = {
      interactType: 'inspect',
      title: '大鵬灣高桅杆重型帆船',
      category: '海洋遊憩船舶',
      detail: '桅杆總高逾 15 公尺，須仰賴大鵬灣跨海大橋啟動 75 度開橋機構方可自由進出潟湖避風港。'
    };
  } else if (type === 'cargo') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(14, 2.2, 3.8), hullMat);
    hull.position.y = 0.8;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 3.2), cabinMat);
    bridge.position.set(-4.8, 2.8, 0);
    ship.add(hull, bridge);
    const colors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6];
    for (let i = 0; i < 4; i++) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 1.3, 2.9),
        new THREE.MeshStandardMaterial({ color: colors[i] })
      );
      box.position.set(-1.5 + i * 2.3, 2.45, 0);
      ship.add(box);
    }
    ship.userData = {
      interactType: 'inspect',
      title: '近海貨櫃商輪',
      category: '海上航運載具',
      detail: '航行於外海主航道，跨海大橋中央主跨皆預留充足通航淨寬與防撞承台確保航安。'
    };
  } else {
    // 臺灣特色鯖魚圍網漁船／海釣船
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.25, 2.1), hullMat);
    hull.position.y = 0.48;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.2, 4), hullMat);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.x = Math.PI / 4;
    bow.position.set(4.0, 0.58, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 1.65), cabinMat);
    cabin.position.set(-0.6, 1.6, 0);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.26, 0.25, 2.14), accentMat);
    stripe.position.y = 0.92;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8), accentMat);
    mast.position.set(0.8, 2.6, 0);
    ship.add(hull, bow, cabin, stripe, mast);

    ship.userData = {
      interactType: 'inspect',
      title: '臺灣近海漁船／海釣船',
      category: '港灣漁業載具',
      detail: '配備集魚燈架與雷達桅杆，穿梭於跨港大橋通航孔間，展現臺灣蓬勃的海洋漁業生命力。'
    };
  }

  return ship;
}

export function createWindTurbine(scale = 1) {
  const turbine = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.2 });

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.72, 18, 14), whiteMat);
  tower.position.y = 9;
  tower.castShadow = true;
  const nacelle = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.95, 0.95), whiteMat);
  nacelle.position.set(0.2, 18.2, 0);
  turbine.add(tower, nacelle);

  const rotor = new THREE.Group();
  rotor.position.set(1.05, 18.2, 0);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 12), whiteMat);
  rotor.add(hub);

  for (let i = 0; i < 3; i++) {
    const bladePivot = new THREE.Group();
    bladePivot.rotation.x = (i * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 7.6, 0.52), whiteMat);
    blade.position.y = 3.9;
    bladePivot.add(blade);
    rotor.add(bladePivot);
  }
  turbine.add(rotor);
  turbine.scale.setScalar(scale);
  turbine.userData = {
    rotor,
    interactType: 'inspect',
    title: '海岸風力發電機組',
    category: '再生能源設施',
    detail: '利用臺灣海峽與離島充沛的東北季風資源持續運轉發電，葉片轉速隨現場即時風速動態調節。'
  };
  return turbine;
}

/* ============================================================================
 * 5. 臺灣在地特色建築元件（閩南紅磚燕尾古厝、傳統廟宇牌樓）
 * ============================================================================ */
export function createMinnanHouse() {
  // 金門／澎湖傳統閩南紅磚燕尾古厝
  const house = new THREE.Group();
  const brickMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.6 });

  const mainHall = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.2, 4.6), wallMat);
  mainHall.position.y = 1.6;
  mainHall.castShadow = true;
  const lowerBrick = new THREE.Mesh(new THREE.BoxGeometry(7.28, 1.3, 4.68), brickMat);
  lowerBrick.position.y = 0.65;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.9, 2.1, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.25, 1, 0.85);
  roof.position.y = 4.15;

  // 燕尾翹脊裝飾
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.35, 0.28), brickMat);
  ridge.position.y = 4.95;
  const leftTail = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 4), brickMat);
  leftTail.position.set(-4.0, 5.3, 0);
  leftTail.rotation.z = 0.55;
  const rightTail = leftTail.clone();
  rightTail.position.x = 4.0;
  rightTail.rotation.z = -0.55;

  house.add(mainHall, lowerBrick, roof, ridge, leftTail, rightTail);
  house.userData = {
    interactType: 'inspect',
    title: '傳統閩南紅磚燕尾古厝',
    category: '地方人文聚落建築',
    detail: '紅磚紅瓦與雙翹燕尾屋脊為金門及離島傳統聚落經典語彙，與現代跨海大橋形成古今輝映之美。'
  };
  return house;
}

export function createTempleGate(title = '媽祖廟宇牌樓') {
  // 西螺福興宮／南方澳南天宮／通梁保安宮意象紅柱金頂牌樓廟宇
  const gate = new THREE.Group();
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.4 });

  for (const px of [-3.6, -1.4, 1.4, 3.6]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 6.2, 12), pillarMat);
    col.position.set(px, 3.1, 0);
    col.castShadow = true;
    gate.add(col);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.9, 0.8), goldMat);
  beam.position.y = 5.8;
  const topRoof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.7, 1.4), goldMat);
  topRoof.position.y = 6.9;
  gate.add(beam, topRoof);

  gate.userData = {
    interactType: 'inspect',
    title,
    category: '信仰人文地標',
    detail: '臺灣橋頭與港畔常見的媽祖與地方守護神信仰中心，庇佑往來行旅與出海漁民平安順遂。'
  };
  return gate;
}
