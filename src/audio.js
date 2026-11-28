import { clamp } from './utils.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.started = false;
    this.droneNodes = null;
    this.lockActive = false;
    this.lockTimer = 0;
    this.lockLevel = 0;
    this.warnActive = false;
    this.warnTimer = 0;
    this.noise = null;
    this.lastGun = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    this.noise = this.makeNoise(2.5);
    this.started = true;
    this.startAmbience();
  }

  makeNoise(seconds = 2) {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = white * 0.5 + last * 1.5;
    }
    return buffer;
  }

  startAmbience() {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.018;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    this.ambience = { src, gain, filter };
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  ui() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(940, t + 0.04);
    g.gain.setValueAtTime(0.035, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  startDrone() {
    if (!this.ctx || this.droneNodes) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.gain.setTargetAtTime(0.065, t, 0.5);
    bus.connect(this.master);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 1.2;
    filter.connect(bus);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 66;
    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.value = 66.8;
    const g1 = ctx.createGain();
    g1.gain.value = 0.2;
    osc1.connect(g1).connect(filter);
    osc2.connect(g1);
    const whine = ctx.createOscillator();
    whine.type = 'triangle';
    whine.frequency.value = 440;
    const wg = ctx.createGain();
    wg.gain.value = 0.012;
    whine.connect(wg).connect(bus);

    // pulse modulation mimics a propeller chopping the air
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 24;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.035;
    lfo.connect(lfoGain).connect(bus.gain);

    // wind noise over the airframe
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 600;
    windFilter.Q.value = 0.55;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.02;
    wind.connect(windFilter).connect(windGain).connect(this.master);

    osc1.start(t);
    osc2.start(t);
    whine.start(t);
    lfo.start(t);
    wind.start(t);
    this.droneNodes = { bus, filter, osc1, osc2, whine, wg, lfo, lfoGain, wind, windGain, windFilter };
  }

  setFlight(ratio, throttle) {
    if (!this.droneNodes) return;
    const t = this.ctx.currentTime;
    const f = 56 + ratio * 54;
    this.droneNodes.osc1.frequency.setTargetAtTime(f, t, 0.12);
    this.droneNodes.osc2.frequency.setTargetAtTime(f * 1.012, t, 0.12);
    this.droneNodes.filter.frequency.setTargetAtTime(280 + ratio * 550, t, 0.15);
    this.droneNodes.lfo.frequency.setTargetAtTime(15 + ratio * 28, t, 0.2);
    this.droneNodes.windGain.gain.setTargetAtTime(0.008 + ratio * 0.035, t, 0.25);
    this.droneNodes.whine.frequency.setTargetAtTime(300 + ratio * 280, t, 0.2);
  }

  stopDrone() {
    if (!this.droneNodes) return;
    const t = this.ctx.currentTime;
    const d = this.droneNodes;
    d.bus.gain.setTargetAtTime(0, t, 0.18);
    for (const key of ['osc1', 'osc2', 'whine', 'lfo', 'wind']) {
      try { d[key].stop(t + 0.8); } catch (e) { /* already stopped */ }
    }
    this.droneNodes = null;
  }

  hit(intensity = 1, close = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 2.2;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055 * intensity * close, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.14);
  }

  gunfire(distance = 200, intensity = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (t - this.lastGun < 0.045) return;
    this.lastGun = t;
    const atten = clamp(1 - distance / 950, 0.08, 1);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1.5 + Math.random() * 0.5;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 380 + Math.random() * 180;
    f.Q.value = 0.65;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2 * atten * intensity, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.18);
  }

  explosion(distance = 300, scale = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const atten = clamp(1 - distance / 1600, 0.1, 1);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.6;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(700, t);
    f.frequency.exponentialRampToValueAtTime(90, t + 1.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * atten * scale, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 2.5);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(52, t);
    osc.frequency.exponentialRampToValueAtTime(24, t + 0.8);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.25 * atten, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    osc.connect(og).connect(this.master);
    osc.start(t);
    osc.stop(t + 1.2);
  }

  missileLaunch(distance = 400) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const atten = clamp(1 - distance / 1300, 0.1, 1);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1.2;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(260, t + 0.6);
    f.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.17 * atten, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 0.95);
  }

  thunder(distance = 900) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const atten = clamp(1 - distance / 2200, 0.15, 1);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.42;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(260, t);
    f.frequency.exponentialRampToValueAtTime(55, t + 2.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * atten, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 3.5);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(42, t);
    osc.frequency.exponentialRampToValueAtTime(19, t + 1.2);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.16 * atten, t + 0.05);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    osc.connect(og).connect(this.master);
    osc.start(t);
    osc.stop(t + 1.7);
  }

  artillery(distance = 500) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const atten = clamp(1 - distance / 1800, 0.12, 1);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(38, t);
    osc.frequency.exponentialRampToValueAtTime(18, t + 0.7);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22 * atten, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 1.7);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.5;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 110;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16 * atten, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    src.connect(f).connect(ng).connect(this.master);
    src.start(t);
    src.stop(t + 2.3);
  }

  beep(freq = 880, dur = 0.08, vol = 0.03, type = 'square') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  update(dt, lockLevel = 0, missileWarning = false) {
    if (!this.ctx) return;
    this.lockLevel = lockLevel;
    this.lockActive = lockLevel > 0.18;
    this.lockTimer -= dt;
    if (this.lockActive && this.lockTimer <= 0) {
      this.beep(680 + lockLevel * 500, 0.07, 0.035, 'square');
      this.lockTimer = 0.46 - lockLevel * 0.25;
    }
    this.warnTimer -= dt;
    if (missileWarning && this.warnTimer <= 0) {
      this.beep(1180, 0.06, 0.05, 'square');
      this.warnTimer = 0.19;
    }
  }
}
