import * as THREE from '../vendor/three.module.js';

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const angleDamp = (current, target, lambda, dt) =>
  current + wrapAngle(target - current) * (1 - Math.exp(-lambda * dt));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRNG(seed) {
  const next = mulberry32(seed);
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    sign: () => (next() < 0.5 ? -1 : 1),
  };
}

function hash2(x, y) {
  let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

export function valueNoise2(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm2(x, y, octaves = 4) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let i = 0; i < octaves; i++) {
    value += valueNoise2(x * frequency, y * frequency) * amplitude;
    frequency *= 2.03;
    amplitude *= 0.5;
  }
  return value;
}

export function terrainHeight(x, z) {
  let h = 1.2;
  h += fbm2(x * 0.0042 + 8.3, z * 0.0042 - 3.6, 4) * 8.0;
  h += Math.sin(x * 0.0061 + z * 0.0024) * 1.15;
  h += Math.cos(z * 0.0048 - x * 0.0017) * 0.85;
  h += fbm2(x * 0.019 - 2.1, z * 0.019 + 4.8, 2) * 0.45;
  // Broad ridges give the steppe relief, sight-line breaks and landmarks.
  h += 8.2 * Math.exp(-(((x + 560) / 255) ** 2 + ((z - 210) / 410) ** 2));
  h += 6.4 * Math.exp(-(((x - 615) / 280) ** 2 + ((z + 130) / 300) ** 2));
  h += 4.8 * Math.exp(-(((x + 70) / 215) ** 2 + ((z - 330) / 200) ** 2));
  h += 3.9 * Math.exp(-(((x - 330) / 180) ** 2 + ((z + 540) / 195) ** 2));
  h += 5.2 * Math.exp(-(((x + 840) / 300) ** 2 + ((z + 420) / 280) ** 2));
  // The forward operating base sits on a graded, almost level pad.
  const baseDist = Math.hypot(x - 35, z - 690);
  const flatten = 1 - smoothstep(95, 235, baseDist);
  h = lerp(h, 2.35 + x * 0.0012, flatten);
  return h;
}

export function roadCenterX(z) {
  return 28 + Math.sin(z * 0.0038 + 0.4) * 62 + Math.sin(z * 0.011 + 1.1) * 17;
}

export const formatMoney = (n) =>
  `${Math.max(0, Math.round(n)).toLocaleString('en-US')} ₽`;

export const formatNumber = (n) =>
  Math.max(0, Math.round(n)).toLocaleString('en-US');

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function formatSpeed(ms) {
  return Math.round(ms * 3.6);
}

export function headingFromYaw(yaw) {
  let deg = (-yaw * 180) / Math.PI;
  deg = ((deg % 360) + 360) % 360;
  return deg;
}

export function compassLabel(deg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(deg / 45) % 8];
}

export function distance2D(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function projectNDC(pos, camera, out = new THREE.Vector3()) {
  out.copy(pos).project(camera);
  return out;
}

export function mergeGeometries(geometries) {
  const attributeNames = ['position', 'normal', 'uv'];
  const totals = {};
  for (const name of attributeNames) {
    totals[name] = geometries.reduce(
      (sum, g) => sum + (g.getAttribute(name)?.array.length ?? 0),
      0,
    );
  }
  const arrays = {};
  for (const name of attributeNames) {
    arrays[name] = new Float32Array(totals[name]);
  }
  let vertexOffset = 0;
  let indexOffset = 0;
  let totalIndex = 0;
  for (const g of geometries) totalIndex += g.index ? g.index.count : g.getAttribute('position').count;
  const indices = new Uint32Array(totalIndex);
  for (const g of geometries) {
    const pos = g.getAttribute('position');
    for (const name of attributeNames) {
      const attr = g.getAttribute(name);
      if (attr) arrays[name].set(attr.array, vertexOffset * attr.itemSize);
    }
    const vertexCount = pos.count;
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices[indexOffset++] = g.index.array[i] + vertexOffset;
      }
    } else {
      for (let i = 0; i < vertexCount; i++) indices[indexOffset++] = i + vertexOffset;
    }
    vertexOffset += vertexCount;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(arrays.position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(arrays.normal, 3));
  if (totals.uv > 0) {
    merged.setAttribute('uv', new THREE.BufferAttribute(arrays.uv, 2));
  }
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

export function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose?.();
    if (obj.material) {
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of materials) {
        if (m.userData?.shared) continue;
        m.map?.dispose?.();
        m.dispose?.();
      }
    }
  });
}
