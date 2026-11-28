import * as THREE from '../vendor/three.module.js';
import { clamp } from './utils.js';

const TAU = Math.PI * 2;

function rand(a, b) { return a + Math.random() * (b - a); }

function colorArray(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

const C = {
  smoke0: colorArray(0x24231f),
  smoke1: colorArray(0x777367),
  smoke2: colorArray(0x999487),
  dust0: colorArray(0x5b5142),
  dust1: colorArray(0x9b8c71),
  fire0: colorArray(0xffd58a),
  fire1: colorArray(0xff6b1a),
  fire2: colorArray(0xff2d00),
  spark0: colorArray(0xfff1b0),
  spark1: colorArray(0xff7b25),
  flare0: colorArray(0xfffbd8),
  flare1: colorArray(0xffa63d),
  debris0: colorArray(0x3b3328),
  debris1: colorArray(0x6f604b),
};

class ParticlePool {
  constructor(scene, texture, capacity, blending, fogDensity, renderer) {
    this.capacity = capacity;
    this.cursor = 0;
    this._dbs = new THREE.Vector2();
    this.renderer = renderer;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.colA = new Float32Array(capacity * 3);
    this.colB = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.sizeA = new Float32Array(capacity);
    this.sizeB = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.lift = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.wind = new Float32Array(capacity);
    this.fadeIn = new Float32Array(capacity);
    this.fadeOut = new Float32Array(capacity);
    this.flicker = new Float32Array(capacity);

    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    this.sizes = this.aSize.array;
    this.alphas = this.aAlpha.array;
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('particleColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uPixelScale: { value: 500 },
        uFogColor: { value: new THREE.Color(0x8f8d7e) },
        uFogDensity: { value: fogDensity },
      },
      vertexShader: /* glsl */`
        attribute vec3 particleColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vDepth;
        uniform float uPixelScale;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float depth = max(1.0, -mv.z);
          gl_PointSize = clamp(aSize * uPixelScale / depth, 1.0, 450.0);
          vColor = particleColor;
          vAlpha = aAlpha;
          vDepth = depth;
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vDepth;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
          vec3 col = mix(vColor, uFogColor, fog * 0.62);
          gl_FragColor = vec4(col, tex.a * vAlpha);
          if (gl_FragColor.a < 0.003) discard;
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = blending === THREE.AdditiveBlending ? 14 : 12;
    scene.add(this.points);
    this.geometry = geo;
  }

  spawn(o) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const i3 = i * 3;
    const pos = o.pos;
    this.pos[i3] = pos.x;
    this.pos[i3 + 1] = pos.y;
    this.pos[i3 + 2] = pos.z;
    this.vel[i3] = o.vx ?? 0;
    this.vel[i3 + 1] = o.vy ?? 0;
    this.vel[i3 + 2] = o.vz ?? 0;
    this.colA[i3] = o.colorA[0];
    this.colA[i3 + 1] = o.colorA[1];
    this.colA[i3 + 2] = o.colorA[2];
    this.colB[i3] = o.colorB[0];
    this.colB[i3 + 1] = o.colorB[1];
    this.colB[i3 + 2] = o.colorB[2];
    this.life[i] = o.life;
    this.maxLife[i] = o.life;
    this.sizeA[i] = o.sizeA;
    this.sizeB[i] = o.sizeB ?? o.sizeA;
    this.alpha[i] = o.alpha ?? 1;
    this.drag[i] = o.drag ?? 0.4;
    this.lift[i] = o.lift ?? 0;
    this.gravity[i] = o.gravity ?? 0;
    this.wind[i] = o.wind ?? 0;
    this.fadeIn[i] = o.fadeIn ?? 0.06;
    this.fadeOut[i] = o.fadeOut ?? 0.7;
    this.flicker[i] = o.flicker ?? 0;
  }

  update(dt, camera, time) {
    const sizeArr = this.sizes;
    const alphaArr = this.alphas;
    const posAttr = this.aPos;
    const colAttr = this.aCol;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) {
        if (alphaArr[i] !== 0) {
          alphaArr[i] = 0;
          sizeArr[i] = 0;
        }
        continue;
      }
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        alphaArr[i] = 0;
        sizeArr[i] = 0;
        continue;
      }
      const i3 = i * 3;
      const age = 1 - this.life[i] / this.maxLife[i];
      const drag = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= drag;
      this.vel[i3 + 1] *= drag;
      this.vel[i3 + 2] *= drag;
      this.vel[i3 + 1] += this.lift[i] * dt;
      this.vel[i3 + 1] -= this.gravity[i] * dt;
      this.vel[i3] += this.wind[i] * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const a = this.colA[i3] + (this.colB[i3] - this.colA[i3]) * age;
      const b = this.colA[i3 + 1] + (this.colB[i3 + 1] - this.colA[i3 + 1]) * age;
      const c = this.colA[i3 + 2] + (this.colB[i3 + 2] - this.colA[i3 + 2]) * age;
      this.col[i3] = a;
      this.col[i3 + 1] = b;
      this.col[i3 + 2] = c;
      sizeArr[i] = this.sizeA[i] + (this.sizeB[i] - this.sizeA[i]) * age;
      let alpha = this.alpha[i];
      if (age < this.fadeIn[i]) alpha *= age / this.fadeIn[i];
      if (age > this.fadeOut[i]) alpha *= clamp(1 - (age - this.fadeOut[i]) / (1 - this.fadeOut[i]), 0, 1);
      if (this.flicker[i] > 0) alpha *= 0.68 + Math.sin(time * 17 + i * 2.17) * 0.18 + Math.sin(time * 7.3 + i) * 0.1;
      alphaArr[i] = alpha;
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
    this.renderer.getDrawingBufferSize(this._dbs);
    this.material.uniforms.uPixelScale.value =
      this._dbs.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
}

class TracerPool {
  constructor(scene, capacity = 220) {
    this.capacity = capacity;
    this.cursor = 0;
    this._dbs = new THREE.Vector2();
    this.items = new Array(capacity).fill(null).map(() => ({
      active: false, a: new THREE.Vector3(), b: new THREE.Vector3(),
      life: 0, maxLife: 1, color: new THREE.Color(),
    }));
    this.positions = new Float32Array(capacity * 6);
    this.colors = new Float32Array(capacity * 6);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.lines = new THREE.LineSegments(geo, mat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 15;
    scene.add(this.lines);
  }

  fire(a, b, color = 0xff9b42, life = 0.09) {
    const item = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.capacity;
    item.active = true;
    item.a.copy(a);
    item.b.copy(b);
    item.life = life;
    item.maxLife = life;
    item.color.setHex(color);
  }

  update(dt) {
    for (let i = 0; i < this.capacity; i++) {
      const item = this.items[i];
      const i6 = i * 6;
      if (!item.active) {
        for (let j = 0; j < 6; j++) this.positions[i6 + j] = 0;
        continue;
      }
      item.life -= dt;
      if (item.life <= 0) {
        item.active = false;
        for (let j = 0; j < 6; j++) this.positions[i6 + j] = 0;
        continue;
      }
      const fade = item.life / item.maxLife;
      this.positions[i6] = item.a.x;
      this.positions[i6 + 1] = item.a.y;
      this.positions[i6 + 2] = item.a.z;
      this.positions[i6 + 3] = item.b.x;
      this.positions[i6 + 4] = item.b.y;
      this.positions[i6 + 5] = item.b.z;
      for (let j = 0; j < 2; j++) {
        this.colors[i6 + j * 3] = item.color.r * fade * 2.4;
        this.colors[i6 + j * 3 + 1] = item.color.g * fade * 2.4;
        this.colors[i6 + j * 3 + 2] = item.color.b * fade * 2.4;
      }
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}

export class FX {
  constructor(scene, textures, renderer, fogDensity) {
    this.scene = scene;
    this.textures = textures;
    this.renderer = renderer;
    this.smoke = new ParticlePool(scene, textures.smoke, 3200, THREE.NormalBlending, fogDensity, renderer);
    this.fire = new ParticlePool(scene, textures.glow, 1700, THREE.AdditiveBlending, fogDensity, renderer);
    this.tracers = new TracerPool(scene, 240);
    this.emitters = [];
    this.shockwaves = [];
    this.lights = [];
    for (let i = 0; i < 5; i++) {
      const l = new THREE.PointLight(0xff7a32, 0, 70, 2);
      l.visible = false;
      scene.add(l);
      this.lights.push({ light: l, life: 0, maxLife: 0, intensity: 0 });
    }
    this.lightCursor = 0;
    this.shakeAmp = 0;
    this.shakeTime = 0;
    this.shakeDuration = 0;
    this.time = 0;
    this.camera = null;
    this.shockGeo = new THREE.RingGeometry(0.82, 1, 52);
    this.shockGeo.rotateX(-Math.PI / 2);
    this.fireLightCount = 0;
  }

  addFire(pos, scale = 1, opts = {}) {
    const emitter = {
      pos: pos.clone(),
      scale,
      smokeRate: (opts.smokeOnly ? 8 : 13) * scale,
      fireRate: opts.smokeOnly ? 0 : 17 * scale,
      smokeAcc: 0,
      fireAcc: 0,
      life: Infinity,
      light: null,
      barrel: !!opts.barrel,
      smokeOnly: !!opts.smokeOnly,
      phase: Math.random() * 10,
      flames: [],
    };
    if (!opts.smokeOnly) {
      if (scale >= 0.42 && this.fireLightCount < 6) {
        const light = new THREE.PointLight(0xff7b31, 52 * scale, 58 * scale, 2);
        light.position.copy(pos);
        light.position.y += 1.2;
        this.scene.add(light);
        emitter.light = light;
        emitter.lightBase = 52 * scale;
        this.fireLightCount += 1;
      }
      const glowMat = new THREE.SpriteMaterial({
        map: this.textures.glow,
        color: 0xff7d32,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      const glowSprite = new THREE.Sprite(glowMat);
      glowSprite.position.copy(pos);
      glowSprite.position.y += 1.0 * scale;
      glowSprite.scale.set(11 * scale, 7 * scale, 1);
      glowSprite.renderOrder = 12;
      this.scene.add(glowSprite);
      emitter.flames.push({ sprite: glowSprite, phase: Math.random() * 10, baseW: 11 * scale, baseH: 7 * scale, baseY: pos.y + 1.0 * scale, glow: true });
      const flameCount = scale > 0.8 ? 2 : 1;
      for (let i = 0; i < flameCount; i++) {
        const mat = new THREE.SpriteMaterial({
          map: this.textures.flame,
          color: i === 0 ? 0xfff1c0 : i === 1 ? 0xffc061 : 0xff6f24,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: true,
        });
        const sprite = new THREE.Sprite(mat);
        const ox = rand(-1.1, 1.1) * scale;
        const oz = rand(-1.1, 1.1) * scale;
        const baseY = pos.y + rand(0.5, 2.1) * scale;
        const w = rand(2.6, 4.8) * scale;
        const h = rand(4.0, 7.2) * scale;
        sprite.position.set(pos.x + ox, baseY + h * 0.35, pos.z + oz);
        sprite.scale.set(w, h, 1);
        sprite.renderOrder = 13;
        this.scene.add(sprite);
        emitter.flames.push({ sprite, phase: Math.random() * 10, baseW: w, baseH: h, baseY: baseY + h * 0.35 });
      }
    }
    this.emitters.push(emitter);
    return emitter;
  }

  addSmokeColumn(pos, scale = 1) {
    return this.addFire(pos, scale, { smokeOnly: true });
  }

  muzzle(pos, scale = 1) {
    for (let i = 0; i < 3; i++) {
      this.fire.spawn({
        pos,
        vx: rand(-4, 4), vy: rand(0, 5), vz: rand(-4, 4),
        sizeA: rand(0.6, 1.6) * scale, sizeB: rand(1.8, 3.0) * scale,
        life: rand(0.07, 0.18), alpha: 0.95,
        colorA: C.fire0, colorB: C.fire1, drag: 4, lift: 0, gravity: 0,
        fadeIn: 0.01, fadeOut: 0.2,
      });
    }
  }

  tracer(a, b, color, life) {
    this.tracers.fire(a, b, color, life);
  }

  dust(pos, scale = 1, count = 5) {
    for (let i = 0; i < count; i++) {
      const p = pos.clone();
      p.x += rand(-0.8, 0.8) * scale;
      p.y += rand(0.1, 1.3) * scale;
      p.z += rand(-0.8, 0.8) * scale;
      this.smoke.spawn({
        pos: p,
        vx: rand(-1.8, 1.8) * scale, vy: rand(0.5, 2.5) * scale, vz: rand(-1.8, 1.8) * scale,
        sizeA: rand(1.2, 2.2) * scale, sizeB: rand(4, 7) * scale,
        life: rand(1.6, 3.4), alpha: rand(0.35, 0.6),
        colorA: C.dust0, colorB: C.dust1, drag: 1.6, lift: 0.6, wind: 1.3,
        fadeIn: 0.05, fadeOut: 0.45,
      });
    }
  }

  damageSmoke(pos) {
    this.smoke.spawn({
      pos: pos.clone(),
      vx: rand(-0.4, 0.4), vy: rand(0.3, 1.4), vz: rand(-0.4, 0.4),
      sizeA: rand(0.6, 1.2), sizeB: rand(2.5, 4.5), life: rand(1.2, 2.5), alpha: 0.45,
      colorA: C.smoke0, colorB: C.smoke1, drag: 1.3, lift: 0.6, wind: 1.2,
      fadeIn: 0.03, fadeOut: 0.4,
    });
  }

  sparkHit(pos) {
    for (let i = 0; i < 10; i++) {
      this.fire.spawn({
        pos,
        vx: rand(-9, 9), vy: rand(-2, 10), vz: rand(-9, 9),
        sizeA: rand(0.15, 0.45), sizeB: rand(0.1, 0.3),
        life: rand(0.25, 0.8), alpha: 1,
        colorA: C.spark0, colorB: C.spark1, drag: 1.2, gravity: 12, fadeIn: 0.01, fadeOut: 0.4,
      });
    }
  }

  explosion(pos, scale = 1) {
    const s = clamp(scale, 0.35, 2.6);
    const cameraDist = this.camera ? this.camera.position.distanceTo(pos) : 500;
    this.addShake(clamp(2.4 - cameraDist / 500, 0.15, 1.7) * s, 0.65);
    // fireball
    for (let i = 0; i < Math.floor(28 * s); i++) {
      const p = pos.clone().add(new THREE.Vector3(rand(-2, 2) * s, rand(-1, 2) * s, rand(-2, 2) * s));
      this.fire.spawn({
        pos: p,
        vx: rand(-11, 11) * s, vy: rand(1, 13) * s, vz: rand(-11, 11) * s,
        sizeA: rand(2.5, 6.0) * s, sizeB: rand(6, 13) * s,
        life: rand(0.35, 1.0), alpha: rand(0.8, 1.0),
        colorA: C.fire0, colorB: C.fire2, drag: 2.2, lift: 2.4,
        fadeIn: 0.02, fadeOut: 0.4, flicker: 1,
      });
    }
    // black smoke
    for (let i = 0; i < Math.floor(30 * s); i++) {
      const p = pos.clone().add(new THREE.Vector3(rand(-4, 4) * s, rand(0, 4) * s, rand(-4, 4) * s));
      this.smoke.spawn({
        pos: p,
        vx: rand(-4, 4) * s, vy: rand(2, 8) * s, vz: rand(-4, 4) * s,
        sizeA: rand(2.5, 5) * s, sizeB: rand(8, 17) * s,
        life: rand(4, 9), alpha: rand(0.55, 0.9),
        colorA: C.smoke0, colorB: C.smoke1, drag: 1.0, lift: rand(0.2, 1.0), wind: 1.8,
        fadeIn: 0.04, fadeOut: 0.5,
      });
    }
    // sparks and debris
    for (let i = 0; i < Math.floor(50 * s); i++) {
      const p = pos.clone();
      this.fire.spawn({
        pos: p,
        vx: rand(-24, 24) * s, vy: rand(2, 30) * s, vz: rand(-24, 24) * s,
        sizeA: rand(0.18, 0.55), sizeB: rand(0.08, 0.22),
        life: rand(0.5, 1.8), alpha: 1,
        colorA: C.spark0, colorB: C.spark1, drag: 0.35, gravity: 24,
        fadeIn: 0.01, fadeOut: 0.4,
      });
    }
    for (let i = 0; i < Math.floor(16 * s); i++) {
      const p = pos.clone();
      this.smoke.spawn({
        pos: p,
        vx: rand(-13, 13) * s, vy: rand(0, 16) * s, vz: rand(-13, 13) * s,
        sizeA: rand(0.3, 1.0), sizeB: rand(0.4, 1.2),
        life: rand(1, 2.6), alpha: 0.9,
        colorA: C.debris0, colorB: C.debris1, drag: 0.4, gravity: 20,
        fadeIn: 0.01, fadeOut: 0.9,
      });
    }
    // flash light
    const slot = this.lights[this.lightCursor];
    this.lightCursor = (this.lightCursor + 1) % this.lights.length;
    slot.light.position.copy(pos);
    slot.light.position.y += 1.5;
    slot.light.visible = true;
    slot.light.intensity = 560 * s;
    slot.life = slot.maxLife = 0.32;
    slot.intensity = 560 * s;
    // shockwave
    if (this.shockwaves.length < 8) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc77b3e, transparent: true, opacity: 0.23,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(this.shockGeo, mat);
      ring.position.copy(pos);
      ring.position.y += 0.35;
      ring.scale.setScalar(1);
      ring.renderOrder = 13;
      this.scene.add(ring);
      this.shockwaves.push({ mesh: ring, life: 0.62, maxLife: 0.62, maxScale: 6 + 16 * s });
    }
    // secondary dust skirt
    this.dust(pos, s * 2.0, Math.floor(12 * s));
  }

  flare(pos, velocity) {
    for (let i = 0; i < 3; i++) {
      this.fire.spawn({
        pos,
        vx: velocity.x + rand(-4, 4), vy: velocity.y + rand(-4, 4), vz: velocity.z + rand(-4, 4),
        sizeA: rand(1.5, 3.0), sizeB: rand(0.4, 1.0),
        life: rand(0.2, 0.55), alpha: 1,
        colorA: C.flare0, colorB: C.flare1, drag: 1.5, gravity: 5,
        fadeIn: 0.01, fadeOut: 0.2, flicker: 1,
      });
    }
    this.smoke.spawn({
      pos: pos.clone(),
      vx: velocity.x * 0.2, vy: velocity.y * 0.2 + 1, vz: velocity.z * 0.2,
      sizeA: 1.5, sizeB: 4.5, life: rand(1.2, 2.2), alpha: 0.5,
      colorA: C.smoke2, colorB: C.smoke1, drag: 1.0, lift: 0.4, wind: 1,
      fadeIn: 0.04, fadeOut: 0.4,
    });
  }

  missileTrail(pos) {
    this.smoke.spawn({
      pos,
      vx: rand(-0.5, 0.5), vy: rand(0, 0.5), vz: rand(-0.5, 0.5),
      sizeA: rand(0.9, 1.8), sizeB: rand(3.5, 6), life: rand(1.5, 3.2), alpha: 0.55,
      colorA: C.smoke2, colorB: C.smoke1, drag: 0.5, lift: 0.8, wind: 1.2,
      fadeIn: 0.02, fadeOut: 0.45,
    });
    if (Math.random() < 0.55) {
      this.fire.spawn({
        pos: pos.clone(),
        vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: rand(-0.5, 0.5),
        sizeA: rand(0.7, 1.4), sizeB: rand(0.1, 0.3), life: rand(0.1, 0.22), alpha: 1,
        colorA: C.fire0, colorB: C.fire2, drag: 2, gravity: 0, fadeIn: 0.01, fadeOut: 0.2,
      });
    }
  }

  addShake(amount, duration) {
    if (amount <= this.shakeAmp && this.shakeTime > 0) return;
    this.shakeAmp = Math.max(this.shakeAmp, amount);
    this.shakeDuration = Math.max(this.shakeDuration, duration);
    this.shakeTime = this.shakeDuration;
  }

  getShakeOffset(time) {
    if (this.shakeTime <= 0) return new THREE.Vector3();
    const t = this.shakeTime / this.shakeDuration;
    const amp = this.shakeAmp * t * t;
    return new THREE.Vector3(
      Math.sin(time * 87.3) * amp,
      Math.cos(time * 71.7) * amp * 0.65,
      Math.sin(time * 63.1) * amp * 0.4,
    );
  }

  update(dt, camera, time) {
    this.time = time;
    this.camera = camera;
    this.smoke.update(dt, camera, time);
    this.fire.update(dt, camera, time);
    this.tracers.update(dt);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime <= 0) this.shakeAmp = 0;
    }
    for (const emitter of [...this.emitters]) {
      if (emitter.light) {
        emitter.light.intensity = emitter.lightBase * (0.85 + Math.sin(time * 13 + emitter.phase) * 0.15 + Math.sin(time * 31 + emitter.phase) * 0.06);
      }
      for (const f of emitter.flames) {
        const pulse = 1 + Math.sin(time * 9.5 + f.phase) * 0.12 + Math.sin(time * 21 + f.phase) * 0.05;
        f.sprite.scale.set(f.baseW * pulse, f.baseH * (1 + Math.sin(time * 7 + f.phase) * 0.08), 1);
        f.sprite.material.opacity = (f.glow ? 0.22 : 0.52) + Math.sin(time * 12 + f.phase) * 0.11 + Math.sin(time * 27 + f.phase) * 0.05;
        f.sprite.position.y = f.baseY + Math.sin(time * 5.5 + f.phase) * 0.35;
      }
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.scene.remove(sw.mesh);
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = 1 - sw.life / sw.maxLife;
      const ease = 1 - Math.pow(1 - t, 2.2);
      sw.mesh.scale.setScalar(1 + ease * sw.maxScale);
      sw.mesh.material.opacity = 0.2 * (1 - t) * (1 - t);
    }
    for (const slot of this.lights) {
      if (slot.life > 0) {
        slot.life -= dt;
        const t = Math.max(0, slot.life / slot.maxLife);
        slot.light.intensity = slot.intensity * t * t;
        if (slot.life <= 0) slot.light.visible = false;
      }
    }
    this.updateEmitters(dt, time);
  }

  dispose() {
    this.scene.remove(this.smoke.points);
    this.scene.remove(this.fire.points);
    this.scene.remove(this.tracers.lines);
    this.smoke.points.geometry.dispose();
    this.smoke.material.dispose();
    this.fire.points.geometry.dispose();
    this.fire.material.dispose();
    this.tracers.lines.geometry.dispose();
    this.tracers.lines.material.dispose();
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.material.dispose();
    }
    this.shockGeo.dispose();
    for (const slot of this.lights) this.scene.remove(slot.light);
    for (const em of this.emitters) {
      if (em.light) this.scene.remove(em.light);
      for (const f of em.flames ?? []) {
        this.scene.remove(f.sprite);
        f.sprite.material.dispose();
      }
    }
    this.emitters.length = 0;
    this.shockwaves.length = 0;
  }

  updateEmitters(dt, time) {
    for (const emitter of this.emitters) {
      if (emitter.smokeRate > 0) {
        emitter.smokeAcc += emitter.smokeRate * dt;
        while (emitter.smokeAcc >= 1) {
          emitter.smokeAcc -= 1;
          const p = emitter.pos.clone();
          const spread = 2.2 * emitter.scale;
          p.x += rand(-spread, spread);
          p.z += rand(-spread, spread);
          p.y += rand(0.2, 2.6) * emitter.scale;
          this.smoke.spawn({
            pos: p,
            vx: rand(-0.7, 0.7), vy: rand(0.7, 2.2) * (0.7 + emitter.scale * 0.5), vz: rand(-0.7, 0.7),
            sizeA: rand(1.6, 4.0) * emitter.scale,
            sizeB: rand(10, 22) * emitter.scale,
            life: rand(7, 14), alpha: rand(0.24, 0.48) * (emitter.smokeOnly ? 0.9 : 1),
            colorA: C.smoke0, colorB: C.smoke2,
            drag: 0.16, lift: rand(0.1, 0.55), wind: 1.1 + emitter.scale * 0.7,
            fadeIn: 0.08, fadeOut: 0.45,
          });
          if (emitter.smokeOnly && Math.random() < 0.35) {
            const p2 = p.clone();
            p2.y += rand(4, 10);
            this.smoke.spawn({
              pos: p2, vx: rand(-0.3, 0.3), vy: rand(0.3, 1), vz: rand(-0.3, 0.3),
              sizeA: rand(5, 8), sizeB: rand(16, 26), life: rand(10, 18), alpha: 0.12,
              colorA: C.smoke0, colorB: C.smoke2, drag: 0.1, lift: 0.2, wind: 1.4,
              fadeIn: 0.1, fadeOut: 0.5,
            });
          }
        }
      }
      if (emitter.fireRate > 0) {
        emitter.fireAcc += emitter.fireRate * dt;
        while (emitter.fireAcc >= 1) {
          emitter.fireAcc -= 1;
          const p = emitter.pos.clone();
          p.x += rand(-1.4, 1.4) * emitter.scale;
          p.z += rand(-1.4, 1.4) * emitter.scale;
          p.y += rand(0, 1.4) * emitter.scale;
          this.fire.spawn({
            pos: p,
            vx: rand(-1.4, 1.4), vy: rand(1.2, 4.5) * emitter.scale, vz: rand(-1.4, 1.4),
            sizeA: rand(1.2, 3.0) * emitter.scale,
            sizeB: rand(0.35, 1.1) * emitter.scale,
            life: rand(0.35, 1.1), alpha: rand(0.55, 0.95),
            colorA: C.fire0, colorB: C.fire2, drag: 1.0, lift: 1.8,
            fadeIn: 0.03, fadeOut: 0.3, flicker: 1,
          });
          if (Math.random() < 0.12) {
            this.fire.spawn({
              pos: p.clone(),
              vx: rand(-2.5, 2.5), vy: rand(3, 7), vz: rand(-2.5, 2.5),
              sizeA: rand(0.12, 0.3), sizeB: 0.08, life: rand(0.7, 1.8), alpha: 1,
              colorA: C.spark0, colorB: C.spark1, drag: 0.4, gravity: 8,
              fadeIn: 0.01, fadeOut: 0.5,
            });
          }
        }
      }
    }
  }
}
