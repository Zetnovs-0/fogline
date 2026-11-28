import * as THREE from '../vendor/three.module.js';
import { mergeGeometries, makeRNG } from './utils.js';

const TAU = Math.PI * 2;

export function createMaterials(textures) {
  const cloneMap = (tex) => {
    const t = tex.clone();
    t.repeat.set(1, 1);
    t.needsUpdate = true;
    return t;
  };
  const shared = (params) => {
    const m = new THREE.MeshStandardMaterial(params);
    m.userData.shared = true;
    return m;
  };
  return {
    ground: shared({ map: textures.ground, color: 0x8f8c76, roughness: 1, metalness: 0 }),
    asphalt: shared({ map: textures.asphalt, color: 0x8b8a80, roughness: 1, metalness: 0 }),
    concrete: shared({ map: cloneMap(textures.concrete), color: 0xc0bcad, roughness: 0.95, metalness: 0.02 }),
    concreteDark: shared({ map: cloneMap(textures.concrete), color: 0x8b887d, roughness: 1, metalness: 0 }),
    brick: shared({ map: cloneMap(textures.brick), color: 0xc0b2a2, roughness: 1, metalness: 0 }),
    brickDark: shared({ map: cloneMap(textures.brick), color: 0x8b8175, roughness: 1, metalness: 0 }),
    metal: shared({ map: cloneMap(textures.metal), color: 0xaeb1a7, roughness: 0.72, metalness: 0.45 }),
    metalDark: shared({ map: cloneMap(textures.metal), color: 0x7f8279, roughness: 0.8, metalness: 0.35 }),
    rust: shared({ color: 0x8d6146, roughness: 0.92, metalness: 0.18 }),
    wood: shared({ map: cloneMap(textures.wood), color: 0xa08869, roughness: 1, metalness: 0 }),
    woodDark: shared({ map: cloneMap(textures.wood), color: 0x6e5c48, roughness: 1, metalness: 0 }),
    sandbag: shared({ map: cloneMap(textures.sandbag), color: 0xc0ae89, roughness: 1, metalness: 0 }),
    sandbagDark: shared({ map: cloneMap(textures.sandbag), color: 0x918267, roughness: 1, metalness: 0 }),
    black: shared({ color: 0x171815, roughness: 0.9, metalness: 0.1 }),
    charred: shared({ color: 0x191a17, roughness: 1, metalness: 0.03 }),
    window: shared({ color: 0x101713, roughness: 0.4, metalness: 0.35 }),
    glass: shared({ color: 0x6e8c86, roughness: 0.15, metalness: 0.8, transparent: true, opacity: 0.4 }),
    olive: shared({ color: 0x6a6f52, roughness: 0.82, metalness: 0.08 }),
    oliveDark: shared({ color: 0x4a503c, roughness: 0.9, metalness: 0.06 }),
    armyGreen: shared({ color: 0x767e58, roughness: 0.88, metalness: 0.03 }),
    tan: shared({ color: 0xa59a7d, roughness: 0.92, metalness: 0.03 }),
    tire: shared({ color: 0x181a17, roughness: 1, metalness: 0 }),
    steel: shared({ color: 0x777a72, roughness: 0.55, metalness: 0.65 }),
    steelDark: shared({ color: 0x3d413b, roughness: 0.65, metalness: 0.55 }),
    copper: shared({ color: 0x815a36, roughness: 0.55, metalness: 0.65 }),
    antenna: shared({ color: 0x252823, roughness: 0.7, metalness: 0.4 }),
    camoNet: shared({ color: 0x55573f, roughness: 1, metalness: 0, transparent: true, opacity: 0.82, side: THREE.DoubleSide }),
    white: shared({ color: 0xb8b7aa, roughness: 0.72, metalness: 0.1 }),
    red: shared({ color: 0x82372d, roughness: 0.7, metalness: 0.1 }),
    yellow: shared({ color: 0xa98a3e, roughness: 0.8, metalness: 0.05 }),
    skin: shared({ color: 0x9d7f60, roughness: 1, metalness: 0 }),
    grass: shared({ map: textures.grass, color: 0x665d45, alphaTest: 0.35, side: THREE.DoubleSide, transparent: false, roughness: 1 }),
    twigs: shared({ map: textures.twigs, color: 0x343128, alphaTest: 0.2, side: THREE.DoubleSide, transparent: false, roughness: 1 }),
    crater: new THREE.MeshBasicMaterial({ map: textures.crater, transparent: true, depthWrite: false, opacity: 0.85, color: 0x6b5c45 }),
    smokeTex: textures.smoke,
    glowTex: textures.glow,
    flareTex: textures.flare,
  };
}

function scaleBoxUV(geo, w, h, d, tile = 1.7) {
  const uv = geo.getAttribute('uv');
  const dims = [
    [d, h], [d, h],
    [w, d], [w, d],
    [w, h], [w, h],
  ];
  for (let face = 0; face < 6; face++) {
    const [du, dv] = dims[face];
    for (let i = 0; i < 4; i++) {
      const idx = face * 4 + i;
      uv.setXY(idx, uv.getX(idx) * (du / tile), uv.getY(idx) * (dv / tile));
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function boxGeometry(w, h, d, tile = 1.7) {
  return scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile);
}

export function addMesh(parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

export function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, tile = 1.7) {
  return addMesh(parent, boxGeometry(w, h, d, tile), material, x, y, z, rx, ry, rz);
}

function addCyl(parent, rt, rb, h, seg, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  return addMesh(parent, new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y, z, rx, ry, rz);
}

function addSphere(parent, r, ws, hs, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  parent.add(mesh);
  return mesh;
}

function addLine(parent, points, material) {
  const geo = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p)));
  const line = new THREE.Line(geo, material);
  parent.add(line);
  return line;
}

// ---------------------------------------------------------------------------
// Aircraft
// ---------------------------------------------------------------------------

function propeller(parent, mats, scale = 1, bladeColor = 0x23251f) {
  const group = new THREE.Group();
  const bladeMat = new THREE.MeshStandardMaterial({ color: bladeColor, roughness: 0.6, metalness: 0.4 });
  for (let i = 0; i < 2; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15 * scale, 0.025), bladeMat);
    blade.rotation.z = i * Math.PI;
    group.add(blade);
  }
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.1 * scale, 0.22 * scale, 10), bladeMat);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.z = 0.11;
  group.add(spinner);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.57 * scale, 24),
    new THREE.MeshBasicMaterial({ color: 0x6e7164, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }),
  );
  disc.position.z = 0.005;
  group.add(disc);
  parent.add(group);
  return group;
}

function navLights(parent, span) {
  const red = new THREE.MeshBasicMaterial({ color: 0xff3322 });
  const green = new THREE.MeshBasicMaterial({ color: 0x44ff66 });
  const l = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), red);
  const r = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), green);
  l.position.set(-span, 0.035, 0.02);
  r.position.set(span, 0.035, 0.02);
  parent.add(l, r);
  return { left: l, right: r };
}

export function createDroneModel(id, mats) {
  const group = new THREE.Group();
  const cfgs = {
    kub: 1.4, lancet: 1.25, orlan: 1.15, geran: 1.2, lancet_m: 1.3,
  };
  const s = cfgs[id] ?? 1.2;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: id === 'orlan' ? 0xa6a79b : id === 'geran' ? 0x43463f : id === 'lancet_m' ? 0x565d4e : 0x5f6553,
    roughness: 0.65, metalness: 0.25,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x242720, roughness: 0.7, metalness: 0.3 });
  const accentMat = new THREE.MeshStandardMaterial({ color: id === 'orlan' ? 0x8f3b2f : 0x5b6152, roughness: 0.7, metalness: 0.18 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x071012, roughness: 0.12, metalness: 0.9, emissive: 0x173238, emissiveIntensity: 0.35 });
  const propGroup = new THREE.Group();

  if (id === 'kub') {
    addBox(group, 0.62, 0.34, 2.2, bodyMat, 0, 0, 0, 0, 0, 0, 0.6);
    addMesh(group, new THREE.ConeGeometry(0.31, 0.65, 4), bodyMat, 0, 0, -1.35, -Math.PI / 2, 0, Math.PI / 4);
    addBox(group, 2.9, 0.11, 0.78, bodyMat, 0, 0.01, 0.08, 0, 0, 0, 0.8);
    addBox(group, 2.5, 0.025, 0.08, darkMat, 0, 0.09, -0.12, 0, 0, 0, 0.4);
    addBox(group, 0.12, 0.02, 0.7, accentMat, 0, 0.1, 0.08, 0, 0, 0, 0.4);
    addBox(group, 0.09, 0.5, 0.46, darkMat, -1.43, 0.1, 0.18, 0, 0, 0.12);
    addBox(group, 0.09, 0.5, 0.46, darkMat, 1.43, 0.1, 0.18, 0, 0, -0.12);
    addBox(group, 0.08, 0.54, 0.66, bodyMat, 0, 0.28, 0.96, 0, 0, 0);
    addCyl(group, 0.13, 0.15, 0.28, 10, darkMat, 0, 0, 1.13, Math.PI / 2);
    addSphere(group, 0.15, 10, 8, lensMat, 0, -0.19, -0.45, 1, 0.9, 1);
    propGroup.position.set(0, 0, 1.31);
    propGroup.add(propeller(propGroup, mats, 0.85));
    group.add(propGroup);
    group.userData.nav = navLights(group, 1.42);
  } else if (id === 'lancet' || id === 'lancet_m') {
    const big = id === 'lancet_m';
    const len = big ? 2.25 : 2.0;
    const wingSpan = big ? 2.55 : 2.25;
    addCyl(group, 0.21, 0.18, len, 12, bodyMat, 0, 0, 0, Math.PI / 2);
    addMesh(group, new THREE.ConeGeometry(0.205, 0.72, 12), accentMat, 0, 0, -len / 2 - 0.33, -Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const wing = new THREE.Group();
      wing.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
      addBox(wing, wingSpan, 0.055, 0.26, bodyMat, 0, 0, 0.06, 0, 0, 0, 0.8);
      group.add(wing);
    }
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Group();
      fin.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
      addBox(fin, 0.95, 0.045, 0.2, darkMat, 0, 0, 0.76, 0, 0, 0, 0.5);
      group.add(fin);
    }
    addCyl(group, 0.12, 0.14, 0.26, 10, darkMat, 0, 0, len / 2 + 0.05, Math.PI / 2);
    addSphere(group, 0.16, 12, 8, lensMat, 0, -0.04, -len / 2 - 0.53, 1, 1, 0.8);
    if (big) {
      addBox(group, 0.5, 0.06, 0.9, darkMat, 0, 0.23, -0.15, 0, 0, 0);
      addBox(group, 0.05, 0.24, 0.5, darkMat, 0, 0.34, -0.15, 0, 0, 0);
    }
    propGroup.position.set(0, 0, len / 2 + 0.3);
    propGroup.add(propeller(propGroup, mats, 0.9));
    group.add(propGroup);
    group.userData.nav = navLights(group, wingSpan * 0.34);
    group.userData.nav.left.position.set(-wingSpan * 0.34, wingSpan * 0.34, 0.06);
    group.userData.nav.right.position.set(wingSpan * 0.34, -wingSpan * 0.34, 0.06);
  } else if (id === 'orlan') {
    addCyl(group, 0.19, 0.15, 1.9, 10, bodyMat, 0, 0, -0.12, Math.PI / 2);
    addMesh(group, new THREE.ConeGeometry(0.18, 0.5, 10), bodyMat, 0, 0, -1.28, -Math.PI / 2);
    addBox(group, 3.35, 0.1, 0.62, bodyMat, 0, 0.25, -0.05, 0, 0, 0, 1.2);
    // twin tail booms, the defining Orlan silhouette
    for (const x of [-0.66, 0.66]) {
      addBox(group, 0.085, 0.085, 1.55, darkMat, x, 0.1, 0.66, 0, 0, 0, 0.7);
      addBox(group, 0.075, 0.66, 0.46, bodyMat, x, 0.38, 1.32, 0, 0, x > 0 ? -0.035 : 0.035, 0.7);
      addBox(group, 0.07, 0.12, 0.5, accentMat, x, 0.72, 1.32, 0, 0, 0, 0.5);
      addCyl(group, 0.035, 0.035, 0.55, 5, darkMat, x * 0.8, -0.02, 0.03, 0, 0, x > 0 ? 0.6 : -0.6);
    }
    addBox(group, 1.48, 0.06, 0.4, bodyMat, 0, 0.4, 1.32, 0, 0, 0, 0.8);
    addCyl(group, 0.11, 0.13, 0.25, 8, darkMat, 0, 0, 0.92, Math.PI / 2);
    addSphere(group, 0.18, 12, 10, lensMat, 0, -0.27, -0.72, 1, 0.9, 1);
    addBox(group, 0.24, 0.18, 0.26, darkMat, 0, -0.38, -0.72);
    propGroup.position.set(0, 0, 1.06);
    propGroup.add(propeller(propGroup, mats, 1.0));
    group.add(propGroup);
    group.userData.nav = navLights(group, 1.48);
  } else if (id === 'geran') {
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 1.55);
    wingShape.lineTo(1.8, -0.8);
    wingShape.lineTo(0.55, -1.08);
    wingShape.lineTo(0, -0.86);
    wingShape.lineTo(-0.55, -1.08);
    wingShape.lineTo(-1.8, -0.8);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.075, bevelEnabled: false, curveSegments: 1 });
    wingGeo.rotateX(-Math.PI / 2);
    wingGeo.translate(0, -0.02, 0);
    addMesh(group, wingGeo, darkMat, 0, 0, 0, 0, 0, 0);
    addCyl(group, 0.2, 0.18, 2.15, 12, bodyMat, 0, 0.05, 0, Math.PI / 2);
    addMesh(group, new THREE.ConeGeometry(0.2, 0.78, 12), bodyMat, 0, 0.05, -1.48, -Math.PI / 2);
    addBox(group, 0.1, 0.7, 0.52, bodyMat, 0, 0.36, 0.92, 0.08, 0, 0, 0.8);
    addBox(group, 0.95, 0.055, 0.35, bodyMat, 0, 0.14, 0.92, 0, 0, 0, 0.7);
    addBox(group, 0.36, 0.28, 0.7, accentMat, 0, 0.17, -0.25, 0, 0, 0, 0.7);
    addSphere(group, 0.17, 10, 8, lensMat, 0, -0.11, -1.72, 1, 1, 0.8);
    addCyl(group, 0.11, 0.13, 0.24, 9, darkMat, 0, 0.05, 1.14, Math.PI / 2);
    propGroup.position.set(0, 0.05, 1.27);
    propGroup.add(propeller(propGroup, mats, 1.15));
    group.add(propGroup);
    group.userData.nav = navLights(group, 1.72);
    group.userData.nav.left.position.set(-1.55, 0.04, 0.3);
    group.userData.nav.right.position.set(1.55, 0.04, 0.3);
  }

  group.scale.setScalar(s);
  group.userData.propeller = propGroup;
  group.userData.typeId = id;
  return group;
}

// ---------------------------------------------------------------------------
// World props and entities
// ---------------------------------------------------------------------------

function mergeBoxParts(parts, material, rng) {
  // parts: [w,h,d,x,y,z,rx,ry,rz]
  const geoms = parts.map(([w, h, d, x, y, z, rx = 0, ry = 0, rz = 0]) => {
    const g = boxGeometry(w, h, d, 1.8);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    return g;
  });
  if (!geoms.length) return null;
  const merged = mergeGeometries(geoms);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged, material);
}

function brokenWall(length, height, thickness, material, rng, opts = {}) {
  const group = new THREE.Group();
  const cellW = 1.45;
  const cellH = 0.78;
  const cols = Math.max(2, Math.ceil(length / cellW));
  const rows = Math.max(2, Math.ceil(height / cellH));
  const actualW = length / cols;
  const actualH = height / rows;
  const parts = [];
  const windows = [];
  const windowRows = new Set(opts.windows === false ? [] : [Math.max(1, Math.floor(rows * 0.42)), Math.max(1, Math.floor(rows * 0.42) + 1)]);
  const windowCols = [];
  if (opts.windows !== false) {
    for (let c = 1; c < cols - 1; c += 3) windowCols.push(c);
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const topDamage = row >= rows - 1 && rng.chance(0.4);
      const hole = rng.chance(0.06) || topDamage;
      const isWindow = windowRows.has(row) && windowCols.includes(col) && !rng.chance(0.28);
      if (hole || isWindow) {
        if (isWindow && !hole) {
          windows.push([actualW * 0.92, actualH * 0.86, actualW * (col - (cols - 1) / 2), actualH * (row + 0.45)]);
        }
        continue;
      }
      const x = actualW * (col - (cols - 1) / 2) + rng.range(-0.035, 0.035);
      const y = actualH * (row + 0.5);
      const h = actualH * rng.range(0.93, 1.01);
      const z = rng.range(-0.015, 0.015);
      parts.push([actualW - 0.045, h - 0.035, thickness, x, y, z, 0, 0, rng.range(-0.012, 0.012)]);
    }
  }
  const wall = mergeBoxParts(parts, material, rng);
  if (wall) group.add(wall);
  if (windows.length) {
    const darkParts = windows.map(([w, h, x, y]) => [w, h, 0.055, x, y, -thickness * 0.42]);
    const glass = mergeBoxParts(darkParts, new THREE.MeshStandardMaterial({
      color: 0x111512, roughness: 0.55, metalness: 0.2, side: THREE.DoubleSide,
    }), rng);
    if (glass) group.add(glass);
  }
  return group;
}

function addRubble(parent, width, depth, baseY, mats, rng, count = 24, materialOverride = null) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const s = rng.range(0.18, 0.95);
    parts.push([
      rng.range(0.2, 1.4), rng.range(0.1, 0.42) * s, rng.range(0.2, 0.9),
      rng.range(-width / 2, width / 2), baseY + rng.range(0.03, 0.35), rng.range(-depth / 2, depth / 2),
      rng.range(-0.3, 0.3), rng.range(0, TAU), rng.range(-0.25, 0.25),
    ]);
  }
  const rubble = mergeBoxParts(parts, materialOverride ?? (rng.chance(0.5) ? mats.brickDark : mats.concreteDark), rng);
  if (rubble) parent.add(rubble);
}

function addBeams(parent, mats, rng, count = 5, width = 8, depth = 6, y = 3.5) {
  for (let i = 0; i < count; i++) {
    const len = rng.range(2.4, 5.5);
    const beam = addBox(
      parent, 0.16, 0.18, len, mats.woodDark,
      rng.range(-width / 2, width / 2), y + rng.range(-0.4, 0.7), rng.range(-depth / 2, depth / 2),
      rng.range(-0.75, 0.75), rng.range(0, TAU), rng.range(-0.4, 0.4), 0.8,
    );
  }
}

export function createRuinHouse(seed, mats, options = {}) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  const w = options.w ?? rng.range(8, 13);
  const d = options.d ?? rng.range(6, 10);
  const h = options.h ?? rng.range(3.2, 6.2);
  const wallMat = rng.chance(0.55) ? mats.brick : mats.brickDark;
  addBox(group, w + 1.2, 0.55, d + 1.2, mats.concreteDark, 0, 0.22, 0, 0, 0, 0, 3);
  const sides = [
    { length: w, x: 0, z: -d / 2, ry: 0, windows: true },
    { length: w, x: 0, z: d / 2, ry: Math.PI, windows: true },
    { length: d, x: -w / 2, z: 0, ry: -Math.PI / 2, windows: true },
    { length: d, x: w / 2, z: 0, ry: Math.PI / 2, windows: rng.chance(0.7) },
  ];
  const collapsed = rng.chance(0.35) ? rng.int(0, 3) : -1;
  sides.forEach((side, index) => {
    const wallH = index === collapsed ? h * rng.range(0.18, 0.42) : h * rng.range(0.72, 1.02);
    const wall = brokenWall(side.length, wallH, 0.42, wallMat, rng, { windows: side.windows });
    wall.position.set(side.x, 0.52, side.z);
    wall.rotation.y = side.ry;
    group.add(wall);
  });
  if (h > 4.3 && rng.chance(0.7)) {
    addBox(group, w * 0.84, 0.22, d * 0.72, mats.concreteDark, 0, h * 0.53, 0, 0, 0, 0.01, 2.4);
    addBox(group, w * 0.4, 0.2, d * 0.3, mats.concreteDark, -w * 0.2, h * 0.53 + 0.3, d * 0.15, 0.04, 0.12, 0.08, 2.4);
  }
  addBeams(group, mats, rng, rng.int(3, 7), w, d, h * 0.75);
  addRubble(group, w + 3, d + 3, 0.35, mats, rng, rng.int(20, 48));
  // exposed rebar
  const rebarMat = new THREE.MeshStandardMaterial({ color: 0x5b3b29, roughness: 0.85, metalness: 0.55 });
  const rebarGroup = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    addCyl(rebarGroup, 0.025, 0.025, rng.range(0.6, 2.1), 4, rebarMat,
      rng.range(-w / 2, w / 2), h * rng.range(0.5, 0.98), rng.range(-d / 2, d / 2),
      rng.range(-1.1, 1.1), rng.range(0, TAU), rng.range(-1.1, 1.1));
  }
  group.add(rebarGroup);
  group.userData.size = { w, d, h };
  return group;
}

export function createApartmentRuin(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  const w = 22;
  const d = 11;
  const floors = 3;
  const fh = 2.9;
  addBox(group, w + 2, 0.6, d + 2, mats.concreteDark, 0, 0.25, 0, 0, 0, 0, 3);
  // slab fragments
  for (let f = 0; f < floors; f++) {
    const y = 0.55 + f * fh;
    const segs = rng.int(3, 5);
    for (let i = 0; i < segs; i++) {
      const sw = rng.range(2.5, 6.5);
      addBox(group, sw, 0.26, d * rng.range(0.55, 0.95), mats.concreteDark,
        rng.range(-w / 2 + sw / 2, w / 2 - sw / 2), y, rng.range(-d * 0.18, d * 0.18),
        0, 0, rng.range(-0.02, 0.02), 2.8);
    }
    // columns
    for (let c = 0; c < 5; c++) {
      if (rng.chance(0.16)) continue;
      addBox(group, 0.5, fh, 0.5, mats.concrete, -w / 2 + 0.8 + c * ((w - 1.6) / 4), y + fh / 2, -d / 2 + 0.45, 0, 0, 0, 2);
      if (rng.chance(0.65)) addBox(group, 0.5, fh, 0.5, mats.concrete, -w / 2 + 0.8 + c * ((w - 1.6) / 4), y + fh / 2, d / 2 - 0.45, 0, 0, 0, 2);
    }
  }
  // outer skin fragments
  for (let f = 0; f < floors; f++) {
    const y = 0.55 + f * fh;
    for (let i = 0; i < 8; i++) {
      if (rng.chance(0.45)) continue;
      const x = -w / 2 + 1.4 + i * ((w - 2.8) / 7);
      addBox(group, 2.2, fh * rng.range(0.5, 0.95), 0.25, mats.concrete,
        x, y + fh * 0.42, -d / 2 - 0.05, 0, 0, rng.range(-0.02, 0.02), 2.2);
      if (rng.chance(0.32)) addBox(group, 2.1, fh * rng.range(0.45, 0.8), 0.25, mats.concrete,
        x, y + fh * 0.4, d / 2 + 0.05, 0, 0, rng.range(-0.02, 0.02), 2.2);
    }
  }
  // end walls
  for (const x of [-w / 2, w / 2]) {
    const wall = brokenWall(d, fh * floors * 0.76, 0.4, mats.brickDark, rng, { windows: false });
    wall.position.set(x, 0.5, 0);
    wall.rotation.y = Math.PI / 2;
    group.add(wall);
  }
  addBeams(group, mats, rng, 9, w, d, fh * floors * 0.6);
  addRubble(group, w + 4, d + 4, 0.4, mats, rng, 70);
  group.userData.size = { w, d, h: floors * fh };
  return group;
}

export function createChurch(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 15, 0.6, 9, mats.concreteDark, 0, 0.3, 0, 0, 0, 0, 3);
  // nave
  const nave = new THREE.Group();
  const h = 4.8;
  const wall = brokenWall(13, h, 0.45, mats.brick, rng);
  wall.position.set(0, 0.6, -4.5);
  nave.add(wall);
  const wall2 = brokenWall(13, h * 0.72, 0.45, mats.brick, rng);
  wall2.position.set(0, 0.6, 4.5);
  wall2.rotation.y = Math.PI;
  nave.add(wall2);
  for (const x of [-6.5, 6.5]) {
    const side = brokenWall(8, h * 0.9, 0.45, mats.brick, rng);
    side.position.set(x, 0.6, 0);
    side.rotation.y = Math.PI / 2;
    nave.add(side);
  }
  group.add(nave);
  // bell tower
  const tower = new THREE.Group();
  addBox(tower, 3.2, 8.4, 3.2, mats.brick, 0, 4.2, 0, 0, 0, 0, 2.6);
  addBox(tower, 4.0, 0.4, 4.0, mats.concreteDark, 0, 8.5, 0, 0, 0, 0, 2.8);
  addMesh(tower, new THREE.ConeGeometry(2.5, 3.2, 4), mats.metalDark, 0, 10.2, 0, 0, Math.PI / 4, 0);
  addBox(tower, 1.1, 2.0, 0.2, mats.window, 0, 3.3, 1.62);
  tower.position.set(-8.5, 0.6, 0);
  group.add(tower);
  addBeams(group, mats, rng, 7, 13, 8, 4.2);
  addRubble(group, 18, 12, 0.5, mats, rng, 55);
  group.userData.size = { w: 18, d: 10, h: 11 };
  return group;
}

export function createWarehouse(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  const w = 20;
  const d = 12;
  const h = 6.2;
  addBox(group, w + 2, 0.5, d + 2, mats.concreteDark, 0, 0.25, 0, 0, 0, 0, 3.2);
  // walls with corrugated metal, some missing
  addBox(group, w, h, 0.35, mats.metal, 0, h / 2 + 0.4, -d / 2, 0, 0, 0, 2.8);
  addBox(group, w * 0.68, h * 0.8, 0.35, mats.metalDark, -w * 0.16, h * 0.4 + 0.4, d / 2, 0, 0, 0, 2.8);
  addBox(group, d, h, 0.35, mats.metal, -w / 2, h / 2 + 0.4, 0, 0, 0, 0, 2.8).rotation.y = Math.PI / 2;
  addBox(group, d * 0.55, h * 0.6, 0.35, mats.metalDark, w / 2, h * 0.3 + 0.4, d * 0.12, 0, 0, 0.03, 2.8).rotation.y = Math.PI / 2;
  // roof with holes
  for (let i = 0; i < 4; i++) {
    const rw = w / 4;
    addBox(group, rw * 0.94, 0.18, d, i % 2 ? mats.metalDark : mats.metal, -w / 2 + rw * (i + 0.5), h + 0.35 + rng.range(-0.3, 0.2), 0, 0, 0, rng.range(-0.08, 0.08), 3.2);
  }
  // doors
  addBox(group, 5.5, 4.3, 0.12, mats.window, 0, 2.55, d / 2 + 0.23);
  // crates
  for (let i = 0; i < 16; i++) {
    const cw = rng.range(0.8, 2.2);
    addBox(group, cw, rng.range(0.7, 1.5), rng.range(0.8, 1.8), rng.chance(0.5) ? mats.wood : mats.oliveDark,
      rng.range(-w / 2 + 1, w / 2 - 1), 0.5 + rng.range(0, 1.4), rng.range(-d / 2 + 1, d / 2 - 1),
      0, rng.range(0, TAU), 0, 0.8);
  }
  addRubble(group, w + 6, d + 5, 0.4, mats, rng, 26);
  group.userData.size = { w, d, h };
  return group;
}

export function createFuelDepot(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 34, 0.45, 26, mats.concreteDark, 0, 0.2, 0, 0, 0, 0, 3);
  // containment wall
  const berm = [
    [34, 1.0, 0.7, 0, 0.55, -12], [34, 1.0, 0.7, 0, 0.55, 12],
    [0.7, 1.0, 24, -16.5, 0.55, 0], [0.7, 1.0, 24, 16.5, 0.55, 0],
  ];
  berm.forEach(([w, h, d, x, y, z]) => addBox(group, w, h, d, mats.concrete, x, y, z, 0, 0, 0, 3));
  const tankPositions = [
    [-9, -3.5, 4.8, 5.8], [3.5, -4, 4.5, 5.2], [10.5, 4.5, 3.8, 4.8], [-7, 5.5, 4.2, 5.0],
  ];
  const tanks = [];
  tankPositions.forEach(([x, z, r, h], i) => {
    const tank = new THREE.Group();
    addCyl(tank, r, r, h, 20, mats.metal, 0, h / 2, 0);
    addCyl(tank, r + 0.06, r + 0.06, 0.18, 20, mats.steelDark, 0, h, 0);
    addCyl(tank, r * 0.55, r * 0.55, 0.16, 12, mats.steelDark, 0, h + 0.12, 0);
    // ladder
    for (let s = 0; s < 2; s++) {
      addBox(tank, 0.07, h * 0.75, 0.07, mats.steelDark, r + 0.12, h * 0.4, -0.28 + s * 0.4);
    }
    for (let l = 0; l < 6; l++) addBox(tank, 0.08, 0.06, 0.55, mats.steelDark, r + 0.13, 0.8 + l * 0.85, 0);
    tank.position.set(x, 0.45, z);
    tank.rotation.y = rng.range(0, TAU);
    group.add(tank);
    tanks.push(tank);
  });
  // pipes
  const pipeMat = mats.steelDark;
  addCyl(group, 0.22, 0.22, 30, 8, pipeMat, 0, 1.0, 9.5, 0, 0, Math.PI / 2);
  addCyl(group, 0.18, 0.18, 14, 8, pipeMat, 15, 0.9, 2, 0, 0, 0.2);
  addCyl(group, 0.18, 0.18, 26, 8, pipeMat, 0, 0.7, -9.7, 0, 0, Math.PI / 2);
  addBox(group, 4, 2.4, 3, mats.metalDark, 14, 1.2, -7, 0, 0.2, 0, 2);
  addBox(group, 1.2, 2.0, 0.2, mats.red, 12.2, 1.0, -5.6);
  addBox(group, 0.5, 0.5, 0.5, mats.yellow, 15.2, 2.5, -7.2);
  addRubble(group, 32, 24, 0.4, mats, rng, 28);
  group.userData.tanks = tanks;
  group.userData.size = { w: 34, d: 26, h: 12 };
  return group;
}

export function createRadar(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 9, 0.45, 9, mats.concreteDark, 0, 0.2, 0, 0, 0, 0, 2.4);
  const tower = new THREE.Group();
  const legGeo = new THREE.CylinderGeometry(0.09, 0.13, 11, 5);
  const legMat = mats.steelDark;
  const corners = [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]];
  for (const [x, z] of corners) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(x * 0.7, 5.5, z * 0.7);
    leg.rotation.z = x > 0 ? -0.035 : 0.035;
    leg.rotation.x = z > 0 ? 0.035 : -0.035;
    tower.add(leg);
  }
  for (let y = 2.2; y < 10; y += 2.3) {
    for (let side = 0; side < 4; side++) {
      const len = 4.4 - y * 0.15;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.07), mats.steelDark);
      brace.position.y = y;
      brace.rotation.y = (side * Math.PI) / 2;
      brace.position.x = side === 0 ? -2.0 : side === 2 ? 2.0 : 0;
      brace.position.z = side === 1 ? -2.0 : side === 3 ? 2.0 : 0;
      if (side === 0 || side === 2) brace.rotation.y = 0;
      else brace.rotation.y = Math.PI / 2;
      tower.add(brace);
    }
  }
  addBox(tower, 5.4, 0.28, 5.4, mats.steelDark, 0, 8.5, 0, 0, 0, 0, 2);
  // dish
  const dishGroup = new THREE.Group();
  const dishGeo = new THREE.SphereGeometry(2.7, 20, 10, 0, TAU, 0, 0.7);
  const dish = new THREE.Mesh(dishGeo, mats.metal);
  dish.rotation.x = Math.PI / 2;
  dish.rotation.z = Math.PI / 2;
  dish.position.z = 0.35;
  dishGroup.add(dish);
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 6), mats.steel);
  feed.rotation.x = Math.PI / 2;
  feed.position.z = -1.0;
  dishGroup.add(feed);
  addSphere(dishGroup, 0.18, 8, 6, mats.copper, 0, 0, -2.2);
  dishGroup.position.set(0, 11.2, 0);
  dishGroup.rotation.x = -0.45;
  dishGroup.rotation.y = 0.2;
  tower.add(dishGroup);
  // equipment shelter + generator
  addBox(group, 4.2, 2.2, 3, mats.oliveDark, 4.8, 1.1, 3.2, 0, 0.15, 0, 2);
  addBox(group, 3.2, 0.3, 0.1, mats.camoNet, 4.8, 2.25, 3.2);
  addBox(group, 1.4, 0.9, 1.0, mats.metalDark, -5.3, 0.6, 3.3, 0, 0.3, 0);
  addRubble(group, 12, 12, 0.4, mats, rng, 16);
  group.add(tower);
  group.userData.dish = dishGroup;
  group.userData.size = { w: 9, d: 9, h: 15 };
  return group;
}

export function createAmmoDump(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 22, 0.4, 18, mats.concreteDark, 0, 0.18, 0, 0, 0, 0, 2.5);
  // earth berms
  for (let i = 0; i < 3; i++) {
    addBox(group, 19, 1.8, 1.2, mats.sandbagDark, 0, 0.9, -8 + i * 8, 0, 0, 0, 2.5);
  }
  for (const x of [-10, 0, 10]) {
    const bunker = new THREE.Group();
    addBox(bunker, 6, 3, 5, mats.concrete, 0, 1.5, 0, 0, 0, 0, 2.5);
    addBox(bunker, 7, 0.5, 6, mats.concreteDark, 0, 3.1, 0, 0, 0, 0, 3);
    addBox(bunker, 2.4, 2.2, 0.13, mats.metalDark, 0, 1.25, 2.53);
    bunker.position.set(x, 0.4, -5);
    group.add(bunker);
  }
  // crates / pallets
  for (let i = 0; i < 28; i++) {
    const w = rng.range(0.55, 1.5);
    addBox(group, w, rng.range(0.4, 1.0), rng.range(0.55, 1.25), rng.chance(0.7) ? mats.olive : mats.woodDark,
      rng.range(-10, 10), 0.45 + rng.range(0, 1.4), rng.range(-7, 8), 0, rng.range(0, TAU), 0, 0.7);
  }
  // camo netting poles
  for (const [x, z] of [[-8, 5], [8, 5], [-8, 9], [8, 9]]) addCyl(group, 0.05, 0.05, 2.5, 5, mats.antenna, x, 1.3, z);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(17, 5), mats.camoNet);
  net.rotation.x = -Math.PI / 2.8;
  net.position.set(0, 2.7, 7);
  group.add(net);
  addRubble(group, 20, 16, 0.4, mats, rng, 20);
  group.userData.size = { w: 22, d: 18, h: 6 };
  return group;
}

export function createHQ(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 24, 0.45, 20, mats.concreteDark, 0, 0.2, 0, 0, 0, 0, 3);
  // bunker
  addBox(group, 12, 3.4, 8, mats.concrete, 0, 1.7, 0, 0, 0, 0, 2.7);
  addBox(group, 13, 0.5, 9, mats.concreteDark, 0, 3.65, 0, 0, 0, 0, 3);
  addBox(group, 2.6, 2.4, 0.15, mats.metalDark, -2.8, 1.2, 4.05);
  addBox(group, 1.6, 1.2, 0.15, mats.window, 2.7, 2.1, 4.05);
  // sandbag ring
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    addBox(group, 1.7, 0.55, 0.7, mats.sandbag, Math.cos(a) * 8.5, 0.45, Math.sin(a) * 6.6, 0, -a, 0, 1.3);
  }
  // command truck
  group.add(createTruck(seed + 3, mats, true));
  group.children[group.children.length - 1].position.set(9, 0.4, -3);
  group.children[group.children.length - 1].rotation.y = 0.7;
  // antennas
  for (let i = 0; i < 3; i++) {
    const x = -9 + i * 2.8;
    addCyl(group, 0.04, 0.06, rng.range(6, 10), 5, mats.antenna, x, 3.2, -8.6);
    addBox(group, rng.range(0.7, 1.6), 0.06, 0.06, mats.antenna, x + 0.3, 5.1, -8.6);
  }
  // generator + lights
  addBox(group, 1.6, 1.0, 1.2, mats.metalDark, 5.8, 0.8, -7.4, 0, 0.1, 0);
  addRubble(group, 20, 16, 0.4, mats, rng, 18);
  group.userData.size = { w: 24, d: 20, h: 5 };
  return group;
}

export function createSupplyPoint(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 20, 0.35, 15, mats.concreteDark, 0, 0.16, 0, 0, 0, 0, 3);
  for (let i = 0; i < 4; i++) {
    const tent = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 5.5, 8, 1, false, 0, Math.PI), mats.armyGreen);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 1.4;
    tent.add(roof);
    addBox(tent, 4.4, 0.15, 5.5, mats.oliveDark, 0, 0.08, 0);
    tent.position.set(-6 + (i % 2) * 8, 0.35, -3 + Math.floor(i / 2) * 5.5);
    tent.rotation.y = rng.range(-0.1, 0.1);
    group.add(tent);
  }
  for (let i = 0; i < 22; i++) {
    const w = rng.range(0.5, 1.5);
    addBox(group, w, rng.range(0.3, 1.1), rng.range(0.4, 1.2), rng.chance(0.4) ? mats.wood : mats.oliveDark,
      rng.range(-8, 8), 0.3 + rng.range(0, 1.3), rng.range(-5, 7), 0, rng.range(0, TAU), 0, 0.7);
  }
  addRubble(group, 17, 12, 0.4, mats, rng, 18);
  group.userData.size = { w: 20, d: 15, h: 3 };
  return group;
}

export function createBridge(seed, mats) {
  const group = new THREE.Group();
  const length = 45;
  const width = 7;
  // dark gully water strip
  const water = new THREE.Mesh(new THREE.PlaneGeometry(length, 28), new THREE.MeshStandardMaterial({
    color: 0x2d342e, roughness: 0.35, metalness: 0.4,
  }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.15;
  group.add(water);
  // bridge deck
  addBox(group, length, 0.7, width, mats.concrete, 0, 3.2, 0, 0, 0, 0, 3);
  for (let i = 0; i < 6; i++) {
    addBox(group, 1.6, 3.2, 1.2, mats.concreteDark, -length / 2 + 4 + i * 7.5, 1.5, -width / 2 + 0.5, 0, 0, 0, 2.5);
    addBox(group, 1.6, 3.2, 1.2, mats.concreteDark, -length / 2 + 4 + i * 7.5, 1.5, width / 2 - 0.5, 0, 0, 0, 2.5);
  }
  // railings partially destroyed
  for (let i = 0; i < 11; i++) {
    if (i > 3 && i < 7) continue;
    addBox(group, 0.1, 1.0, 0.1, mats.steelDark, -length / 2 + i * 4.2, 4.0, -width / 2 + 0.2);
    addBox(group, 0.1, 1.0, 0.1, mats.steelDark, -length / 2 + i * 4.2, 4.0, width / 2 - 0.2);
  }
  addBox(group, 19, 0.08, 0.08, mats.steelDark, -11, 4.45, -width / 2 + 0.2);
  // damaged section
  addBox(group, 3.2, 0.7, width * 0.45, mats.concreteDark, 4, 3.0, 2.2, 0.12, 0.2, 0.5, 3);
  group.userData.size = { w: length, d: 28, h: 4 };
  return group;
}

function wheel(parent, mats, x, y, z, r = 0.55, width = 0.4, rx = 0, ry = 0) {
  const w = addCyl(parent, r, r, width, 12, mats.tire, x, y, z, 0, ry, Math.PI / 2);
  addCyl(parent, r * 0.45, r * 0.45, width + 0.03, 8, mats.steelDark, x, y, z, 0, ry, Math.PI / 2);
  return w;
}

export function createTruck(seed, mats, command = false) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 2.3, 0.55, 6.2, mats.oliveDark, 0, 0.85, 0, 0, 0, 0, 1.4);
  addBox(group, 2.2, 1.8, 1.9, mats.armyGreen, 0, 1.75, -2.1, 0, 0, 0, 1.4);
  addBox(group, 2.0, 0.35, 1.6, mats.oliveDark, 0, 2.65, -2.1, 0, 0, 0, 1.4);
  addBox(group, 1.7, 0.65, 0.08, mats.window, 0, 2.05, -3.05, 0.06, 0, 0);
  addBox(group, 1.8, 0.6, 0.08, mats.window, 0, 2.05, -1.14, -0.06, Math.PI, 0);
  // canvas bed
  if (!command) {
    addBox(group, 2.5, 1.9, 3.5, mats.camoNet, 0, 2.1, 1.2, 0, 0, 0, 1.8);
    addBox(group, 2.52, 0.08, 3.52, mats.oliveDark, 0, 3.03, 1.2);
  } else {
    addBox(group, 2.4, 2.0, 3.8, mats.armyGreen, 0, 2.0, 1.1, 0, 0, 0, 1.5);
    addBox(group, 0.8, 1.2, 0.8, mats.metalDark, 0, 3.2, 1.6);
    addCyl(group, 0.04, 0.04, 2.0, 5, mats.antenna, 0.7, 4.2, 1.6);
  }
  // wheels
  for (const z of [-2.0, 0.0, 2.0]) {
    wheel(group, mats, -1.15, 0.6, z, 0.52, 0.35, 0, 0);
    wheel(group, mats, 1.15, 0.6, z, 0.52, 0.35, 0, 0);
  }
  addBox(group, 0.55, 0.25, 0.1, mats.yellow, -0.8, 1.05, -3.13);
  addBox(group, 0.55, 0.25, 0.1, mats.yellow, 0.8, 1.05, -3.13);
  group.userData.size = { w: 2.7, d: 6.4, h: 3.2 };
  return group;
}

export function createTank(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  // tracks
  for (const x of [-1.45, 1.45]) {
    addBox(group, 0.6, 0.8, 5.6, mats.tire, x, 0.55, 0, 0, 0, 0, 1.2);
    for (let i = 0; i < 6; i++) addCyl(group, 0.36, 0.36, 0.68, 8, mats.oliveDark, x, 0.55, -2.2 + i * 0.88, 0, 0, Math.PI / 2);
  }
  addBox(group, 2.85, 0.8, 5.4, mats.armyGreen, 0, 1.05, 0, 0, 0, 0, 1.5);
  addBox(group, 2.95, 0.25, 2.1, mats.oliveDark, 0, 1.55, 1.8, 0, 0, 0, 1.2);
  // turret
  const turret = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 7, 0, TAU, 0, Math.PI / 2), mats.armyGreen);
  dome.scale.set(1.1, 0.72, 1.2);
  dome.position.y = 0.35;
  turret.add(dome);
  addBox(turret, 1.3, 0.65, 2.0, mats.armyGreen, 0, 0.35, -0.1, 0, 0, 0, 1);
  addCyl(turret, 0.13, 0.17, 3.7, 8, mats.steelDark, 0, 0.55, -2.4, Math.PI / 2);
  addCyl(turret, 0.22, 0.25, 0.7, 8, mats.oliveDark, 0, 0.55, -4.0, Math.PI / 2);
  addCyl(turret, 0.24, 0.24, 0.3, 8, mats.tire, 0.8, 0.85, 0.1, 0, 0, Math.PI / 2);
  // ERA blocks / stowage
  for (let i = 0; i < 8; i++) {
    addBox(turret, 0.3, 0.18, 0.5, mats.oliveDark, -1.25 + (i % 4) * 0.83, 0.92, -0.6 + Math.floor(i / 4) * 1.0, 0, 0.15, 0, 0.5);
  }
  turret.position.set(0, 1.38, 0.35);
  group.add(turret);
  group.userData.turret = turret;
  group.userData.size = { w: 3.5, d: 6.8, h: 2.8 };
  return group;
}

export function createBMP(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  for (const x of [-1.35, 1.35]) {
    addBox(group, 0.48, 0.55, 5.4, mats.tire, x, 0.42, 0, 0, 0, 0, 1.1);
    for (let i = 0; i < 6; i++) addCyl(group, 0.28, 0.28, 0.5, 8, mats.oliveDark, x, 0.42, -2.1 + i * 0.84, 0, 0, Math.PI / 2);
  }
  addBox(group, 2.75, 0.95, 5.2, mats.armyGreen, 0, 0.92, 0, 0, 0, 0, 1.5);
  addBox(group, 2.55, 0.55, 1.9, mats.oliveDark, 0, 1.45, -1.45, -0.05, 0, 0, 1.1);
  const turret = new THREE.Group();
  addMesh(turret, new THREE.SphereGeometry(0.82, 10, 6, 0, TAU, 0, Math.PI / 2), mats.armyGreen, 0, 0.1, 0, 0, 0, 0, 1.15, 0.6, 1.2);
  addCyl(turret, 0.09, 0.12, 2.6, 7, mats.steelDark, 0, 0.38, -1.4, Math.PI / 2);
  addBox(turret, 0.3, 0.3, 0.7, mats.oliveDark, -0.7, 0.36, 0.3);
  turret.position.set(0, 1.35, 0.2);
  group.add(turret);
  // side skirts / stowage
  addBox(group, 0.15, 0.4, 3.8, mats.oliveDark, -1.55, 0.75, 0, 0, 0, 0, 0.9);
  addBox(group, 0.15, 0.4, 3.8, mats.oliveDark, 1.55, 0.75, 0, 0, 0, 0, 0.9);
  group.userData.turret = turret;
  group.userData.size = { w: 3.2, d: 6.3, h: 2.4 };
  return group;
}

export function createZu23(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  // trailer base
  addBox(group, 1.7, 0.25, 2.6, mats.steelDark, 0, 0.45, 0, 0, 0, 0, 0.8);
  for (const z of [-1.1, 1.05]) {
    wheel(group, mats, -1.1, 0.5, z, 0.45, 0.28);
    wheel(group, mats, 1.1, 0.5, z, 0.45, 0.28);
  }
  addBox(group, 0.2, 0.5, 2.6, mats.oliveDark, -1.8, 0.65, 0, 0, 0, 0, 1);
  addBox(group, 0.2, 0.5, 2.6, mats.oliveDark, 1.8, 0.65, 0, 0, 0, 0, 1);
  const mount = new THREE.Group();
  addCyl(mount, 0.7, 0.7, 0.25, 12, mats.oliveDark, 0, 0.2, 0);
  addBox(mount, 0.6, 0.55, 0.9, mats.armyGreen, 0, 0.5, 0, 0, 0, 0, 0.8);
  const gun = new THREE.Group();
  addBox(gun, 1.3, 0.9, 0.2, mats.armyGreen, 0, 0.45, 0.3, 0, 0, 0, 0.8);
  for (const x of [-0.22, 0.22]) {
    addCyl(gun, 0.045, 0.055, 2.4, 6, mats.steelDark, x, 0.55, -1.15, Math.PI / 2);
    addCyl(gun, 0.1, 0.11, 0.3, 6, mats.steelDark, x, 0.55, -0.05, Math.PI / 2);
  }
  addBox(gun, 0.45, 0.35, 0.35, mats.oliveDark, 0, 0.5, 0.52);
  gun.position.y = 1.2;
  mount.add(gun);
  mount.position.y = 0.6;
  group.add(mount);
  // shield
  const shield = addBox(group, 1.4, 0.9, 0.12, mats.armyGreen, 0, 1.3, -0.5, -0.15, 0, 0, 0.8);
  shield.rotation.x = -0.18;
  // sandbag arc
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + i * 0.22;
    addBox(group, 1.2, 0.45, 0.6, mats.sandbag, Math.cos(a) * 2.4, 0.25, Math.sin(a) * 2.4, 0, -a, 0, 1.1);
  }
  // gunner
  const soldier = createSoldier(seed + 7, mats);
  soldier.position.set(0.85, 0.35, 0.55);
  soldier.rotation.y = Math.PI;
  group.add(soldier);
  group.userData.gun = gun;
  group.userData.mount = mount;
  group.userData.size = { w: 3.6, d: 3.4, h: 2.4 };
  return group;
}

export function createManpads(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  // earthwork
  addBox(group, 3.2, 0.6, 2.4, mats.sandbagDark, 0, 0.3, 0, 0, 0, 0, 1);
  for (let i = 0; i < 5; i++) {
    addBox(group, 1.2, 0.42, 0.55, mats.sandbag, -1.2 + i * 0.62, 0.62, -0.8, 0, rng.range(-0.1, 0.1), 0, 1);
  }
  const gunner = createSoldier(seed + 4, mats);
  gunner.position.set(0, 0.55, 0.2);
  gunner.rotation.y = Math.PI + 0.15;
  const launcher = new THREE.Group();
  addCyl(launcher, 0.09, 0.09, 1.5, 8, mats.oliveDark, 0, 1.45, -0.7, Math.PI / 2);
  addBox(launcher, 0.18, 0.18, 0.35, mats.oliveDark, 0, 1.34, 0.0);
  launcher.position.set(0.2, 0.1, 0);
  launcher.rotation.y = 0.16;
  gunner.add(launcher);
  group.add(gunner);
  const spotter = createSoldier(seed + 5, mats);
  spotter.position.set(-1.0, 0.38, -0.1);
  spotter.rotation.y = Math.PI - 0.45;
  group.add(spotter);
  const radio = new THREE.Group();
  addBox(radio, 0.4, 0.6, 0.25, mats.oliveDark, 0, 1.2, 0.35);
  addCyl(radio, 0.015, 0.02, 0.7, 4, mats.antenna, 0.12, 1.8, 0.35);
  spotter.add(radio);
  group.userData.gunner = gunner;
  group.userData.launcher = launcher;
  group.userData.size = { w: 3.4, d: 2.8, h: 2.5 };
  return group;
}

export function createSoldier(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  const uniform = rng.chance(0.5) ? mats.armyGreen : mats.olive;
  const body = new THREE.Group();
  addBox(body, 0.46, 0.62, 0.28, uniform, 0, 1.15, 0, 0, 0, 0, 0.6);
  addBox(body, 0.55, 0.3, 0.35, mats.oliveDark, 0, 1.42, 0, 0, 0, 0, 0.5);
  addSphere(body, 0.16, 8, 6, mats.skin, 0, 1.62, 0);
  addSphere(body, 0.22, 8, 5, mats.oliveDark, 0, 1.7, 0, 1, 0.6, 1);
  // arms
  const armL = new THREE.Group();
  addBox(armL, 0.15, 0.55, 0.16, uniform, 0, -0.22, 0, 0, 0, 0, 0.5);
  armL.position.set(-0.34, 1.33, 0);
  armL.rotation.z = 0.12;
  body.add(armL);
  const armR = new THREE.Group();
  addBox(armR, 0.15, 0.55, 0.16, uniform, 0, -0.22, 0, 0, 0, 0, 0.5);
  armR.position.set(0.34, 1.33, 0);
  armR.rotation.z = -0.12;
  body.add(armR);
  // legs
  const legL = new THREE.Group();
  addBox(legL, 0.19, 0.7, 0.22, uniform, 0, -0.35, 0, 0, 0, 0, 0.5);
  addBox(legL, 0.2, 0.13, 0.34, mats.black, 0, -0.74, -0.06, 0, 0, 0, 0.4);
  legL.position.set(-0.15, 0.82, 0);
  body.add(legL);
  const legR = new THREE.Group();
  addBox(legR, 0.19, 0.7, 0.22, uniform, 0, -0.35, 0, 0, 0, 0, 0.5);
  addBox(legR, 0.2, 0.13, 0.34, mats.black, 0, -0.74, -0.06, 0, 0, 0, 0.4);
  legR.position.set(0.15, 0.82, 0);
  body.add(legR);
  // rifle
  const rifle = new THREE.Group();
  addBox(rifle, 0.07, 0.09, 0.85, mats.black, 0, 0, -0.25, 0, 0, 0, 0.4);
  addBox(rifle, 0.05, 0.16, 0.18, mats.black, 0, -0.1, 0.05, 0, 0, 0, 0.4);
  rifle.position.set(0.28, 1.25, -0.28);
  rifle.rotation.x = -0.12;
  body.add(rifle);
  group.add(body);
  group.userData.body = body;
  group.userData.legL = legL;
  group.userData.legR = legR;
  group.userData.armL = armL;
  group.userData.armR = armR;
  group.userData.uniform = uniform;
  group.userData.height = 1.8;
  return group;
}

export function createTreeGeometry(seed) {
  const rng = makeRNG(seed);
  const geos = [];
  const up = new THREE.Vector3(0, 1, 0);
  function branch(start, dir, length, radius, depth) {
    const end = start.clone().addScaledVector(dir, length);
    const geo = new THREE.CylinderGeometry(radius * 0.68, radius, length, 5, 1, false);
    geo.translate(0, length / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    const m = new THREE.Matrix4().compose(start, q, new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    geos.push(geo);
    if (depth <= 0) return;
    const count = depth > 2 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const angle = rng.range(0, TAU);
      const tilt = rng.range(0.25, 0.72);
      const side = new THREE.Vector3(Math.cos(angle) * Math.sin(tilt), Math.cos(tilt), Math.sin(angle) * Math.sin(tilt));
      const newDir = dir.clone().multiplyScalar(0.55).add(side.multiplyScalar(0.8)).normalize();
      branch(end, newDir, length * rng.range(0.55, 0.74), radius * 0.58, depth - 1);
    }
  }
  branch(new THREE.Vector3(0, 0, 0), up, 5.0, 0.3, 3);
  const merged = mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

export function addTreeInstances(scene, mats, textures, placements, seed) {
  const rng = makeRNG(seed);
  const variants = [
    createTreeGeometry(101), createTreeGeometry(202), createTreeGeometry(303),
  ];
  const dummy = new THREE.Object3D();
  const branchMeshes = [];
  const color = new THREE.Color();
  variants.forEach((geo, vi) => {
    const list = placements.filter((_, i) => i % 3 === vi);
    const mesh = new THREE.InstancedMesh(geo, mats.woodDark, list.length);
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const shade = rng.range(0.72, 1.12);
      color.setRGB(shade * rng.range(0.82, 1.03), shade * rng.range(0.78, 0.98), shade * rng.range(0.7, 0.92));
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    branchMeshes.push(mesh);
  });
  // Crossed twig cards give the bare crowns their density.
  const plane = new THREE.PlaneGeometry(8.8, 9.2);
  plane.translate(0, 6.2, 0);
  const crossed = mergeGeometries([
    plane.clone(),
    plane.clone().rotateY(Math.PI / 3),
    plane.clone().rotateY((Math.PI * 2) / 3),
  ]);
  plane.dispose();
  const twigMesh = new THREE.InstancedMesh(crossed, mats.twigs, placements.length);
  placements.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rot + rng.range(0, TAU), 0);
    dummy.scale.setScalar(p.scale * rng.range(0.78, 1.2));
    dummy.updateMatrix();
    twigMesh.setMatrixAt(i, dummy.matrix);
    const shade = rng.range(0.72, 1.15);
    color.setRGB(shade * rng.range(0.82, 1.02), shade * rng.range(0.8, 1.0), shade * rng.range(0.7, 0.92));
    twigMesh.setColorAt(i, color);
  });
  twigMesh.instanceMatrix.needsUpdate = true;
  if (twigMesh.instanceColor) twigMesh.instanceColor.needsUpdate = true;
  twigMesh.frustumCulled = false;
  scene.add(twigMesh);
  return { branches: branchMeshes, twigs: twigMesh, crossed };
}

export function addShrubInstances(scene, mats, placements, seed) {
  const rng = makeRNG(seed);
  const dummy = new THREE.Object3D();
  const plane = new THREE.PlaneGeometry(3.4, 2.7);
  plane.translate(0, 1.35, 0);
  const crossed = mergeGeometries([
    plane.clone(),
    plane.clone().rotateY(Math.PI / 2),
  ]);
  plane.dispose();
  const mesh = new THREE.InstancedMesh(crossed, mats.twigs, placements.length);
  const color = new THREE.Color();
  placements.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.scale * rng.range(0.8, 1.2), p.scale * rng.range(0.7, 1.2), p.scale * rng.range(0.8, 1.2));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const shade = rng.range(0.65, 1.05);
    color.setRGB(shade * rng.range(0.8, 1.0), shade * rng.range(0.78, 0.98), shade * rng.range(0.68, 0.9));
    mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

export function addDeadwoodInstances(scene, mats, placements, seed) {
  const rng = makeRNG(seed);
  const geo = new THREE.CylinderGeometry(0.055, 0.12, 3.2, 5, 1, false);
  geo.rotateZ(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, mats.woodDark, placements.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    dummy.position.set(p.x, p.y + 0.13, p.z);
    dummy.rotation.set(0, p.rot, rng.range(-0.12, 0.12));
    dummy.scale.setScalar(rng.range(0.7, 1.45));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

export function addContactShadows(scene, textures, shadows, color = 0x000000, opacity = 0.28) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: textures.softShadow,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.NormalBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, shadows.length);
  const dummy = new THREE.Object3D();
  shadows.forEach((s, i) => {
    dummy.position.set(s.x, s.y + 0.06, s.z);
    dummy.rotation.set(0, s.rot ?? 0, 0);
    dummy.scale.set(s.r, 1, s.r * 0.82);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);
  return mesh;
}

export function addGrassInstances(scene, mats, placements, seed) {
  const rng = makeRNG(seed);
  const plane = new THREE.PlaneGeometry(1.9, 1.1);
  plane.translate(0, 0.55, 0);
  const crossed = mergeGeometries([plane.clone(), plane.clone().rotateY(Math.PI / 2)]);
  plane.dispose();
  const mesh = new THREE.InstancedMesh(crossed, mats.grass, placements.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  placements.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, rng.range(0, TAU), 0);
    dummy.scale.set(rng.range(0.7, 1.7), rng.range(0.7, 1.5), rng.range(0.7, 1.5));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const shade = rng.range(0.65, 1.1);
    color.setRGB(shade, shade * rng.range(0.88, 1.03), shade * rng.range(0.72, 0.92));
    mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

export function createUtilityPole(seed, mats) {
  const group = new THREE.Group();
  addCyl(group, 0.11, 0.16, 8.5, 6, mats.woodDark, 0, 4.25, 0);
  addBox(group, 3.2, 0.13, 0.13, mats.woodDark, 0, 7.6, 0);
  addBox(group, 2.2, 0.12, 0.12, mats.woodDark, 0, 6.8, 0);
  for (const x of [-1.35, 0, 1.35]) addCyl(group, 0.09, 0.12, 0.22, 6, mats.glass, x, 7.78, 0);
  group.rotation.z = 0.02;
  return group;
}

export function createFlag(seed, mats) {
  const group = new THREE.Group();
  addCyl(group, 0.045, 0.055, 6.5, 6, mats.steel, 0, 3.25, 0);
  const colors = [0xf4f2e7, 0x27509b, 0xb33a32];
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.55), new THREE.MeshStandardMaterial({
      color: colors[i], roughness: 0.9, side: THREE.DoubleSide,
    }));
    mesh.position.set(1.3, 5.9 - i * 0.55, 0);
    mesh.rotation.y = Math.PI / 2;
    group.add(mesh);
  }
  return group;
}

export function createBaseCamp(seed, mats, rng) {
  const group = new THREE.Group();
  // concrete apron
  addBox(group, 44, 0.35, 32, mats.concreteDark, 0, 0.18, 0, 0, 0, 0, 3.2);
  // runway strip / launch rails
  addBox(group, 7, 0.15, 76, mats.asphalt, 0, 0.1, 22, 0, 0, 0, 4);
  addBox(group, 0.22, 0.06, 55, mats.yellow, -1.6, 0.2, 32);
  addBox(group, 0.22, 0.06, 55, mats.yellow, 1.6, 0.2, 32);
  // launch rail
  addBox(group, 1.6, 0.25, 6.5, mats.steelDark, 0, 0.45, 9, -0.1, 0, 0, 1.5);
  addBox(group, 0.3, 0.2, 5.6, mats.steel, -0.9, 0.68, 9);
  addBox(group, 0.3, 0.2, 5.6, mats.steel, 0.9, 0.68, 9);
  // shelters
  for (let i = 0; i < 3; i++) {
    const tent = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 7, 8, 1, false, 0, Math.PI), mats.armyGreen);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 2.0;
    tent.add(roof);
    addBox(tent, 5.4, 0.12, 7, mats.oliveDark, 0, 0.08, 0);
    tent.position.set(-13 + i * 6.6, 0.35, 22 + (i % 2) * 4);
    group.add(tent);
  }
  // sandbag walls
  for (let i = 0; i < 17; i++) {
    addBox(group, 1.8, 0.55, 0.8, mats.sandbag, -19 + i * 2.0, 0.45, -5, 0, 0, 0, 1.2);
    if (i < 12) addBox(group, 1.8, 0.5, 0.8, mats.sandbagDark, -19 + i * 2.0, 0.95, -5, 0, 0, 0, 1.2);
  }
  // antenna mast
  addCyl(group, 0.07, 0.12, 13, 5, mats.antenna, 16, 6.8, -8);
  for (let i = 0; i < 3; i++) addBox(group, 1.6 - i * 0.3, 0.06, 0.06, mats.antenna, 16, 7.5 + i * 1.8, -8);
  addSphere(group, 0.18, 8, 6, mats.red, 16, 10.5, -8);
  // command container
  addBox(group, 6.2, 2.5, 2.6, mats.oliveDark, 11, 1.6, 15, 0, 0.15, 0, 2);
  addBox(group, 5.7, 0.6, 0.08, mats.window, 11, 2.0, 16.33);
  // generator
  addBox(group, 2.2, 1.1, 1.4, mats.metalDark, 18, 1.1, 13, 0, -0.2, 0);
  addCyl(group, 0.18, 0.18, 0.8, 8, mats.steelDark, 19, 1.1, 13);
  // fuel bladders
  for (let i = 0; i < 2; i++) {
    const bladder = new THREE.Mesh(new THREE.CapsuleGeometry(1.25, 4.5, 6, 10), mats.oliveDark);
    bladder.rotation.z = Math.PI / 2;
    bladder.position.set(-17 + i * 3.0, 1.2, 10);
    group.add(bladder);
  }
  // flag + sandbag ring
  const flag = createFlag(seed, mats);
  flag.position.set(-20, 0.35, 17);
  flag.scale.setScalar(0.68);
  group.add(flag);
  // scatter equipment
  for (let i = 0; i < 18; i++) {
    addBox(group, rng.range(0.5, 1.3), rng.range(0.4, 1.0), rng.range(0.5, 1.2),
      rng.chance(0.5) ? mats.wood : mats.oliveDark,
      rng.range(-20, 20), 0.4 + rng.range(0, 0.5), rng.range(-2, 30),
      0, rng.range(0, TAU), 0, 0.7);
  }
  group.userData.size = { w: 50, d: 90, h: 13 };
  return group;
}

export function createWreckCar(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 1.85, 0.55, 4.0, mats.rust, 0, 0.65, 0, 0, 0, 0, 1.1);
  addBox(group, 1.65, 0.65, 1.9, mats.charred, 0, 1.15, -0.15, 0, 0, 0, 1.0);
  addBox(group, 1.45, 0.32, 1.5, mats.charred, 0, 1.55, -0.15, 0, 0, 0, 0.8);
  addBox(group, 1.5, 0.06, 0.07, mats.glass, 0, 1.34, -1.12, 0.05, 0, 0);
  for (const x of [-0.95, 0.95]) {
    for (const z of [-1.25, 1.3]) {
      wheel(group, mats, x, 0.38, z, 0.35, 0.23);
    }
  }
  addBox(group, 0.5, 0.18, 0.12, mats.yellow, 0, 0.72, -2.03);
  group.rotation.z = rng.range(-0.06, 0.06);
  group.userData.size = { w: 2, d: 4.2, h: 1.8 };
  return group;
}

export function createChimney(seed, mats) {
  const rng = makeRNG(seed);
  const group = new THREE.Group();
  addBox(group, 5, 0.6, 5, mats.concreteDark, 0, 0.3, 0, 0, 0, 0, 3);
  addCyl(group, 1.45, 2.1, 23, 14, mats.brickDark, 0, 11.8, 0);
  for (let i = 0; i < 5; i++) {
    addCyl(group, 1.6 - i * 0.07, 1.7 - i * 0.07, 0.28, 14, mats.concreteDark, 0, 3.5 + i * 4.2, 0);
  }
  addCyl(group, 1.45, 1.45, 0.5, 14, mats.charred, 0, 23.6, 0);
  for (let i = 0; i < 12; i++) {
    addBox(group, 0.08, 0.1, 0.6, mats.steelDark, 1.3, 2 + i * 1.75, 0, 0, 0, 0, 0.4);
  }
  group.userData.size = { w: 4, d: 4, h: 24 };
  return group;
}

export function createWatchtower(seed, mats) {
  const group = new THREE.Group();
  const legGeo = new THREE.CylinderGeometry(0.08, 0.11, 8, 5);
  for (const [x, z] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) {
    const leg = new THREE.Mesh(legGeo, mats.woodDark);
    leg.position.set(x, 4, z);
    group.add(leg);
  }
  for (let i = 0; i < 3; i++) {
    addBox(group, 3.2, 0.12, 3.2, mats.woodDark, 0, 2.2 + i * 2.4, 0);
    addBox(group, 3.5, 0.08, 0.08, mats.wood, 0, 2.3 + i * 2.4, -1.4);
    addBox(group, 3.5, 0.08, 0.08, mats.wood, 0, 2.3 + i * 2.4, 1.4);
  }
  addBox(group, 3.6, 0.25, 3.6, mats.woodDark, 0, 7.2, 0);
  addBox(group, 3.0, 1.7, 3.0, mats.oliveDark, 0, 8.2, 0);
  addBox(group, 3.8, 0.18, 3.8, mats.olive, 0, 9.1, 0);
  addBox(group, 1.2, 0.8, 0.08, mats.window, 0, 8.4, 1.55);
  group.userData.size = { w: 4, d: 4, h: 10 };
  return group;
}
