import * as THREE from '../vendor/three.module.js';
import { makeRNG } from './utils.js';

function canvasTexture(size, draw, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = options.width ?? size;
  canvas.height = options.height ?? size;
  const ctx = canvas.getContext('2d');
  draw(ctx, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.alpha ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.wrapS = options.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.wrapT = options.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  texture.anisotropy = options.anisotropy ?? 4;
  if (options.alpha) texture.premultiplyAlpha = false;
  texture.needsUpdate = true;
  return texture;
}

function speckle(ctx, w, h, rng, count, colors, minR, maxR, alpha = 1) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha * rng.range(0.2, 1);
    ctx.fillStyle = rng.pick(colors);
    const r = rng.range(minR, maxR);
    ctx.beginPath();
    ctx.ellipse(rng.range(0, w), rng.range(0, h), r, r * rng.range(0.4, 1.2), rng.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function crack(ctx, rng, x, y, length, width, color) {
  if (length < 18 || width < 0.15) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  let px = x;
  let py = y;
  let angle = rng.range(-Math.PI, Math.PI);
  const steps = Math.floor(length / 6);
  for (let i = 0; i < steps; i++) {
    angle += rng.range(-0.55, 0.55);
    px += Math.cos(angle) * 6;
    py += Math.sin(angle) * 6;
    ctx.lineTo(px, py);
  }
  ctx.stroke();
  if (rng.chance(0.7)) {
    const bx = x + Math.cos(angle) * length * 0.4;
    const by = y + Math.sin(angle) * length * 0.4;
    crack(ctx, rng, bx, by, length * 0.45, width * 0.65, color);
  }
}

export function createTextures(renderer) {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const rng = makeRNG(0x51cc0de);

  const ground = canvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#5a5945';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 130, ['#454634', '#66614a', '#747056', '#3f4132', '#7a7050'], 3, 18, 0.32);
    speckle(ctx, w, h, rng, 900, ['#8c8565', '#34362a', '#6a654e', '#99906e'], 0.4, 1.8, 0.6);
    ctx.strokeStyle = 'rgba(45,44,33,0.26)';
    for (let i = 0; i < 18; i++) {
      ctx.lineWidth = rng.range(0.4, 1.5);
      ctx.beginPath();
      let x = rng.range(0, w);
      let y = rng.range(0, h);
      ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += rng.range(-14, 14);
        y += rng.range(-14, 14);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, { repeatX: 140, repeatY: 140, anisotropy });

  const asphalt = canvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#333530';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 1400, ['#484a43', '#242621', '#56574d', '#3d3e37'], 0.4, 1.5, 0.75);
    speckle(ctx, w, h, rng, 45, ['#252720', '#1e1f1b'], 2, 7, 0.25);
    for (let i = 0; i < 6; i++) crack(ctx, rng, rng.range(0, w), rng.range(0, h), rng.range(60, 160), rng.range(0.6, 1.8), 'rgba(20,20,17,0.8)');
    ctx.strokeStyle = 'rgba(120,116,95,0.18)';
    ctx.lineWidth = 3;
    ctx.setLineDash([20, 18]);
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }, { repeatX: 1, repeatY: 1, anisotropy });

  const concrete = canvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#88857a';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 220, ['#77756b', '#969387', '#6d6b62', '#a09b8a'], 2, 16, 0.2);
    speckle(ctx, w, h, rng, 800, ['#5f5f56', '#b0aa98', '#777267'], 0.4, 2.2, 0.35);
    for (let i = 0; i < 9; i++) crack(ctx, rng, rng.range(0, w), rng.range(0, h), rng.range(30, 120), rng.range(0.5, 1.6), 'rgba(45,44,40,0.65)');
    const grime = ctx.createLinearGradient(0, 0, 0, h);
    grime.addColorStop(0, 'rgba(40,38,32,0)');
    grime.addColorStop(1, 'rgba(35,32,27,0.35)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, 0, w, h);
  }, { repeatX: 2, repeatY: 2, anisotropy });

  const brick = canvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#797367';
    ctx.fillRect(0, 0, w, h);
    const bw = 36;
    const bh = 17;
    for (let row = 0; row < Math.ceil(h / bh); row++) {
      const offset = row % 2 ? -bw / 2 : 0;
      for (let col = -1; col < Math.ceil(w / bw) + 1; col++) {
        const shade = rng.range(0.55, 0.9);
        const r = Math.floor(108 * shade + rng.range(-8, 8));
        const g = Math.floor(73 * shade + rng.range(-6, 6));
        const b = Math.floor(58 * shade + rng.range(-5, 5));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(col * bw + offset + 2, row * bh + 2, bw - 4, bh - 4);
        if (rng.chance(0.11)) {
          ctx.fillStyle = 'rgba(35,30,26,0.65)';
          ctx.fillRect(col * bw + offset + 3, row * bh + 3, bw - 6, bh - 6);
        }
      }
    }
    speckle(ctx, w, h, rng, 260, ['#322d26', '#8f826d', '#554b40'], 0.5, 3, 0.25);
    const grime = ctx.createLinearGradient(0, 0, 0, h);
    grime.addColorStop(0, 'rgba(20,18,14,0.1)');
    grime.addColorStop(0.7, 'rgba(25,22,18,0.05)');
    grime.addColorStop(1, 'rgba(20,18,14,0.3)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, 0, w, h);
  }, { repeatX: 1, repeatY: 1, anisotropy });

  const metal = canvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#5a5d56';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = x % 32 === 0 ? 'rgba(120,122,111,0.14)' : 'rgba(25,27,24,0.14)';
      ctx.fillRect(x, 0, 8, h);
    }
    for (let i = 0; i < 28; i++) {
      const x = rng.range(0, w);
      const y = rng.range(0, h);
      const grad = ctx.createLinearGradient(x, y, x + rng.range(-5, 5), y + rng.range(20, 80));
      grad.addColorStop(0, 'rgba(119,68,39,0.55)');
      grad.addColorStop(1, 'rgba(92,48,28,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, rng.range(2, 10), rng.range(20, 80));
    }
    speckle(ctx, w, h, rng, 300, ['#2b2d29', '#85857a', '#704a32'], 0.5, 2, 0.45);
  }, { repeatX: 2, repeatY: 1, anisotropy });

  const wood = canvasTexture(128, (ctx, w, h) => {
    ctx.fillStyle = '#4b3c2a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) {
      ctx.strokeStyle = `rgba(${rng.chance(0.5) ? '20,16,11' : '100,79,53'},${rng.range(0.15, 0.45)})`;
      ctx.lineWidth = rng.range(0.5, 2.5);
      ctx.beginPath();
      const y = rng.range(0, h);
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 12) ctx.lineTo(x, y + Math.sin(x * 0.1 + i) * 2.2);
      ctx.stroke();
    }
  }, { repeatX: 2, repeatY: 2, anisotropy });

  const sandbag = canvasTexture(128, (ctx, w, h) => {
    ctx.fillStyle = '#847454';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 500, ['#6e6045', '#9c8c68', '#5c503b', '#b3a27a'], 0.5, 3, 0.5);
    ctx.strokeStyle = 'rgba(56,48,35,0.3)';
    for (let y = 8; y < h; y += 16) {
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + rng.range(-2, 2));
      ctx.stroke();
    }
  }, { repeatX: 2, repeatY: 2, anisotropy });

  const smoke = canvasTexture(128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng2 = makeRNG(9981);
    for (let i = 0; i < 34; i++) {
      const x = w / 2 + rng2.range(-22, 22);
      const y = h / 2 + rng2.range(-22, 22);
      const r = rng2.range(12, 38);
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(255,255,255,${rng2.range(0.05, 0.13)})`);
      grad.addColorStop(0.55, `rgba(255,255,255,${rng2.range(0.025, 0.075)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const edge = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    edge.addColorStop(0, 'rgba(255,255,255,0.18)');
    edge.addColorStop(0.7, 'rgba(255,255,255,0.09)');
    edge.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, w, h);
  }, { alpha: true, clamp: true, anisotropy });

  const glow = canvasTexture(64, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.15, 'rgba(255,244,205,0.95)');
    grad.addColorStop(0.4, 'rgba(255,165,70,0.5)');
    grad.addColorStop(1, 'rgba(255,100,20,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }, { alpha: true, clamp: true, anisotropy });

  const flame = canvasTexture(128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, h * 0.92, 0, h * 0.08);
    grad.addColorStop(0, 'rgba(255,255,235,0.96)');
    grad.addColorStop(0.2, 'rgba(255,225,130,0.98)');
    grad.addColorStop(0.5, 'rgba(255,136,38,0.82)');
    grad.addColorStop(0.8, 'rgba(200,54,10,0.35)');
    grad.addColorStop(1, 'rgba(90,20,4,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.04);
    ctx.bezierCurveTo(w * 0.74, h * 0.26, w * 0.85, h * 0.45, w * 0.7, h * 0.65);
    ctx.bezierCurveTo(w * 0.64, h * 0.79, w * 0.6, h * 0.83, w * 0.58, h * 0.93);
    ctx.bezierCurveTo(w * 0.5, h * 0.82, w * 0.43, h * 0.79, w * 0.36, h * 0.68);
    ctx.bezierCurveTo(w * 0.22, h * 0.52, w * 0.3, h * 0.3, w * 0.5, h * 0.04);
    ctx.closePath();
    ctx.fill();
    const core = ctx.createLinearGradient(0, h * 0.78, 0, h * 0.34);
    core.addColorStop(0, 'rgba(255,255,240,1)');
    core.addColorStop(0.5, 'rgba(255,239,170,0.9)');
    core.addColorStop(1, 'rgba(255,180,70,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.6, w * 0.13, h * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
  }, { alpha: true, clamp: true, anisotropy });

  const flare = canvasTexture(64, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.12, 'rgba(255,245,210,1)');
    grad.addColorStop(0.4, 'rgba(255,190,80,0.7)');
    grad.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,230,180,0.8)';
    ctx.lineWidth = 1.5;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 5) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(a) * 6, h / 2 + Math.sin(a) * 6);
      ctx.lineTo(w / 2 + Math.cos(a) * 30, h / 2 + Math.sin(a) * 30);
      ctx.stroke();
    }
  }, { alpha: true, clamp: true, anisotropy });

  const twigs = canvasTexture(512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.98)';
    ctx.lineCap = 'round';
    const rng2 = makeRNG(0x7ee5);
    function branch(x, y, angle, length, width, depth) {
      if (depth <= 0 || length < 2.5) return;
      const nx = x + Math.cos(angle) * length;
      const ny = y + Math.sin(angle) * length;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(angle + rng2.range(-0.2, 0.2)) * length * 0.5,
        y + Math.sin(angle + rng2.range(-0.2, 0.2)) * length * 0.5,
        nx, ny,
      );
      ctx.stroke();
      const count = 2;
      for (let i = 0; i < count; i++) {
        branch(nx, ny, angle + rng2.range(-0.9, 0.9), length * rng2.range(0.58, 0.78), Math.max(0.8, width * 0.62), depth - 1);
      }
    }
    for (let i = 0; i < 5; i++) {
      branch(w * 0.5 + rng2.range(-34, 34), h * 0.97, -Math.PI / 2 + rng2.range(-0.42, 0.42), rng2.range(74, 104), rng2.range(2.6, 4.2), 6);
    }
  }, { alpha: true, clamp: true, anisotropy });

  const grass = canvasTexture(128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng2 = makeRNG(0x9a55);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const x = rng2.range(10, w - 10);
      const base = h - rng2.range(0, 10);
      const len = rng2.range(14, 55);
      ctx.lineWidth = rng2.range(0.6, 1.8);
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.quadraticCurveTo(x + rng2.range(-8, 8), base - len * 0.55, x + rng2.range(-16, 16), base - len);
      ctx.stroke();
    }
  }, { alpha: true, clamp: true, anisotropy });

  const snow = canvasTexture(64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(240,248,252,0.92)');
    grad.addColorStop(1, 'rgba(215,231,238,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.4;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 3) {
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2);
      ctx.lineTo(w / 2 + Math.cos(a) * w * 0.32, h / 2 + Math.sin(a) * h * 0.32);
      ctx.stroke();
    }
  }, { alpha: true, clamp: true, anisotropy });

  const snowGround = canvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#cbd5d7';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 180, ['#e5ecec', '#bac6c8', '#edf2f1', '#aeb9ba'], 2, 18, 0.25);
    speckle(ctx, w, h, rng, 700, ['#f7fbfb', '#b6c0c0', '#dce5e5'], 0.4, 2.0, 0.5);
    // Patches where the frozen soil still shows through.
    for (let i = 0; i < 18; i++) {
      ctx.globalAlpha = rng.range(0.12, 0.36);
      ctx.fillStyle = rng.chance(0.5) ? '#6d6652' : '#7d8175';
      ctx.beginPath();
      ctx.ellipse(rng.range(0, w), rng.range(0, h), rng.range(2, 12), rng.range(1, 7), rng.range(0, Math.PI), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, { repeatX: 90, repeatY: 90, anisotropy });

  const softShadow = canvasTexture(128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.25)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }, { alpha: true, clamp: true, anisotropy });

  const crater = canvasTexture(128, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.5);
    grad.addColorStop(0, 'rgba(18,16,12,0.9)');
    grad.addColorStop(0.5, 'rgba(40,35,26,0.65)');
    grad.addColorStop(0.75, 'rgba(88,76,52,0.35)');
    grad.addColorStop(1, 'rgba(90,80,55,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }, { alpha: true, clamp: true, anisotropy });

  return { ground, asphalt, concrete, brick, metal, wood, sandbag, smoke, glow, flame, flare, twigs, grass, snow, snowGround, softShadow, crater, anisotropy };
}
