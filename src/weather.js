import * as THREE from '../vendor/three.module.js';

// Weather is chosen deterministically from the sortie count so the hangar
// forecast always matches the next flight, while each sortie looks different.
export const WEATHERS = [
  {
    id: 'fog',
    short: 'FOG',
    name: 'DENSE FOG',
    temp: '3°C',
    wind: 'LOW WIND',
    blurb: 'Dirty ground fog and residual smoke. Air defence sees badly, but so do you.',
    fogColor: 0x8c8979,
    fogDensity: 0.00148,
    skyTop: 0x4c5352,
    skyHorizon: 0xb0aa96,
    skySmoke: 0x5c5a50,
    skySun: 0xd9bd93,
    sunDir: [-0.55, 0.18, -0.82],
    cloudAmount: 0.30,
    ambientColor: 0x8f9487,
    ambientIntensity: 1.05,
    hemiSky: 0xcfd1c5,
    hemiGround: 0x514c3e,
    hemiIntensity: 2.05,
    sunColor: 0xeadec7,
    sunIntensity: 2.3,
    fillColor: 0x8a9285,
    fillIntensity: 0.95,
    exposure: 1.15,
    groundTint: 0xc9c0a6,
    groundRoughness: 1,
    groundMetalness: 0,
    snowCover: 0,
    precipitation: 'none',
    aa: 0.72,
    smoke: 1,
    missileSpeed: 62,
    windX: 1.2,
    windZ: 0.8,
  },
  {
    id: 'snow',
    short: 'SNOW',
    name: 'WET SNOW',
    temp: '-2°C',
    wind: 'GUSTING',
    blurb: 'Wet snow smothers the sector. Contrast is poor; the roads and fires are the only anchors.',
    fogColor: 0xa8b4b8,
    fogDensity: 0.0018,
    skyTop: 0x5a676c,
    skyHorizon: 0xc3cdcf,
    skySmoke: 0x77868a,
    skySun: 0xe1e9eb,
    sunDir: [-0.45, 0.22, -0.85],
    cloudAmount: 0.42,
    ambientColor: 0xa2aeb1,
    ambientIntensity: 1.1,
    hemiSky: 0xd9e0e2,
    hemiGround: 0x666b64,
    hemiIntensity: 2.1,
    sunColor: 0xf2f7f8,
    sunIntensity: 1.6,
    fillColor: 0x9aa6a8,
    fillIntensity: 0.8,
    exposure: 1.0,
    groundTint: 0xd4dcd9,
    groundRoughness: 0.9,
    groundMetalness: 0.02,
    snowCover: 0.77,
    precipitation: 'snow',
    aa: 0.62,
    smoke: 0.9,
    missileSpeed: 58,
    windX: 3.6,
    windZ: 1.5,
  },
  {
    id: 'rain',
    short: 'RAIN',
    name: 'COLD RAIN',
    temp: '1°C',
    wind: 'STRONG WIND',
    blurb: 'Cold rain and low cloud. The ground turns dark and reflective; missile crews struggle to hold a lock.',
    fogColor: 0x687270,
    fogDensity: 0.00185,
    skyTop: 0x2e393b,
    skyHorizon: 0x7b8580,
    skySmoke: 0x4a5455,
    skySun: 0xb4c1bf,
    sunDir: [-0.35, 0.08, -0.9],
    cloudAmount: 0.55,
    ambientColor: 0x7e8a86,
    ambientIntensity: 0.85,
    hemiSky: 0x9daaa7,
    hemiGround: 0x3b403b,
    hemiIntensity: 1.9,
    sunColor: 0xb9c6bf,
    sunIntensity: 1.7,
    fillColor: 0x7f8d8a,
    fillIntensity: 0.65,
    exposure: 1.04,
    groundTint: 0x78826f,
    groundRoughness: 0.62,
    groundMetalness: 0.08,
    snowCover: 0,
    precipitation: 'rain',
    aa: 0.56,
    smoke: 0.8,
    missileSpeed: 60,
    windX: 7.5,
    windZ: 3.2,
  },
  {
    id: 'smoke',
    short: 'SMOKE',
    name: 'SMOKE HAZE',
    temp: '6°C',
    wind: 'WEST WIND',
    blurb: 'A burning horizon under a copper sun. Ash falls over the sector and the smoke columns merge with the cloud deck.',
    fogColor: 0x8a6d55,
    fogDensity: 0.00162,
    skyTop: 0x3f3834,
    skyHorizon: 0xbf8f64,
    skySmoke: 0x684b38,
    skySun: 0xffb371,
    sunDir: [-0.8, 0.1, -0.55],
    cloudAmount: 0.48,
    ambientColor: 0x8c7a69,
    ambientIntensity: 1.0,
    hemiSky: 0xc0a58e,
    hemiGround: 0x4a4034,
    hemiIntensity: 1.95,
    sunColor: 0xffc07e,
    sunIntensity: 2.4,
    fillColor: 0x78685e,
    fillIntensity: 0.8,
    exposure: 1.17,
    groundTint: 0xb69b7a,
    groundRoughness: 0.95,
    groundMetalness: 0,
    snowCover: 0,
    precipitation: 'ash',
    aa: 0.66,
    smoke: 1.15,
    missileSpeed: 62,
    windX: 4.2,
    windZ: 1.8,
  },
  {
    id: 'dawn',
    short: 'CLEAR',
    name: 'COLD DAWN',
    temp: '5°C',
    wind: 'LIGHT WIND',
    blurb: 'The cloud breaks before sunrise. Long visibility cuts both ways: enemy gunners see you sooner.',
    fogColor: 0x909488,
    fogDensity: 0.00092,
    skyTop: 0x3d4b52,
    skyHorizon: 0xcfb28c,
    skySmoke: 0x53544d,
    skySun: 0xffd9a0,
    sunDir: [-0.7, 0.22, -0.62],
    cloudAmount: 0.2,
    ambientColor: 0x8f958b,
    ambientIntensity: 1.0,
    hemiSky: 0xd1d2c7,
    hemiGround: 0x534e40,
    hemiIntensity: 2.05,
    sunColor: 0xffd9a9,
    sunIntensity: 2.9,
    fillColor: 0x879a94,
    fillIntensity: 0.9,
    exposure: 1.12,
    groundTint: 0xc8bda1,
    groundRoughness: 1,
    groundMetalness: 0,
    snowCover: 0,
    precipitation: 'none',
    aa: 1.02,
    smoke: 0.9,
    missileSpeed: 68,
    windX: 2.0,
    windZ: 0.7,
  },
];

export function weatherForSortie(sorties) {
  return WEATHERS[((sorties % WEATHERS.length) + WEATHERS.length) % WEATHERS.length];
}

const TAU = Math.PI * 2;
function rand(a, b) { return a + Math.random() * (b - a); }

export class WeatherSystem {
  constructor(scene, preset, textures) {
    this.scene = scene;
    this.preset = preset;
    this.textures = textures;
    this.time = 0;
    this.rain = null;
    this.snow = null;
    this.dummyPositions = null;
    this._cam = new THREE.Vector3();
    if (preset.precipitation === 'rain') this.buildRain();
    else if (preset.precipitation === 'snow' || preset.precipitation === 'ash') this.buildSnow();
  }

  buildRain() {
    const count = 1300;
    this.rainCount = count;
    this.rainData = new Float32Array(count * 4); // ox, oy, oz, speed
    for (let i = 0; i < count; i++) {
      this.rainData[i * 4] = rand(-48, 48);
      this.rainData[i * 4 + 1] = rand(-20, 46);
      this.rainData[i * 4 + 2] = rand(-48, 48);
      this.rainData[i * 4 + 3] = rand(26, 42);
    }
    const positions = new Float32Array(count * 6);
    const geo = new THREE.BufferGeometry();
    this.rainPos = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.rainPos);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = new THREE.LineBasicMaterial({
      color: 0xb9c7c7,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true,
    });
    this.rain = new THREE.LineSegments(geo, mat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 20;
    this.scene.add(this.rain);
    this.rainGeometry = geo;
  }

  buildSnow() {
    const ash = this.preset.precipitation === 'ash';
    const count = ash ? 1050 : 2600;
    this.snowCount = count;
    this.snowData = new Float32Array(count * 5); // ox, oy, oz, speed, phase
    for (let i = 0; i < count; i++) {
      this.snowData[i * 5] = rand(-42, 42);
      this.snowData[i * 5 + 1] = rand(-15, 38);
      this.snowData[i * 5 + 2] = rand(-42, 42);
      this.snowData[i * 5 + 3] = ash ? rand(0.5, 1.4) : rand(1.2, 3.4);
      this.snowData[i * 5 + 4] = rand(0, TAU);
    }
    const positions = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    this.snowPositions = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.snowPositions);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = new THREE.PointsMaterial({
      map: this.textures.snow,
      color: ash ? 0x6f665b : 0xe6eef1,
      size: ash ? 0.22 : 0.32,
      sizeAttenuation: true,
      transparent: true,
      opacity: ash ? 0.68 : 0.9,
      alphaTest: 0.02,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true,
    });
    this.snow = new THREE.Points(geo, mat);
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 21;
    this.scene.add(this.snow);
    this.snowGeometry = geo;
  }

  update(dt, camera) {
    this.time += dt;
    const windX = this.preset.windX;
    const windZ = this.preset.windZ;
    if (this.rain) {
      const d = this.rainData;
      const p = this.rainPos.array;
      for (let i = 0; i < this.rainCount; i++) {
        const i4 = i * 4;
        d[i4] += windX * dt;
        d[i4 + 1] -= d[i4 + 3] * dt;
        d[i4 + 2] += windZ * dt;
        if (d[i4 + 1] < -22) {
          d[i4 + 1] = rand(30, 48);
          d[i4] = rand(-48, 48);
          d[i4 + 2] = rand(-48, 48);
        }
        if (d[i4] > 48) d[i4] -= 96;
        if (d[i4] < -48) d[i4] += 96;
        if (d[i4 + 2] > 48) d[i4 + 2] -= 96;
        if (d[i4 + 2] < -48) d[i4 + 2] += 96;
        const x = camera.position.x + d[i4];
        const y = camera.position.y + d[i4 + 1];
        const z = camera.position.z + d[i4 + 2];
        const i6 = i * 6;
        p[i6] = x;
        p[i6 + 1] = y;
        p[i6 + 2] = z;
        p[i6 + 3] = x + windX * 0.022;
        p[i6 + 4] = y - 1.5 - d[i4 + 3] * 0.012;
        p[i6 + 5] = z + windZ * 0.022;
      }
      this.rainPos.needsUpdate = true;
    }
    if (this.snow) {
      const d = this.snowData;
      const p = this.snowPositions.array;
      const ash = this.preset.precipitation === 'ash';
      for (let i = 0; i < this.snowCount; i++) {
        const i5 = i * 5;
        const phase = d[i5 + 4];
        d[i5] += (windX * (ash ? 0.22 : 0.55) + Math.sin(this.time * 0.7 + phase) * 0.35) * dt;
        d[i5 + 1] -= d[i5 + 3] * dt;
        d[i5 + 2] += (windZ * (ash ? 0.22 : 0.5) + Math.cos(this.time * 0.55 + phase) * 0.25) * dt;
        if (d[i5 + 1] < -16) {
          d[i5 + 1] = rand(28, 42);
          d[i5] = rand(-42, 42);
          d[i5 + 2] = rand(-42, 42);
        }
        if (d[i5] > 42) d[i5] -= 84;
        if (d[i5] < -42) d[i5] += 84;
        if (d[i5 + 2] > 42) d[i5 + 2] -= 84;
        if (d[i5 + 2] < -42) d[i5 + 2] += 84;
        p[i * 3] = camera.position.x + d[i5];
        p[i * 3 + 1] = camera.position.y + d[i5 + 1];
        p[i * 3 + 2] = camera.position.z + d[i5 + 2];
      }
      this.snowPositions.needsUpdate = true;
    }
  }

  dispose() {
    if (this.rain) {
      this.scene.remove(this.rain);
      this.rainGeometry.dispose();
      this.rain.material.dispose();
      this.rain = null;
    }
    if (this.snow) {
      this.scene.remove(this.snow);
      this.snowGeometry.dispose();
      this.snow.material.dispose();
      this.snow = null;
    }
  }
}
