import * as THREE from '../vendor/three.module.js';
import { WORLD, TARGETS } from './config.js';
import {
  clamp, damp, makeRNG, mergeGeometries, roadCenterX, smoothstep, terrainHeight, wrapAngle,
} from './utils.js';
import {
  addBox, addGrassInstances, addMesh, addTreeInstances, addShrubInstances, addDeadwoodInstances,
  addContactShadows, createAmmoDump, createApartmentRuin,
  createBaseCamp, createBMP, createBridge, createChurch, createDroneModel, createFuelDepot,
  createHQ, createManpads, createRadar, createRuinHouse, createSoldier, createSupplyPoint,
  createTank, createTruck, createUtilityPole, createWarehouse, createZu23, createWreckCar,
  createChimney, createWatchtower,
} from './models.js';

const TAU = Math.PI * 2;

function seedFromString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function roadGeometry(points, width, uvScale = 12) {
  const positions = [];
  const uvs = [];
  const indices = [];
  let distance = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    if (i > 0) distance += Math.hypot(p.x - prev.x, p.z - prev.z);
    const y = terrainHeight(p.x, p.z) + 0.075;
    positions.push(
      p.x + nx * width / 2, y, p.z + nz * width / 2,
      p.x - nx * width / 2, y, p.z - nz * width / 2,
    );
    uvs.push(distance / uvScale, 0, distance / uvScale, 1);
    if (i > 0) {
      const a = (i - 1) * 2;
      const b = a + 1;
      const c = i * 2;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeRoad(scene, mats, points, width, uvScale = 12) {
  const mesh = new THREE.Mesh(roadGeometry(points, width, uvScale), mats.asphalt);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

function addFenceLine(scene, mats, x1, z1, x2, z2, rng) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  const group = new THREE.Group();
  group.position.set(x1, terrainHeight(x1, z1), z1);
  group.rotation.y = Math.atan2(dx, dz);
  const posts = Math.max(3, Math.floor(length / 2.7));
  for (let i = 0; i <= posts; i++) {
    const z = (i / posts) * length;
    addBox(group, 0.12, 1.25, 0.12, mats.woodDark, 0, 0.62, z, rng.range(-0.04, 0.04), 0, rng.range(-0.05, 0.05), 0.5);
  }
  addBox(group, 0.08, 0.09, length, mats.wood, 0, 0.95, length / 2, 0, 0, 0, 0.8);
  addBox(group, 0.07, 0.08, length, mats.woodDark, 0, 0.55, length / 2, 0, 0, 0, 0.8);
  scene.add(group);
  return group;
}

function makeSky(scene, weather) {
  const geo = new THREE.SphereGeometry(1600, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uTop: { value: new THREE.Color(weather.skyTop) },
      uHorizon: { value: new THREE.Color(weather.skyHorizon) },
      uSmoke: { value: new THREE.Color(weather.skySmoke) },
      uSun: { value: new THREE.Color(weather.skySun) },
      uSunDir: { value: new THREE.Vector3(...weather.sunDir).normalize() },
      uCloud: { value: weather.cloudAmount },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uSmoke;
      uniform vec3 uSun;
      uniform vec3 uSunDir;
      uniform float uCloud;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, -0.08, 1.0);
        vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.65, h));
        float horizonGlow = exp(-max(h, 0.0) * 10.0) * 0.22;
        col += uSun * horizonGlow;
        vec2 skyUv = dir.xz / max(0.18, h + 0.18);
        float clouds = noise(skyUv * 1.6 + vec2(uTime * 0.0015, uTime * 0.0007));
        clouds = smoothstep(0.46, 0.75, clouds) * smoothstep(0.0, 0.25, h);
        col = mix(col, uSmoke, clouds * uCloud);
        float sun = pow(max(dot(dir, uSunDir), 0.0), 11.0);
        col += uSun * sun * 0.20;
        float band = sin((h * 48.0) + clouds * 3.0) * 0.002;
        col += band;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  return sky;
}

function addCylinderProp(scene, mats, x, z, rng) {
  const group = new THREE.Group();
  const r = rng.range(0.3, 0.5);
  const h = rng.range(0.75, 1.15);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), rng.chance(0.45) ? mats.rust : mats.oliveDark);
  drum.position.y = h / 2;
  group.add(drum);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.015, 0.035, 4, 10), mats.steelDark);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = h * 0.7;
  group.add(ring);
  group.position.set(x, terrainHeight(x, z), z);
  group.rotation.y = rng.range(0, Math.PI * 2);
  scene.add(group);
}

export class World {
  constructor(scene, mats, textures, fx, audio, weather) {
    this.scene = scene;
    this.mats = mats;
    this.textures = textures;
    this.fx = fx;
    this.audio = audio;
    this.weather = weather;
    this.targets = [];
    this.targetById = new Map();
    this.radarAlive = true;
    this.time = 0;
    this.firePositions = [];
    this.sceneryExclusions = [];
    this.pendingAA = [];
    this.basePos = new THREE.Vector3(WORLD.base.x, terrainHeight(WORLD.base.x, WORLD.base.z), WORLD.base.z);
    this.startPosition = new THREE.Vector3(
      WORLD.base.x,
      terrainHeight(WORLD.base.x, 707) + WORLD.startAltitude,
      707,
    );
    this.build();
  }

  build() {
    const scene = this.scene;
    const w = this.weather;
    scene.fog = new THREE.FogExp2(w.fogColor, w.fogDensity);
    scene.background = new THREE.Color(w.fogColor);
    this.sky = makeSky(scene, w);
    this.sky.position.copy(this.basePos);

    const ambient = new THREE.AmbientLight(w.ambientColor, w.ambientIntensity);
    scene.add(ambient);
    const hemi = new THREE.HemisphereLight(w.hemiSky, w.hemiGround, w.hemiIntensity);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(w.sunColor, w.sunIntensity);
    sun.position.set(w.sunDir[0] * 700, w.sunDir[1] * 700, w.sunDir[2] * 700);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(w.fillColor, w.fillIntensity);
    fill.position.set(280, 90, 420);
    scene.add(fill);
    this.lights = { ambient, hemi, sun, fill };

    this.buildTerrain();
    this.buildRoads();
    this.buildScenery();
    this.buildBase();
    this.buildFrontline();
    this.buildTargets();
    this.buildVegetation();
    this.buildFires();
    this.buildCraterScatter();
    this.optimizeStaticGeometry();
  }

  buildTerrain() {
    const w = this.weather;
    const size = WORLD.size;
    const segments = 180;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrainHeight(x, z);
      pos.setY(i, y);
      const n = Math.sin(x * 0.013 + z * 0.017) * 0.5 + Math.sin(x * 0.047 - z * 0.033) * 0.25;
      const dry = smoothstep(-0.2, 0.6, n);
      c.setHSL(0.125 + dry * 0.022, 0.19 + dry * 0.06, 0.46 + dry * 0.07 + (y - 3) * 0.004);
      const dirt = terrainHeight(x + 4, z + 2) - y;
      c.offsetHSL(0, 0, dirt * 0.12);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: this.textures.ground,
      vertexColors: true,
      color: w.groundTint,
      roughness: w.groundRoughness,
      metalness: w.groundMetalness,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.terrain = mesh;

    if (w.snowCover > 0) {
      const snow = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: this.textures.snowGround,
        color: 0xf4f8f8,
        roughness: 0.92,
        metalness: 0.01,
        transparent: true,
        opacity: w.snowCover,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }));
      snow.frustumCulled = false;
      snow.renderOrder = 1;
      this.scene.add(snow);
      this.snowCover = snow;
    }

    if (w.precipitation === 'rain') {
      const puddleGeo = new THREE.CircleGeometry(1, 18);
      puddleGeo.rotateX(-Math.PI / 2);
      const puddleMat = new THREE.MeshStandardMaterial({
        color: 0x25302f,
        roughness: 0.16,
        metalness: 0.55,
        transparent: true,
        opacity: 0.8,
      });
      const puddles = new THREE.InstancedMesh(puddleGeo, puddleMat, 26);
      const d = new THREE.Object3D();
      const prng = makeRNG(0x41a17);
      for (let i = 0; i < 26; i++) {
        const x = prng.range(-700, 700);
        const z = prng.range(-700, 600);
        const s = prng.range(2, 9);
        d.position.set(x, terrainHeight(x, z) + 0.09, z);
        d.scale.set(s, 1, s * prng.range(0.5, 1.1));
        d.rotation.y = prng.range(0, TAU);
        d.updateMatrix();
        puddles.setMatrixAt(i, d.matrix);
      }
      puddles.instanceMatrix.needsUpdate = true;
      puddles.frustumCulled = false;
      this.scene.add(puddles);
      this.puddles = puddles;
    }
  }

  buildRoads() {
    const main = [];
    for (let z = 860; z >= -940; z -= 16) {
      main.push({ x: roadCenterX(z), z });
    }
    makeRoad(this.scene, this.mats, main, 7.4, 14);

    const industrial = [];
    const start = { x: roadCenterX(-278), z: -278 };
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(start.x, 0, start.z),
      new THREE.Vector3(170, 0, -292),
      new THREE.Vector3(320, 0, -322),
      new THREE.Vector3(470, 0, -330),
    ]);
    for (let i = 0; i <= 34; i++) {
      const p = curve.getPoint(i / 34);
      industrial.push({ x: p.x, z: p.z });
    }
    makeRoad(this.scene, this.mats, industrial, 6.2, 11);

    const southern = [];
    const curve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(roadCenterX(330), 0, 330),
      new THREE.Vector3(-170, 0, 290),
      new THREE.Vector3(-325, 0, 205),
      new THREE.Vector3(-430, 0, 120),
    ]);
    for (let i = 0; i <= 30; i++) {
      const p = curve2.getPoint(i / 30);
      southern.push({ x: p.x, z: p.z });
    }
    makeRoad(this.scene, this.mats, southern, 5.3, 10);

    const bridgeRoad = [];
    const curve3 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(roadCenterX(-390), 0, -390),
      new THREE.Vector3(-260, 0, -405),
      new THREE.Vector3(-470, 0, -395),
      new THREE.Vector3(-618, 0, -384),
    ]);
    for (let i = 0; i <= 28; i++) {
      const p = curve3.getPoint(i / 28);
      bridgeRoad.push({ x: p.x, z: p.z });
    }
    makeRoad(this.scene, this.mats, bridgeRoad, 5.0, 10);

    const hqRoad = [];
    const curve4 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(roadCenterX(-570), 0, -570),
      new THREE.Vector3(80, 0, -600),
      new THREE.Vector3(30, 0, -690),
      new THREE.Vector3(-30, 0, -735),
    ]);
    for (let i = 0; i <= 24; i++) {
      const p = curve4.getPoint(i / 24);
      hqRoad.push({ x: p.x, z: p.z });
    }
    makeRoad(this.scene, this.mats, hqRoad, 4.7, 9);

    // utility poles along the western side of the main road
    const wirePoints = [];
    const poleMat = new THREE.LineBasicMaterial({ color: 0x1c1d19, transparent: true, opacity: 0.7 });
    for (let z = 740, i = 0; z > -850; z -= 95, i++) {
      const x = roadCenterX(z) + 11;
      const y = terrainHeight(x, z);
      const pole = createUtilityPole(i, this.mats);
      pole.position.set(x, y, z);
      pole.rotation.y = 0.03 * Math.sin(i);
      this.scene.add(pole);
      wirePoints.push({ x, y: y + 7.65, z, sag: 0 });
    }
    for (let i = 0; i < wirePoints.length - 1; i++) {
      const a = wirePoints[i];
      const b = wirePoints[i + 1];
      const geo = new THREE.BufferGeometry();
      const pts = [];
      for (let j = 0; j <= 8; j++) {
        const t = j / 8;
        pts.push(new THREE.Vector3(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 1.5,
          a.z + (b.z - a.z) * t,
        ));
      }
      geo.setFromPoints(pts);
      this.scene.add(new THREE.Line(geo, poleMat));
    }
  }

  buildBase() {
    const rng = makeRNG(0xba5e01);
    const camp = createBaseCamp(455, this.mats, rng);
    camp.position.copy(this.basePos);
    this.scene.add(camp);
    this.baseCamp = camp;
    // parked airframe on the rail
    const parked = createDroneModel('kub', this.mats);
    parked.position.set(0, 2.2, 9);
    parked.scale.multiplyScalar(0.8);
    parked.userData.noMerge = true;
    camp.add(parked);
    this.parkedDrone = parked;

    // revetment of sandbags and camouflage around the launch point
    for (let i = 0; i < 12; i++) {
      const angle = -0.7 + i * 0.13;
      addBox(camp, 2.1, 0.6, 0.8, this.mats.sandbag,
        Math.cos(angle) * 11, 0.5, 4 + Math.sin(angle) * 4.5, 0, -angle, 0, 1.2);
    }
    this.fx.addFire(new THREE.Vector3(this.basePos.x - 24, this.basePos.y + 0.6, this.basePos.z + 22), 0.35, { barrel: true });
  }

  buildScenery() {
    const rng = makeRNG(0x0f01d5);
    const ruins = [
      [-212, -94, 7.2, 8.5, 3.6], [-286, -84, 5.1, 7.4, 3.1], [-328, -252, 2.3, 9.0, 6.0],
      [-130, -214, 5.6, 8.2, 5.2], [-362, -108, 9.4, 7.1, 4.1], [-410, -234, 4.2, 8.2, 3.4],
      [-188, -318, 8.1, 6.3, 4.8], [-488, 150, 7.8, 7.2, 3.7], [-545, 210, 6.1, 6.8, 3.2],
      [-390, 308, 8.4, 7.8, 4.2], [180, -88, 6.3, 8.6, 3.8], [128, 46, 8.2, 7.5, 4.4],
      [344, 130, 5.5, 8.8, 3.1], [505, 220, 7.1, 7.2, 3.6], [610, -90, 8.7, 6.8, 4.9],
      [-92, 110, 6.6, 8.4, 3.5], [-22, 298, 8.2, 7.0, 4.1],
      [-242, -164, 7.4, 7.8, 4.3], [-194, -198, 6.5, 8.1, 5.1], [-350, -142, 8.8, 7.4, 3.8],
      [-302, -306, 6.2, 8.8, 4.4], [-438, -316, 9.1, 7.5, 5.6], [-282, -28, 6.7, 8.6, 3.4],
      [-388, -62, 7.9, 7.1, 4.9], [-162, -264, 5.8, 7.8, 3.7], [-508, 260, 8.5, 6.9, 4.2],
      [-604, 86, 7.2, 8.4, 3.4], [608, -248, 8.2, 7.2, 4.6], [332, -548, 6.6, 8.8, 3.9],
      [98, 162, 7.8, 6.7, 4.2], [-704, -118, 6.1, 7.6, 3.5],
      [-250, 20, 8.5, 7.4, 4.6], [-315, 70, 7.2, 8.2, 3.7], [-370, 135, 9.2, 7.0, 5.4],
      [-225, 145, 6.4, 8.0, 3.8], [-400, 230, 8.0, 6.6, 4.2],
    ];
    ruins.forEach(([x, z, w, d, h], i) => {
      const group = createRuinHouse(0x4000 + i * 97, this.mats, { w, d, h });
      group.position.set(x, terrainHeight(x, z) - 0.05, z);
      group.rotation.y = rng.range(-0.35, 0.35);
      this.scene.add(group);
      this.sceneryExclusions.push({ x, z, r: Math.max(w, d) * 0.65 + 4 });
    });
    // a larger residential ruin west of the central corridor
    const westApartment = createApartmentRuin(0x77aa31, this.mats);
    westApartment.position.set(-326, terrainHeight(-326, 174), 174);
    westApartment.rotation.y = 0.24;
    this.scene.add(westApartment);
    this.sceneryExclusions.push({ x: -326, z: 174, r: 17 });
    // industrial chimney and silos
    const chimney = createChimney(0x1234, this.mats);
    chimney.position.set(562, terrainHeight(562, -438), -438);
    this.scene.add(chimney);
    this.sceneryExclusions.push({ x: 562, z: -438, r: 8 });
    for (const [sx, sz, sr] of [[535, -410, 4.4], [520, -438, 3.4]]) {
      const silo = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, 10.5, 16), this.mats.metalDark);
      body.position.y = 5.25;
      silo.add(body);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(sr, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.mats.metal);
      cap.scale.y = 0.5;
      cap.position.y = 10.5;
      silo.add(cap);
      for (let j = 0; j < 3; j++) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(sr + 0.06, 0.08, 4, 18), this.mats.steelDark);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = 2 + j * 3.2;
        silo.add(hoop);
      }
      silo.position.set(sx, terrainHeight(sx, sz), sz);
      this.scene.add(silo);
      this.sceneryExclusions.push({ x: sx, z: sz, r: sr + 3 });
    }
    // communication / observation structures
    for (const [x, z, ry] of [[-52, -712, 0.4], [82, 704, -0.2]]) {
      const tower = createWatchtower(0x99aa, this.mats);
      tower.position.set(x, terrainHeight(x, z), z);
      tower.rotation.y = ry;
      this.scene.add(tower);
      this.sceneryExclusions.push({ x, z, r: 4 });
    }
    // fence lines around the village and supply areas
    const fences = [
      [-410, -90, -260, -78], [-225, -310, -122, -318], [390, -390, 500, -394],
      [-360, -210, -358, -300], [505, -270, 580, -270], [-460, 180, -380, 192],
      [-430, -12, -278, -2], [-392, 92, -304, 102],
    ];
    for (const [x1, z1, x2, z2] of fences) addFenceLine(this.scene, this.mats, x1, z1, x2, z2, rng);
    // a couple of larger industrial skeletons
    for (const [x, z, ry] of [[460, -476, 0.2], [525, -426, -0.5], [-512, -264, 0.4]]) {
      const shed = createWarehouse(seedFromString(`shed${x}`), this.mats);
      shed.position.set(x, terrainHeight(x, z), z);
      shed.rotation.y = ry;
      shed.scale.setScalar(0.7);
      this.scene.add(shed);
      this.sceneryExclusions.push({ x, z, r: 16 });
    }
    // burnt-out vehicles as landmarks
    const wrecks = [
      { make: createTank, x: 165, z: -314, ry: 0.7 },
      { make: createBMP, x: -97, z: -338, ry: -0.2 },
      { make: createTruck, x: 302, z: -150, ry: 1.9 },
      { make: createTruck, x: -420, z: -420, ry: 0.4 },
    ];
    wrecks.forEach((wreck, i) => {
      const group = wreck.make(0xdead + i * 31, this.mats);
      group.position.set(wreck.x, terrainHeight(wreck.x, wreck.z), wreck.z);
      group.rotation.y = wreck.ry;
      group.rotation.z = 0.04 * (i % 2 ? 1 : -1);
      this.scene.add(group);
      this.sceneryExclusions.push({ x: wreck.x, z: wreck.z, r: 4 });
      this.fx.addFire(new THREE.Vector3(wreck.x, terrainHeight(wreck.x, wreck.z) + 0.8, wreck.z), 0.24);
    });
    const cars = [
      [-92, 32, 0.4], [-318, -122, 1.8], [205, 355, -0.6], [486, -238, 0.9],
      [-528, -92, -1.1], [644, 42, 0.2],
    ];
    for (const [x, z, ry] of cars) {
      const car = createWreckCar(seedFromString(`car${x}`), this.mats);
      car.position.set(x, terrainHeight(x, z), z);
      car.rotation.y = ry;
      this.scene.add(car);
      this.sceneryExclusions.push({ x, z, r: 3.2 });
    }
    // concrete barriers, jersey blocks and a checkpoint
    for (let i = 0; i < 16; i++) {
      const x = roadCenterX(80) + (i % 2 ? 6 : -6);
      const z = 40 - i * 6;
      addBox(this.scene, 2.6, 0.7, 0.55, this.mats.concrete, x, terrainHeight(x, z) + 0.35, z, 0, 0.15, 0, 2);
    }
    // scattered shipping containers and oil drums
    for (let i = 0; i < 14; i++) {
      const x = rng.range(-650, 650);
      const z = rng.range(-800, 560);
      if (Math.hypot(x - 35, z - 690) < 200) continue;
      if (rng.chance(0.5)) {
        addBox(this.scene, rng.range(2, 5), rng.range(0.8, 1.4), rng.range(0.8, 1.4),
          rng.chance(0.5) ? this.mats.rust : this.mats.steelDark, x, terrainHeight(x, z) + 0.5, z,
          0, rng.range(0, TAU), 0, 1.2);
      }
    }
    // oil drums, pallets and fence stakes around the fuel depot
    for (let i = 0; i < 22; i++) {
      const x = 322 + rng.range(0, 58);
      const z = -300 - rng.range(0, 68);
      addCylinderProp(this.scene, this.mats, x, z, rng);
    }
  }

  buildFrontline() {
    const rng = makeRNG(0x7e4c11);
    const zLine = -492;
    for (let i = 0; i < 25; i++) {
      const x = -560 + i * 46;
      const z = zLine + Math.sin(i * 0.8) * 18;
      const y = terrainHeight(x, z);
      // sandbag fire bays
      for (let j = 0; j < 4; j++) {
        addBox(this.scene, 1.8, 0.48, 0.7, this.mats.sandbag,
          x + j * 1.5 - 2.2, y + 0.28, z, 0, rng.range(-0.15, 0.15), 0, 1.1);
      }
      if (i % 3 === 0) {
        for (let j = 0; j < 3; j++) {
          const tx = x + 8 + j * 4.3;
          const ty = terrainHeight(tx, z + 4);
          const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.6, 4), this.mats.concreteDark);
          tooth.position.set(tx, ty + 0.8, z + 4);
          tooth.rotation.y = Math.PI / 4;
          this.scene.add(tooth);
        }
      }
    }
    // narrow dark trench line and wire posts
    for (let i = 0; i < 12; i++) {
      const x = -470 + i * 88;
      const z = zLine - 15 + Math.sin(i) * 4;
      const y = terrainHeight(x, z);
      addBox(this.scene, 33, 0.08, 1.8, this.mats.charred, x, y + 0.1, z, 0, 0.04, 0, 3);
      for (let j = 0; j < 7; j++) {
        addBox(this.scene, 0.07, 0.9, 0.07, this.mats.antenna, x - 15 + j * 5, y + 0.45, z - 1.8);
      }
    }
    // anti-tank hedgehogs
    for (let i = 0; i < 20; i++) {
      const x = -690 + i * 69;
      const z = -548 + Math.sin(i * 2.1) * 12;
      const y = terrainHeight(x, z);
      const h = new THREE.Group();
      for (let a = 0; a < 3; a++) {
        addMesh(h, new THREE.CylinderGeometry(0.08, 0.1, 2.4, 5), this.mats.steelDark,
          0, 1.0, 0, 0.8, (a * TAU) / 3, 0.8);
      }
      h.position.set(x, y, z);
      h.rotation.y = rng.range(0, TAU);
      this.scene.add(h);
    }
  }

  buildTargets() {
    for (const def of TARGETS) this.buildTarget(def);
  }

  buildTarget(def) {
    const rng = makeRNG(seedFromString(def.id));
    const [x, z] = def.pos;
    const ground = terrainHeight(x, z);
    let group = null;
    if (def.kind === 'radar') group = createRadar(seedFromString(def.id), this.mats);
    else if (def.kind === 'fuel') group = createFuelDepot(seedFromString(def.id), this.mats);
    else if (def.kind === 'warehouse') group = createWarehouse(seedFromString(def.id), this.mats);
    else if (def.kind === 'ammo') group = createAmmoDump(seedFromString(def.id), this.mats);
    else if (def.kind === 'hq') group = createHQ(seedFromString(def.id), this.mats);
    else if (def.kind === 'depot') group = createSupplyPoint(seedFromString(def.id), this.mats);
    else if (def.kind === 'tank') group = createTank(seedFromString(def.id), this.mats);
    else if (def.kind === 'bmp') group = createBMP(seedFromString(def.id), this.mats);
    else if (def.kind === 'truck') group = createTruck(seedFromString(def.id), this.mats);
    else if (def.kind === 'zu23') group = createZu23(seedFromString(def.id), this.mats);
    else if (def.kind === 'manpads') group = createManpads(seedFromString(def.id), this.mats);
    else if (def.kind === 'infantry') group = new THREE.Group();
    else if (def.kind === 'apartment') group = createApartmentRuin(seedFromString(def.id), this.mats);
    else if (def.kind === 'church') group = createChurch(seedFromString(def.id), this.mats);
    else if (def.kind === 'bridge') group = createBridge(seedFromString(def.id), this.mats);
    if (!group) return;

    group.position.set(x, ground, z);
    group.rotation.y = def.heading ?? 0;
    this.scene.add(group);

    const size = group.userData.size ?? { w: 5, d: 5, h: 4 };
    const h = size.h ?? 4;
    const target = {
      def,
      id: def.id,
      kind: def.kind,
      type: def.type,
      name: def.name,
      short: def.short,
      note: def.note,
      value: def.value,
      hp: def.hp,
      maxHp: def.hp,
      radius: def.radius,
      hitHeight: Math.max(2.2, h + 1.5),
      group,
      ground: new THREE.Vector3(x, ground, z),
      aim: new THREE.Vector3(x, ground + h * 0.46, z),
      destroyed: false,
      active: true,
      ai: {
        cooldown: rng.range(1.5, 4),
        lock: 0,
        aimYaw: rng.range(-1, 1),
        aimPitch: 0,
        burst: 0,
        alert: false,
      },
      soldiers: [],
      killedSoldiers: 0,
      smoke: null,
    };
    if (def.kind === 'infantry') this.createInfantrySquad(target, def, rng);
    if (def.kind === 'zu23') {
      target.gun = group.userData.gun;
      target.mount = group.userData.mount;
      target.mount.userData.noMerge = true;
    }
    if (def.kind === 'manpads') {
      target.gunner = group.userData.gunner;
      target.launcher = group.userData.launcher;
      target.gunner.userData.noMerge = true;
    }
    if (def.kind === 'radar') {
      target.dish = group.userData.dish;
      target.dish.userData.noMerge = true;
    }
    if (def.kind === 'tank' || def.kind === 'bmp') {
      target.turret = group.userData.turret;
      target.turret.userData.noMerge = true;
    }
    if (def.kind === 'fuel') target.tanks = group.userData.tanks;

    this.targets.push(target);
    this.targetById.set(target.id, target);
  }

  createInfantrySquad(target, def, rng) {
    const count = def.soldiers ?? 3;
    const [cx, cz] = def.pos;
    target.group.visible = false;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + rng.range(-0.4, 0.4);
      const r = rng.range(1.2, 5.0);
      const x = cx + Math.cos(angle) * r;
      const z = cz + Math.sin(angle) * r;
      const soldier = createSoldier(seedFromString(def.id) + i * 13, this.mats);
      soldier.position.set(x, terrainHeight(x, z), z);
      soldier.rotation.y = rng.range(0, TAU);
      soldier.userData.noMerge = true;
      this.scene.add(soldier);
      const data = {
        group: soldier,
        home: new THREE.Vector3(x, 0, z),
        phase: rng.range(0, TAU),
        speed: 0,
        alive: true,
        deadTimer: 0,
        yaw: soldier.rotation.y,
        state: 'idle',
      };
      target.soldiers.push(data);
    }
    target.aim.set(cx, terrainHeight(cx, cz) + 0.9, cz);
  }

  buildVegetation() {
    const rng = makeRNG(0x71ee55);
    const placements = [];
    const shrubs = [];
    const treeAt = (x, z, scale = 1) => {
      if (Math.abs(x) > WORLD.half - 26 || Math.abs(z) > WORLD.half - 26) return;
      if (Math.hypot(x - WORLD.base.x, z - WORLD.base.z) < 150) return;
      if (Math.abs(z - (-492)) < 24 && Math.abs(x) < 580) return;
      if (Math.abs(x - roadCenterX(z)) < 9.5 && z > -950 && z < 870) return;
      const dx = x - 470, dz = z + 320;
      if (dx * dx + dz * dz < 190 * 190) return;
      for (const def of TARGETS) {
        if (Math.hypot(x - def.pos[0], z - def.pos[1]) < def.radius + 7) return;
      }
      for (const ex of this.sceneryExclusions) {
        if (Math.hypot(x - ex.x, z - ex.z) < ex.r + 2) return;
      }
      const y = terrainHeight(x, z);
      placements.push({ x, y, z, rot: rng.range(0, TAU), scale });
    };
    const shrubAt = (x, z, scale = 1) => {
      if (Math.abs(x) > WORLD.half - 18 || Math.abs(z) > WORLD.half - 18) return;
      if (Math.hypot(x - WORLD.base.x, z - WORLD.base.z) < 78) return;
      if (Math.abs(x - roadCenterX(z)) < 6.2 && z > -950 && z < 870) return;
      for (const def of TARGETS) {
        if (Math.hypot(x - def.pos[0], z - def.pos[1]) < def.radius + 2) return;
      }
      for (const ex of this.sceneryExclusions) {
        if (Math.hypot(x - ex.x, z - ex.z) < ex.r * 0.62) return;
      }
      shrubs.push({ x, y: terrainHeight(x, z), z, rot: rng.range(0, TAU), scale });
    };

    // Scattered stands, then dense treelines and copses.
    for (let i = 0; i < 880; i++) {
      const x = rng.range(-1000, 1000);
      const z = rng.range(-1000, 900);
      treeAt(x, z, rng.range(0.68, 1.38));
    }
    for (let i = 0; i < 190; i++) {
      const x = -930 + i * 9.8 + rng.range(-5, 5);
      treeAt(x, -706 + rng.range(-32, 32), rng.range(0.7, 1.22));
    }
    for (let i = 0; i < 135; i++) {
      const z = -340 + i * 9.4 + rng.range(-5, 5);
      treeAt(-785 + rng.range(-34, 34), z, rng.range(0.68, 1.12));
    }
    for (let i = 0; i < 110; i++) {
      const z = 320 + i * 6.1 + rng.range(-4, 4);
      treeAt(615 + rng.range(-28, 28), z, rng.range(0.68, 1.18));
    }
    for (let i = 0; i < 125; i++) {
      const x = -880 + i * 14 + rng.range(-6, 6);
      treeAt(x, 760 + rng.range(-34, 34), rng.range(0.7, 1.16));
    }
    // ring of dead forest at the edge of the sector
    for (let i = 0; i < 240; i++) {
      const a = rng.range(0, TAU);
      const rr = rng.range(900, 990);
      treeAt(Math.cos(a) * rr, Math.sin(a) * rr, rng.range(0.7, 1.2));
    }
    const groves = [
      [-560, 60, 62, 95], [240, 160, 54, 80], [430, -80, 46, 64], [-680, -470, 58, 105],
      [650, 560, 52, 86], [-205, 455, 44, 88], [520, 380, 46, 76], [-520, -100, 48, 78],
      [170, -755, 42, 70], [-315, 300, 38, 62], [760, -120, 36, 58], [-845, 220, 36, 58],
    ];
    for (const [cx, cz, n, r] of groves) {
      for (let i = 0; i < n; i++) {
        const a = rng.range(0, TAU);
        const rr = Math.sqrt(rng.next()) * r;
        treeAt(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, rng.range(0.68, 1.26));
      }
    }
    this.treePlacements = placements;
    this.trees = addTreeInstances(this.scene, this.mats, this.textures, placements, 0xaa7711);

    // Bare scrub fills the fields and hedgerows between them.
    for (let i = 0; i < 1900; i++) {
      shrubAt(rng.range(-1010, 1010), rng.range(-1010, 920), rng.range(0.32, 1.05));
    }
    const hedgeLines = [
      [-900, 320, -560, 360], [-430, 440, -80, 460], [230, 390, 610, 350],
      [-420, -75, -95, -60], [310, -125, 680, -105], [-730, -315, -470, -290],
      [105, -660, 470, -650], [530, 90, 850, 110], [-925, -570, -680, -545],
      [-80, 560, 220, 540], [700, 470, 900, 520], [-760, 60, -540, 80],
    ];
    for (const [x1, z1, x2, z2] of hedgeLines) {
      const length = Math.hypot(x2 - x1, z2 - z1);
      const count = Math.max(10, Math.ceil(length / 5.2));
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        shrubAt(
          x1 + (x2 - x1) * t + rng.range(-2.2, 2.2),
          z1 + (z2 - z1) * t + rng.range(-2.2, 2.2),
          rng.range(0.46, 1.12),
        );
      }
    }
    for (let i = 0; i < 26; i++) {
      const cx = rng.range(-920, 920);
      const cz = rng.range(-920, 820);
      for (let j = 0; j < 22; j++) {
        const a = rng.range(0, TAU);
        const rr = Math.sqrt(rng.next()) * rng.range(14, 45);
        shrubAt(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, rng.range(0.35, 1.0));
      }
    }
    this.shrubPlacements = shrubs;
    this.shrubs = addShrubInstances(this.scene, this.mats, shrubs, 0x19ab3);

    // Fallen timber and stumps among the surviving stands.
    const deadwood = [];
    for (let i = 0; i < placements.length; i += 10) {
      const p = placements[i];
      if (rng.chance(0.62)) deadwood.push({ x: p.x + rng.range(-3, 3), y: p.y, z: p.z + rng.range(-3, 3), rot: rng.range(0, TAU) });
    }
    for (let i = 0; i < 70; i++) {
      const p = placements[Math.floor(rng.next() * placements.length)];
      if (p) deadwood.push({ x: p.x + rng.range(-4, 4), y: p.y, z: p.z + rng.range(-4, 4), rot: rng.range(0, TAU) });
    }
    this.deadwood = addDeadwoodInstances(this.scene, this.mats, deadwood, 0xbadb01);

    // Grass and reeds.
    const grass = [];
    for (let i = 0; i < 9200; i++) {
      const x = rng.range(-1010, 1010);
      const z = rng.range(-1010, 920);
      if (Math.hypot(x - WORLD.base.x, z - WORLD.base.z) < 48) continue;
      if (Math.abs(x - roadCenterX(z)) < 4.3 && z > -950 && z < 870) continue;
      grass.push({ x, y: terrainHeight(x, z) + 0.015, z });
    }
    for (let i = 0; i < 2600; i++) {
      const x = rng.range(-950, 950);
      const z = rng.range(-950, 850);
      if (Math.hypot(x - WORLD.base.x, z - WORLD.base.z) < 48) continue;
      grass.push({ x, y: terrainHeight(x, z) + 0.016, z });
    }
    this.grass = addGrassInstances(this.scene, this.mats, grass, 0x5511);

    // Stones and brick rubble.
    const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x777265, roughness: 1, flatShading: true });
    const rockCount = 980;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const x = rng.range(-1010, 1010);
      const z = rng.range(-1010, 920);
      dummy.position.set(x, terrainHeight(x, z) + 0.1, z);
      const s = rng.range(0.22, 1.7);
      dummy.scale.set(s * rng.range(0.7, 1.5), s * rng.range(0.4, 0.8), s);
      dummy.rotation.set(rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU));
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      col.setHSL(rng.range(0.08, 0.15), rng.range(0.04, 0.14), rng.range(0.27, 0.44));
      rocks.setColorAt(i, col);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.instanceColor.needsUpdate = true;
    rocks.frustumCulled = false;
    this.scene.add(rocks);

    const shadows = [];
    for (const p of placements) {
      shadows.push({ x: p.x, z: p.z, y: p.y, r: Math.max(1.7, p.scale * 2.5), rot: rng.range(0, TAU) });
    }
    for (const t of this.targets) {
      shadows.push({ x: t.ground.x, z: t.ground.z, y: t.ground.y, r: Math.max(4, t.radius * 0.65), rot: 0 });
    }
    for (const ex of this.sceneryExclusions) {
      shadows.push({ x: ex.x, z: ex.z, y: terrainHeight(ex.x, ex.z), r: Math.max(2.4, ex.r * 0.7), rot: 0 });
    }
    this.contactShadows = addContactShadows(this.scene, this.textures, shadows, 0x000000, 0.22);
  }

  buildFires() {
    const fires = [
      [180, -122, 1.05], [-306, -118, 1.2], [433, -295, 1.3], [-32, -674, 0.82],
      [540, -444, 0.72], [-420, -420, 0.7], [55, 610, 0.48], [160, 280, 0.75],
      [-238, -172, 1.0], [-360, -158, 0.7], [-150, -452, 0.68], [238, -568, 0.72],
      [602, -208, 0.72], [-486, 238, 0.6], [34, -300, 0.54], [764, -360, 0.68],
      [604, 262, 0.58], [-688, -62, 0.56], [100, 430, 0.8], [-160, 520, 0.55], [310, 560, 0.62],
      [-300, 52, 0.95], [-360, 148, 0.7], [-330, 178, 0.55],
    ];
    for (const [x, z, scale] of fires) {
      this.fx.addFire(new THREE.Vector3(x, terrainHeight(x, z) + 0.4, z), scale);
    }
    // static smoke columns on the horizon
    for (const [x, z, s] of [[-760, -730, 0.85], [810, -160, 0.8], [710, -760, 0.7], [-850, 430, 0.65], [870, 340, 0.7]]) {
      this.fx.addSmokeColumn(new THREE.Vector3(x, terrainHeight(x, z) + 1, z), s);
    }
  }

  buildCraterScatter() {
    const rng = makeRNG(0xc4a7e2);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.crater,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
      color: 0x74644c,
    });
    const count = 96;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const x = rng.range(-850, 850);
      const z = rng.range(-880, 660);
      const s = rng.range(7, 26);
      dummy.position.set(x, terrainHeight(x, z) + 0.09, z);
      dummy.scale.set(s, 1, s * rng.range(0.7, 1.2));
      dummy.rotation.y = rng.range(0, TAU);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  optimizeStaticGeometry() {
    this.scene.updateMatrixWorld(true);
    const buckets = new Map();
    const remove = [];
    const isAnimated = (obj) => {
      let p = obj;
      while (p) {
        if (p.userData?.noMerge) return true;
        p = p.parent;
      }
      return false;
    };
    this.scene.traverse((obj) => {
      if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
      if (obj.isSprite || obj.isPoints || obj.isLine) return;
      if (obj.renderOrder !== 0) return;
      if (isAnimated(obj)) return;
      const mat = obj.material;
      if (!mat || Array.isArray(mat)) return;
      if (mat.transparent || mat.blending !== THREE.NormalBlending) return;
      if (mat.isShaderMaterial || mat.vertexColors) return;
      if (obj.geometry.morphAttributes && Object.keys(obj.geometry.morphAttributes).length) return;
      const attrs = Object.keys(obj.geometry.attributes);
      if (attrs.some((a) => !['position', 'normal', 'uv'].includes(a))) return;
      if (!obj.geometry.getAttribute('uv')) return;
      let bucket = buckets.get(mat);
      if (!bucket) {
        bucket = [];
        buckets.set(mat, bucket);
      }
      const geo = obj.geometry.clone();
      geo.applyMatrix4(obj.matrixWorld);
      bucket.push({ obj, geo });
    });
    let mergedCount = 0;
    for (const [material, entries] of buckets) {
      if (entries.length < 2) {
        for (const entry of entries) entry.geo.dispose();
        continue;
      }
      const geos = entries.map((entry) => entry.geo);
      const merged = mergeGeometries(geos);
      for (const geo of geos) geo.dispose();
      const mesh = new THREE.Mesh(merged, material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
      for (const entry of entries) remove.push(entry.obj);
      mergedCount += entries.length;
    }
    for (const obj of remove) {
      if (obj.parent) obj.parent.remove(obj);
    }
    this.mergedStaticMeshes = mergedCount;
  }

  targetDistance(target, drone) {
    if (!drone) return 99999;
    if (target.type === 'infantry' && target.soldiers.length) {
      let best = Infinity;
      for (const s of target.soldiers) {
        if (!s.alive) continue;
        const d = s.group.position.distanceTo(drone.position);
        if (d < best) best = d;
      }
      return best;
    }
    return target.aim.distanceTo(drone.position);
  }

  update(dt, time, game) {
    this.time = time;
    this.sky.position.set(game.camera.position.x, 0, game.camera.position.z);
    this.sky.material.uniforms.uTime.value = time;
    if (this.parkedDrone) this.parkedDrone.visible = game.mode === 'hangar';

    if (this.parkedDrone) {
      const prop = this.parkedDrone.userData.propeller;
      if (prop) prop.rotation.z += dt * 1.2;
    }

    for (const target of this.targets) {
      if (target.kind === 'infantry') this.updateInfantry(target, dt, game);
      if (target.destroyed) {
        this.updateDestroyed(target, dt, game);
        continue;
      }
      if (target.dish) target.dish.rotation.y += dt * 0.33;
      if (target.turret && game.drone && game.isFlying) {
        const dx = game.drone.position.x - target.group.position.x;
        const dz = game.drone.position.z - target.group.position.z;
        if (Math.hypot(dx, dz) < 450) {
          const desired = Math.atan2(-dx, -dz) - target.group.rotation.y;
          target.turret.rotation.y = damp(target.turret.rotation.y, desired, 1.2, dt);
        }
      }
      if ((target.kind === 'zu23' || target.kind === 'manpads') && game.isFlying && game.drone) {
        this.updateAA(target, dt, game);
      }
    }
  }

  updateInfantry(target, dt, game) {
    if (target.destroyed) return;
    const drone = game.drone;
    const droneDist = drone ? target.aim.distanceTo(drone.position) : 9999;
    let cx = 0, cz = 0, count = 0;
    for (const s of target.soldiers) {
      if (!s.alive) continue;
      const pos = s.group.position;
      const d = drone ? pos.distanceTo(drone.position) : 9999;
      const fleeing = drone && game.isFlying && d < 155 && drone.position.y < 180;
      let speed = 0;
      if (fleeing) {
        s.state = 'flee';
        const away = new THREE.Vector2(pos.x - drone.position.x, pos.z - drone.position.z);
        if (away.lengthSq() < 0.01) away.set(1, 0);
        away.normalize();
        const perp = new THREE.Vector2(-away.y, away.x);
        const zig = Math.sin(this.time * 5.5 + s.phase) * 0.85;
        const dir = away.multiplyScalar(1).add(perp.multiplyScalar(zig)).normalize();
        speed = 4.9;
        pos.x += dir.x * speed * dt;
        pos.z += dir.y * speed * dt;
        // keep them within their local patch
        const dx = pos.x - s.home.x;
        const dz = pos.z - s.home.z;
        const rad = Math.hypot(dx, dz);
        if (rad > 27) {
          pos.x -= dx * 0.045;
          pos.z -= dz * 0.045;
        }
        s.yaw = Math.atan2(-dir.x, -dir.y);
        s.group.rotation.y = damp(s.group.rotation.y, s.yaw, 5.5, dt);
      } else {
        s.state = 'idle';
        s.group.rotation.y += Math.sin(this.time * 0.6 + s.phase) * 0.06 * dt;
      }
      pos.y = terrainHeight(pos.x, pos.z);
      s.speed = speed;
      const legSwing = Math.sin(this.time * (fleeing ? 11 : 2) + s.phase) * (fleeing ? 0.8 : 0.12);
      s.group.userData.legL.rotation.x = legSwing;
      s.group.userData.legR.rotation.x = -legSwing;
      s.group.userData.armL.rotation.x = -legSwing * 0.7;
      s.group.userData.armR.rotation.x = legSwing * 0.5;
      s.group.userData.body.position.y = Math.abs(Math.sin(this.time * (fleeing ? 11 : 2) + s.phase)) * (fleeing ? 0.035 : 0.005);
      cx += pos.x; cz += pos.z; count++;
    }
    if (count > 0) {
      const ax = cx / count;
      const az = cz / count;
      target.aim.set(ax, terrainHeight(ax, az) + 0.9, az);
    }
    if (droneDist < 175 && !target.ai.alert && game.isFlying) {
      target.ai.alert = true;
      game.hud?.notify('PERSONNEL DISPERSING', 'warning');
    }
  }

  updateDestroyed(target, dt, game) {
    if (target.kind === 'fuel' || target.kind === 'ammo') {
      // handled as a chain event by Game; small secondary fire already emitted
    }
    if (target.destroyedAt === undefined) target.destroyedAt = this.time;
    const age = this.time - target.destroyedAt;
    if (target.turret) {
      target.turret.rotation.z = damp(target.turret.rotation.z, 0.25, 1.5, dt);
    }
    if (target.kind === 'infantry') {
      for (const s of target.soldiers) {
        if (!s.alive) {
          s.deadTimer += dt;
          s.group.rotation.z = damp(s.group.rotation.z, 1.35, 4.5, dt);
        }
      }
    }
    if (target.kind === 'radar' && age > 0.4) {
      target.dish.rotation.x = damp(target.dish.rotation.x, -0.85, 1.2, dt);
    }
  }

  hasLineOfSight(from, to) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dy = to.y - from.y;
    const horizontal = Math.hypot(dx, dz);
    const steps = Math.max(4, Math.min(36, Math.ceil(horizontal / 18)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = from.x + dx * t;
      const z = from.z + dz * t;
      const y = from.y + dy * t;
      if (terrainHeight(x, z) + 1.6 > y) return false;
    }
    return true;
  }

  updateAA(target, dt, game) {
    const drone = game.drone;
    const dist = this.targetDistance(target, drone);
    const radarAlive = this.radarAlive;
    const threat = game.progress?.threat ?? 1;
    const threatBoost = Math.max(0, threat - 1);
    const weatherAA = game.weather?.aa ?? 1;
    const evasion = drone?.evasion ?? 0;
    const from = new THREE.Vector3(target.group.position.x, target.group.position.y + 2.0, target.group.position.z);
    const hasLOS = this.hasLineOfSight(from, drone.position);
    if (!hasLOS) {
      target.ai.lock = Math.max(0, target.ai.lock - dt * 2.2);
      target.ai.cooldown = Math.max(target.ai.cooldown, 0.35);
      return;
    }
    if (target.kind === 'zu23') {
      const range = (radarAlive ? 445 : 340) * (1 + threatBoost * 0.22) * weatherAA;
      if (dist > range) {
        target.ai.cooldown = Math.max(target.ai.cooldown, 0.6);
        return;
      }
      const dx = drone.position.x - target.group.position.x;
      const dz = drone.position.z - target.group.position.z;
      const dy = drone.position.y - (target.group.position.y + 1.8);
      const desiredYaw = Math.atan2(-dx, -dz) - target.group.rotation.y;
      const desiredPitch = Math.atan2(dy, Math.hypot(dx, dz));
      target.ai.aimYaw = damp(target.ai.aimYaw, wrapAngle(desiredYaw), 5.8, dt);
      target.ai.aimPitch = damp(target.ai.aimPitch, clamp(desiredPitch, -0.1, 1.15), 5.4, dt);
      if (target.mount) target.mount.rotation.y = target.ai.aimYaw;
      if (target.gun) target.gun.rotation.x = target.ai.aimPitch;

      target.ai.cooldown -= dt;
      if (target.ai.cooldown <= 0) {
        target.group.updateMatrixWorld(true);
        const from = new THREE.Vector3(0, 0.55, -2.5);
        target.gun.localToWorld(from);
        game.audio?.gunfire(drone.position.distanceTo(from), 1);
        const accuracy = clamp((0.16 + (radarAlive ? 0.06 : 0) + threatBoost * 0.09 - dist / 5200) * weatherAA * (1 - evasion * 0.48), 0.025, 0.30);
        for (let i = 0; i < 5; i++) {
          const spread = 2.0 + dist * 0.014;
          const to = drone.position.clone();
          to.x += (Math.random() - 0.5) * spread;
          to.y += (Math.random() - 0.5) * spread * 0.6;
          to.z += (Math.random() - 0.5) * spread;
          this.fx.tracer(from, to, 0xff9b42, 0.07 + Math.random() * 0.04);
        }
        this.fx.muzzle(from, 0.9);
        game.aaWarningTimer = 0.9;
        if (Math.random() < accuracy) {
          game.damageDrone(4 + Math.random() * 6, 'ZU-23', from);
        }
        target.ai.cooldown = ((radarAlive ? 1.7 : 2.2) + Math.random() * 0.9) * (1 - Math.min(0.18, threatBoost * 0.15));
      }
    } else if (target.kind === 'manpads') {
      const range = (radarAlive ? 720 : 520) * (1 + threatBoost * 0.22) * weatherAA;
      if (dist > range) {
        target.ai.lock = Math.max(0, target.ai.lock - dt * 1.5);
        target.ai.cooldown = Math.max(0, target.ai.cooldown - dt);
        return;
      }
      const dx = drone.position.x - target.group.position.x;
      const dz = drone.position.z - target.group.position.z;
      const yaw = Math.atan2(-dx, -dz) - target.group.rotation.y;
      target.gunner.rotation.y = damp(target.gunner.rotation.y, yaw, 2.8, dt);
      target.ai.lock += dt * (1.18 - evasion * 0.48);
      target.ai.cooldown = Math.max(0, target.ai.cooldown - dt);
      const lockGoal = Math.max(2.0, 3.2 - threatBoost * 0.6);
      if (target.ai.lock > lockGoal && target.ai.cooldown <= 0 && game.missiles.length < 2) {
        game.enemyLaunchMissile(target);
        target.ai.lock = 0;
        target.ai.cooldown = 10.5;
      }
    }
  }

  // Called by Game when a target's HP reaches zero.
  markDestroyed(target, game, fromPos = null) {
    if (target.destroyed) return;
    target.destroyed = true;
    target.active = false;
    target.destroyedAt = this.time;
    if (target.kind === 'radar') {
      this.radarAlive = false;
      game.hud?.notify('SEARCH RADAR OFFLINE — AA ACCURACY DEGRADED', 'success');
    }
    if (target.kind === 'infantry') {
      for (const s of target.soldiers) this.killSoldier(s);
    }
    if (target.kind === 'zu23' && target.gun) target.gun.rotation.x = -0.2;
    if (target.kind === 'manpads' && target.gunner) target.gunner.rotation.z = 1.2;
    const firePos = target.aim.clone();
    firePos.y = target.ground.y + 1.0;
    const scale = target.kind === 'fuel' ? 1.7 : target.kind === 'tank' || target.kind === 'bmp' ? 0.55 : 0.45;
    target.smoke = this.fx.addFire(firePos, scale);
  }

  killSoldier(s) {
    if (!s.alive) return;
    s.alive = false;
    s.speed = 0;
    s.deadTimer = 0;
    s.group.userData.armL.rotation.x = -1.2;
    s.group.userData.armR.rotation.x = -0.7;
  }

  damageTarget(target, amount, fromPos) {
    if (target.destroyed) return false;
    target.hp -= amount;
    if (target.hp <= 0) target.hp = 0;
    return target.hp <= 0;
  }

  findTargetUnderReticle(camera, maxDistance = 1100) {
    const ndcCenter = new THREE.Vector2(0, 0);
    let best = null;
    let bestScore = Infinity;
    const v = new THREE.Vector3();
    for (const target of this.targets) {
      if (target.destroyed) continue;
      const dist = camera.position.distanceTo(target.aim);
      if (dist > maxDistance) continue;
      v.copy(target.aim).project(camera);
      if (v.z < -1 || v.z > 1) continue;
      const screenDist = Math.hypot(v.x - ndcCenter.x, v.y - ndcCenter.y);
      if (screenDist > 0.06) continue;
      const score = screenDist * 2 + dist / maxDistance * 0.1;
      if (score < bestScore) { bestScore = score; best = target; }
    }
    return best;
  }

  dispose() {
    this.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose?.();
      if (obj.material) {
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of materials) {
          if (!m.userData?.shared) m.dispose?.();
        }
      }
    });
  }
}
