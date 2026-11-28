import * as THREE from '../vendor/three.module.js';
import { WORLD, DRONES, DRONE_BY_ID, initialSave } from './config.js';
import { createTextures } from './textures.js';
import { createMaterials, createDroneModel } from './models.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { AudioEngine } from './audio.js';
import { HUD } from './hud.js';
import { WeatherSystem, weatherForSortie } from './weather.js';
import {
  clamp, damp, distance2D, formatMoney, headingFromYaw, terrainHeight,
} from './utils.js';

const SAVE_KEY = 'fogline.save.v1';

function loadProgress() {
  const base = initialSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    const merged = { ...base, ...parsed };
    if (!Array.isArray(merged.owned)) merged.owned = ['kub'];
    merged.owned = [...new Set(merged.owned.filter((id) => DRONE_BY_ID[id]))];
    if (!merged.owned.includes('kub')) merged.owned.push('kub');
    if (!merged.owned.includes(merged.selected)) merged.selected = merged.owned[0] ?? 'kub';
    merged.cash = Math.max(0, Number(merged.cash) || 0);
    merged.sorties = Math.max(0, Number(merged.sorties) || 0);
    merged.destroyed = Math.max(0, Number(merged.destroyed) || 0);
    merged.threat = clamp(Number(merged.threat) || 1, 1, 2.5);
    merged.bestSortie = Math.max(0, Number(merged.bestSortie) || 0);
    merged.muted = !!merged.muted;
    merged.tutorialsSeen = !!merged.tutorialsSeen;
    return merged;
  } catch (e) {
    return base;
  }
}

function disposeObject3D(object, disposeMaterials = true) {
  object.traverse((obj) => {
    obj.geometry?.dispose?.();
    if (disposeMaterials && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m.userData?.shared) m.dispose?.();
      }
    }
  });
}

export class Game {
  constructor() {
    this.canvas = document.getElementById('scene');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(WORLD.fogColor, 1);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 5200);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(70, 15, 760);
    this.camera.lookAt(30, 8, 420);

    this.textures = createTextures(this.renderer);
    this.materials = createMaterials(this.textures);
    this.progress = loadProgress();
    this.nextWeather = weatherForSortie(this.progress.sorties);
    this.weather = this.nextWeather;
    this.weatherFx = null;
    this.previewId = this.progress.selected;
    this.mode = 'hangar';
    this.isFlying = false;
    this.drone = null;
    this.scene = null;
    this.world = null;
    this.fx = null;
    this.simTime = 0;
    this.previewTime = 0;
    this.flightTime = 0;
    this.cameraMode = 'chase';
    this.zoom = 1;
    this.look = { yaw: 0, pitch: 0 };
    this.dragging = false;
    this.lastPointer = { x: 0, y: 0 };
    this.keys = new Set();
    this.missiles = [];
    this.flares = [];
    this.fireMissions = [];
    this.chainQueue = [];
    this.aaWarningTimer = 0;
    this.glitch = 0;
    this.designatedId = null;
    this.launchElapsed = 0;
    this.lastLaunchLabel = '';
    this.endTimer = 0;
    this.endType = 'abort';
    this.endReason = '';
    this.endFocus = new THREE.Vector3();
    this.endAngle = 0;
    this.finalized = false;
    this.sortie = null;
    this.cameraLook = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._impactPoint = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.damageSmokeAcc = 0;
    this.lastHitNotice = -10;
    this.ambientWarTimer = 5;
    this.lightningTimer = 4;
    this.missileMat = new THREE.MeshStandardMaterial({ color: 0x4b4c43, roughness: 0.68, metalness: 0.45 });
    this.missileMat.userData.shared = true;
    this.missileDark = new THREE.MeshStandardMaterial({ color: 0x20221d, roughness: 0.8, metalness: 0.3 });
    this.missileDark.userData.shared = true;
    this.flareGeo = new THREE.SphereGeometry(0.16, 6, 4);
    this.flareMat = new THREE.MeshBasicMaterial({ color: 0xffe9b2, toneMapped: false });
    this.flareMat.userData.shared = true;

    this.hud = new HUD();
    this.hud.setWeather(this.weather);
    this.audio = new AudioEngine();
    this.audio.muted = this.progress.muted;
    this.hud.setAudio(this.progress.muted);

    this.initPreview();
    this.rebuildWorld();
    this.bindEvents();
    this.hud.setCallbacks({
      onPause: () => this.togglePause(),
      onResume: () => this.togglePause(false),
      onAbort: () => this.abortSortie(),
      onMute: () => this.toggleAudio(),
      onHangar: () => this.returnToHangar(),
      onAction: () => this.acquirePreview(),
      onLaunch: () => this.launchSortie(),
      onPreview: (id) => this.selectPreview(id),
    });
    this.hud.showHangar();
    this.hud.updateHangar(this.progress, this.previewId);
    this.hud.setLoadingDone();
    this.clock = new THREE.Clock();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.progress));
    } catch (e) { /* storage unavailable */ }
  }

  rebuildWorld() {
    if (this.weatherFx) {
      this.weatherFx.dispose();
      this.weatherFx = null;
    }
    if (this.fx) {
      this.fx.dispose();
      this.fx = null;
    }
    if (this.world) {
      this.world.dispose();
      this.world = null;
    }
    this.scene = new THREE.Scene();
    this.renderer.toneMappingExposure = this.weather.exposure;
    this.fx = new FX(this.scene, this.textures, this.renderer, this.weather.fogDensity);
    this.world = new World(this.scene, this.materials, this.textures, this.fx, this.audio, this.weather);
    this.weatherFx = new WeatherSystem(this.scene, this.weather, this.textures);
    this.hud.clearMarkers();
    this.hud.clearNotices();
    this.missiles = [];
    this.flares = [];
    this.fireMissions = [];
    this.chainQueue = [];
    this.designatedId = null;
  }

  // ------------------------------------------------------------------ preview
  initPreview() {
    this.previewCanvas = document.getElementById('hangar-canvas');
    this.previewRenderer = new THREE.WebGLRenderer({
      canvas: this.previewCanvas, antialias: true, alpha: true, powerPreference: 'low-power',
    });
    this.previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.previewRenderer.outputColorSpace = THREE.SRGBColorSpace;
    this.previewRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.previewRenderer.toneMappingExposure = 1.0;
    this.previewRenderer.setClearColor(0x000000, 0);
    this.previewScene = new THREE.Scene();
    this.previewCamera = new THREE.PerspectiveCamera(36, 1.5, 0.1, 80);
    this.previewCamera.position.set(5.4, 3.4, -8.2);
    this.previewCamera.lookAt(0, 0.3, 0);
    const hemi = new THREE.HemisphereLight(0xd3d4c8, 0x1f211b, 1.05);
    this.previewScene.add(hemi);
    const key = new THREE.DirectionalLight(0xf4f0e2, 1.35);
    key.position.set(4, 7, -5);
    this.previewScene.add(key);
    const rim = new THREE.DirectionalLight(0x8fa9a0, 1.25);
    rim.position.set(-6, 3, 5);
    this.previewScene.add(rim);
    const point = new THREE.PointLight(0xffd39a, 3.2, 14, 2);
    point.position.set(0, 1.2, -3.5);
    this.previewScene.add(point);
    this.previewGroup = new THREE.Group();
    this.previewScene.add(this.previewGroup);
    const grid = new THREE.GridHelper(18, 24, 0x4e5543, 0x292d24);
    grid.position.y = -1.35;
    grid.material.transparent = true;
    grid.material.opacity = 0.42;
    this.previewScene.add(grid);
    const ringGeo = new THREE.RingGeometry(2.6, 2.64, 80);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xd7a44c, transparent: true, opacity: 0.2, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.32;
    this.previewScene.add(ring);
    this.previewModel = null;
    this.setPreviewModel(this.previewId);
    this.resizePreview();
  }

  setPreviewModel(id) {
    if (this.previewModel) {
      this.previewGroup.remove(this.previewModel);
      disposeObject3D(this.previewModel, true);
      this.previewModel = null;
    }
    const drone = DRONE_BY_ID[id] ?? DRONES[0];
    const model = createDroneModel(drone.id, this.materials);
    model.scale.multiplyScalar(1.12);
    model.position.y = 0.2;
    model.rotation.y = 0;
    this.previewGroup.add(model);
    this.previewModel = model;
  }

  resizePreview() {
    const rect = this.previewCanvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const width = Math.floor(rect.width);
    const height = Math.floor(rect.height);
    if (this._previewW === width && this._previewH === height) return;
    this._previewW = width;
    this._previewH = height;
    this.previewRenderer.setSize(width, height, false);
    this.previewCamera.aspect = rect.width / rect.height;
    this.previewCamera.updateProjectionMatrix();
  }

  updatePreview(dt) {
    this.previewTime += dt;
    if (this.previewModel) {
      this.previewGroup.rotation.y = -0.65 + Math.sin(this.previewTime * 0.18) * 0.6;
      this.previewGroup.rotation.x = Math.sin(this.previewTime * 0.11) * 0.035;
      const prop = this.previewModel.userData.propeller;
      if (prop) prop.rotation.z += dt * 8.0;
    }
    this.resizePreview();
    this.previewRenderer.render(this.previewScene, this.previewCamera);
  }

  // ------------------------------------------------------------------ events
  bindEvents() {
    window.addEventListener('resize', () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.resizePreview();
    });
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('pointerdown', (e) => {
      this.ensureAudio();
      if (e.button === 2 && this.mode === 'flight' && !this.paused) {
        this.dragging = true;
        this.lastPointer.x = e.clientX;
        this.lastPointer.y = e.clientY;
      }
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging || this.mode !== 'flight') return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer.x = e.clientX;
      this.lastPointer.y = e.clientY;
      const maxYaw = this.cameraMode === 'fpv' ? 1.35 : 1.7;
      this.look.yaw = clamp(this.look.yaw - dx * 0.0028, -maxYaw, maxYaw);
      this.look.pitch = clamp(this.look.pitch - dy * 0.0024, -0.72, 0.72);
    });
    window.addEventListener('wheel', (e) => {
      if (this.mode !== 'flight' || this.paused) return;
      e.preventDefault();
      const cfg = this.drone?.cfg;
      if (!cfg) return;
      const factor = e.deltaY > 0 ? 0.86 : 1.16;
      this.zoom = clamp(this.zoom * factor, 1, cfg.optics);
    }, { passive: false });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'flight') this.togglePause(true);
    });
  }

  ensureAudio() {
    this.audio.init();
    this.audio.setMuted(this.progress.muted);
  }

  onKeyDown(e) {
    if (e.code === 'Escape') {
      if (this.mode === 'flight' || this.mode === 'paused') {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }
    if (this.mode === 'paused') return;
    if (this.mode !== 'flight') return;
    if (['Space', 'KeyF', 'KeyX', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'].includes(e.code)) this.keys.add(e.code);
      return;
    }
    this.keys.add(e.code);
    if (e.code === 'KeyF') {
      this.cameraMode = this.cameraMode === 'chase' ? 'fpv' : 'chase';
      this.look.yaw = 0;
      this.look.pitch = 0;
      this.hud.setFpv(this.cameraMode === 'fpv');
      this.audio.ui();
    } else if (e.code === 'KeyX') {
      this.deployFlares();
    } else if (e.code === 'Space') {
      if (this.drone?.cfg.id === 'orlan') this.callArtillery();
    } else if (e.code === 'KeyM') {
      this.toggleAudio();
    }
  }

  toggleAudio() {
    this.ensureAudio();
    this.audio.muted = !this.audio.muted;
    this.progress.muted = this.audio.muted;
    this.audio.setMuted(this.audio.muted);
    this.hud.setAudio(this.audio.muted);
    this.save();
    if (!this.audio.muted) this.audio.ui();
  }

  togglePause(force) {
    if (this.mode === 'flight' || (force === true && this.mode === 'paused')) {
      this.mode = 'paused';
      this.keys.clear();
      this.dragging = false;
      this.hud.setPaused(true);
      this.audio.stopDrone();
    } else if (this.mode === 'paused' && force !== true) {
      this.mode = 'flight';
      this.hud.setPaused(false);
      this.ensureAudio();
      this.audio.startDrone();
      this.clock.getDelta();
    }
  }

  // ------------------------------------------------------------------ hangar
  selectPreview(id) {
    if (!DRONE_BY_ID[id]) return;
    this.previewId = id;
    if (this.progress.owned.includes(id)) {
      this.progress.selected = id;
      this.save();
    }
    this.setPreviewModel(id);
    this.hud.updateHangar(this.progress, id);
    this.audio.init();
    this.audio.setMuted(this.progress.muted);
    this.audio.ui();
    this.resizePreview();
  }

  acquirePreview() {
    const drone = DRONE_BY_ID[this.previewId];
    if (!drone || this.progress.owned.includes(drone.id)) return;
    if (this.progress.cash < drone.price) {
      this.hud.toast('INSUFFICIENT CONTRACT FUNDS');
      this.audio.beep(180, 0.12, 0.045, 'sawtooth');
      return;
    }
    this.progress.cash -= drone.price;
    this.progress.owned.push(drone.id);
    this.progress.selected = drone.id;
    this.save();
    this.audio.init();
    this.audio.setMuted(this.progress.muted);
    this.audio.beep(720, 0.09, 0.04, 'square');
    setTimeout(() => this.audio.beep(1040, 0.12, 0.04, 'square'), 90);
    this.hud.toast(`AIRFRAME ACQUIRED // ${drone.latin}`);
    this.setPreviewModel(drone.id);
    this.hud.updateHangar(this.progress, drone.id);
  }

  // ------------------------------------------------------------------ launch
  launchSortie() {
    if (this.mode !== 'hangar' && this.mode !== 'debrief') return;
    const droneCfg = DRONE_BY_ID[this.previewId] ?? DRONE_BY_ID[this.progress.selected];
    if (!droneCfg || !this.progress.owned.includes(droneCfg.id)) {
      this.hud.toast('AIRFRAME NOT OWNED');
      return;
    }
    this.ensureAudio();
    this.progress.selected = droneCfg.id;
    this.weather = weatherForSortie(this.progress.sorties);
    this.nextWeather = this.weather;
    this.hud.setWeather(this.weather);
    this.save();
    this.hud.hideHint();
    this.hud.clearNotices();
    this.hud.clearCombatUI();
    this.hud.startLaunchSequence();
    this.mode = 'launch';
    this.launchElapsed = 0;
    this.lastLaunchLabel = '';
    this.finalized = false;
    this.isFlying = false;
    this.flightTime = 0;
    this.simTime = 0;
    this.cameraMode = 'chase';
    this.zoom = 1;
    this.look.yaw = 0;
    this.look.pitch = 0;
    this.hud.setFpv(false);
    this.glitch = 0.3;
    this.aaWarningTimer = 0;
    this.ambientWarTimer = 4 + Math.random() * 5;
    this.lightningTimer = 3 + Math.random() * 6;
    this.designatedId = null;
    this.sortie = {
      startCash: this.progress.cash,
      earned: 0,
      kills: [],
      shotsFired: 0,
      shotsHit: 0,
      launchTime: performance.now(),
    };
    this.rebuildWorld();
    const cfg = droneCfg;
    const model = createDroneModel(cfg.id, this.materials);
    model.position.copy(this.world.startPosition);
    model.rotation.order = 'YXZ';
    model.rotation.set(0, 0, 0);
    this.scene.add(model);
    this.drone = {
      cfg,
      id: cfg.id,
      name: cfg.name,
      role: cfg.role,
      warhead: cfg.warhead,
      model,
      position: model.position,
      yaw: 0,
      pitch: 0,
      roll: 0,
      speed: cfg.speed * 0.6,
      throttle: 0.62,
      hp: 100,
      power: 100,
      flares: cfg.flares,
      artillery: cfg.id === 'orlan' ? 3 : 0,
      forward: new THREE.Vector3(0, 0, -1),
      altitude: WORLD.startAltitude,
      signal: 1,
      lastAA: 0,
      evasion: 0,
    };
    this.camera.position.set(WORLD.base.x + 24, this.world.basePos.y + 13, WORLD.base.z + 52);
    this.cameraLook.copy(this.drone.position);
    this.camera.lookAt(this.cameraLook);
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    this.hud.showFlight();
    this.hud.clearNotices();
    this.audio.startDrone();
    this.audio.setFlight(0.15, 0.2);
    this.hud.setPaused(false);
  }

  updateLaunch(dt) {
    this.launchElapsed += dt;
    const t = this.launchElapsed;
    const model = this.drone?.model;
    if (model) {
      const prop = model.userData.propeller;
      if (prop) prop.rotation.z += dt * (16 + t * 12);
      const nav = model.userData.nav;
      if (nav) {
        const blink = Math.sin(this.simTime * 7.0) > 0.6;
        nav.left.visible = blink;
        nav.right.visible = blink;
      }
    }
    let label = '3';
    if (t > 0.9) label = '2';
    if (t > 1.8) label = '1';
    if (t > 2.7) label = 'LINK';
    if (label !== this.lastLaunchLabel) {
      this.lastLaunchLabel = label;
      const sub = label === 'LINK' ? 'FEED HANDOVER / CAMERA FOLLOW ACTIVE' : `CATAPULT RELEASE / ${label}`;
      this.hud.setLaunchSequence(label, label === 'LINK' ? sub : `${sub} / ${this.weather.short}`, Math.min(100, (t / 3.35) * 100));
      if (label !== 'LINK') this.audio.beep(520 + (3 - Number(label)) * 85, 0.11, 0.035, 'square');
    } else {
      this.hud.setLaunchSequence(label, null, Math.min(100, (t / 3.35) * 100));
    }
    if (t >= 3.35) {
      this.mode = 'flight';
      this.isFlying = true;
      this.hud.endLaunchSequence();
      this.audio.startDrone();
      this.glitch = 0.55;
      this.hud.showFlight();
      this.hud.showHint(
        this.drone.cfg.id === 'orlan'
          ? 'A/D yaw · W/S pitch · SHIFT/CTRL throttle · F view · wheel zoom. Center a target and press SPACE to call artillery.'
          : 'A/D yaw · W/S pitch · SHIFT/CTRL throttle · F view · X flares. Hard turns and flares break missile locks. Steer the nose into a target; the warhead fuses on impact.',
        11000,
      );
      this.hud.notify('FEED LINK ESTABLISHED', `${this.drone.cfg.name} / ${this.drone.cfg.role.toUpperCase()}`, 'success', 4200);
      this.audio.beep(980, 0.07, 0.04, 'square');
      if (!this.progress.tutorialsSeen) {
        this.progress.tutorialsSeen = true;
        this.save();
      }
      this.clock.getDelta();
    }
    this.updateWorldAndEffects(dt);
    this.updateCameraLaunch(dt);
    this.updateHUD(1 / 60);
    this.renderFrame();
  }

  updateCameraLaunch() {
    if (!this.drone) return;
    const target = this.drone.position;
    const base = this.world.basePos;
    this._v.set(base.x + 24 - this.launchElapsed * 0.45, base.y + 13, base.z + 52);
    this.camera.position.lerp(this._v, 0.06);
    this.cameraLook.lerp(target, 0.08);
    this.camera.lookAt(this.cameraLook);
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ flight
  updateFlight(dt) {
    this.flightTime += dt;
    this.updateInputAndPhysics(dt);
    if (this.mode !== 'flight') {
      this.updateEnding(dt, true);
      return;
    }
    this.updateWeapons(dt);
    this.updateAmbientWar(dt);
    this.updateWorldAndEffects(dt);
    if (this.mode !== 'flight') { this.updateEnding(dt, true); return; }
    this.updateCameraFlight(dt);
    this.updateHUD(dt);
    this.renderFrame();
    if (this.mode === 'ending') return;
  }

  updateInputAndPhysics(dt) {
    const drone = this.drone;
    if (!drone || !this.isFlying) return;
    const cfg = drone.cfg;
    const a = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const d = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const w = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const s = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const brake = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
    const yawInput = (a ? 1 : 0) - (d ? 1 : 0);
    const pitchInput = (s ? 1 : 0) - (w ? 1 : 0);
    drone.yaw += yawInput * (0.86 * cfg.agility) * dt;
    const pitchRate = 0.95 * cfg.agility;
    if (pitchInput !== 0) {
      drone.pitch += pitchInput * pitchRate * dt;
    } else {
      drone.pitch = damp(drone.pitch, 0, 0.9, dt);
    }
    drone.pitch = clamp(drone.pitch, -1.12, 1.02);
    drone.roll = damp(drone.roll, -yawInput * 0.52, 6.5, dt);
    const evasionTarget = clamp(Math.abs(yawInput) * 0.68 + Math.abs(pitchInput) * 0.45 + (boost ? 0.08 : 0), 0, 1);
    drone.evasion = damp(drone.evasion, evasionTarget, 4.5, dt);

    if (boost) drone.throttle += dt * 0.65;
    else if (brake) drone.throttle -= dt * 0.8;
    else drone.throttle = damp(drone.throttle, 0.64, 0.55, dt);
    drone.throttle = clamp(drone.throttle, 0.22, 1);
    const targetSpeed = cfg.speed + (cfg.maxSpeed - cfg.speed) * drone.throttle;
    drone.speed = damp(drone.speed, targetSpeed, 1.1, dt);

    this._euler.set(drone.pitch, drone.yaw, 0, 'YXZ');
    drone.forward.set(0, 0, -1).applyEuler(this._euler);
    drone.position.addScaledVector(drone.forward, drone.speed * dt);
    drone.model.rotation.set(drone.pitch, drone.yaw, drone.roll, 'YXZ');
    const prop = drone.model.userData.propeller;
    if (prop) prop.rotation.z += dt * (18 + drone.speed * 1.25);
    const nav = drone.model.userData.nav;
    if (nav) {
      const blink = Math.sin(this.simTime * 7.0) > 0.6;
      nav.left.visible = blink;
      nav.right.visible = blink;
    }

    const ground = terrainHeight(drone.position.x, drone.position.z);
    drone.altitude = drone.position.y - ground;
    const half = WORLD.half - 24;
    if (Math.abs(drone.position.x) > half || Math.abs(drone.position.z) > half) {
      drone.position.x = clamp(drone.position.x, -half, half);
      drone.position.z = clamp(drone.position.z, -half, half);
      this.glitch = Math.max(this.glitch, 0.3);
    }
    const ceiling = ground + 430;
    if (drone.position.y > ceiling) {
      drone.position.y = ceiling;
      drone.pitch = damp(drone.pitch, -0.05, 2.0, dt);
    }
    drone.signal = clamp(1 - (distance2D(drone.position, this.world.basePos) / cfg.signal) * 0.58, 0.18, 1);
    drone.power = Math.max(0, drone.power - dt * (100 / cfg.endurance) * (0.8 + drone.throttle * 0.35));

    this.audio.setFlight(clamp((drone.speed - cfg.speed * 0.3) / (cfg.maxSpeed * 0.9), 0, 1.2), drone.throttle);
    this.damageSmokeAcc += dt;
    if (drone.hp < 58 && this.damageSmokeAcc > 0.09) {
      this.damageSmokeAcc = 0;
      this._v.copy(drone.position).addScaledVector(drone.forward, -2.2);
      this.fx.damageSmoke(this._v);
    }

    if (drone.altitude < 3.0) {
      this.impactGround(drone.position.clone());
      return;
    }
    this.checkTargetCollision();
    if (this.mode !== 'flight') return;
    if (drone.power <= 0) {
      this.beginEnd('battery', 'Battery exhausted. Downlink lost. Airframe unrecovered.', drone.position.clone(), 1.4);
      return;
    }
    if (drone.altitude < 26 && drone.forward.y < -0.16) {
      // low-level warning only; collision is handled above
    }
  }

  checkTargetCollision() {
    const drone = this.drone;
    if (!drone || !this.isFlying) return;
    let hit = null;
    let best = Infinity;
    const p = drone.position;
    for (const target of this.world.targets) {
      if (target.destroyed) continue;
      if (target.type === 'infantry') {
        for (const s of target.soldiers) {
          if (!s.alive) continue;
          const d = Math.hypot(p.x - s.group.position.x, p.y - (s.group.position.y + 1.0), p.z - s.group.position.z);
          if (d < 2.6 && d < best) { best = d; hit = target; }
        }
        continue;
      }
      const dx = p.x - target.ground.x;
      const dz = p.z - target.ground.z;
      const horiz = Math.hypot(dx, dz);
      const top = target.ground.y + target.hitHeight;
      if (horiz < target.radius && p.y < top && p.y > target.ground.y - 1.0) {
        const d = horiz + Math.max(0, top - p.y) * 0.05;
        if (d < best) { best = d; hit = target; }
      }
    }
    if (hit) this.detonate(p.clone(), hit);
  }

  impactGround(pos) {
    if (this.drone?.cfg.warhead) {
      this.detonate(pos, null);
    } else {
      this.fx.dust(pos, 1.6, 22);
      this.audio.explosion(this.camera.position.distanceTo(pos), 0.4);
      this.drone.model.visible = false;
      this.beginEnd('crash', 'Airframe lost on terrain impact. No warhead fitted; no target effect.', pos, 2.1);
    }
  }

  detonate(pos, directTarget) {
    if (!this.isFlying) return;
    const drone = this.drone;
    const warhead = drone.cfg.warhead;
    if (!warhead) {
      this.impactGround(pos);
      return;
    }
    this.sortie.shotsFired += 1;
    const scale = clamp(0.55 + warhead.radius / 36, 0.65, 2.35);
    this.fx.explosion(pos, scale);
    this.audio.explosion(this.camera.position.distanceTo(pos), scale);
    this.fx.addShake(0.9 * Math.min(2, scale), 0.7);
    drone.model.visible = false;
    if (directTarget) this.sortie.shotsHit += 1;
    const destroyed = this.applyBlast(pos, warhead, directTarget);
    if (destroyed.length > 0 && !directTarget) this.sortie.shotsHit += 1;
    if (!directTarget && destroyed.length === 0) {
      this.hud.notify('NO CONFIRMED DAMAGE', 'GROUND IMPACT OUTSIDE TARGET FOOTPRINT', 'warning', 5000);
    }
    const reason = directTarget
      ? `Warhead detonated against ${directTarget.short}. ${destroyed.length} target${destroyed.length === 1 ? '' : 's'} confirmed.`
      : `Ground impact. ${destroyed.length} target${destroyed.length === 1 ? '' : 's'} confirmed in the blast radius.`;
    this.beginEnd('impact', reason, pos, 2.75);
  }

  applyBlast(pos, warhead, directTarget) {
    if (!warhead) return [];
    const destroyed = [];
    for (const target of this.world.targets) {
      if (target.destroyed) continue;
      let dist;
      if (target.type === 'infantry' && target.soldiers.length) {
        dist = Infinity;
        for (const s of target.soldiers) {
          if (!s.alive) continue;
          dist = Math.min(dist, Math.hypot(pos.x - s.group.position.x, pos.y - (s.group.position.y + 0.9), pos.z - s.group.position.z));
        }
      } else {
        dist = Math.hypot(pos.x - target.aim.x, (pos.y - target.aim.y) * 0.55, pos.z - target.aim.z);
      }
      if (!Number.isFinite(dist)) continue;
      const effective = Math.max(0, dist - Math.min(9, target.radius * 0.35));
      let damage = 0;
      if (target === directTarget) damage = warhead.damage;
      else if (effective < warhead.radius) damage = warhead.damage * Math.pow(1 - effective / warhead.radius, 1.25);
      if (damage < 1) continue;
      const wasDestroyed = this.world.damageTarget(target, damage, pos);
      if (wasDestroyed) {
        destroyed.push(target);
        this.onTargetDestroyed(target, 'strike');
      } else if (target === directTarget) {
        this.hud.notify('TARGET DAMAGED', `${target.short} // ${Math.round((target.hp / target.maxHp) * 100)}% REMAINING`, 'warning', 4200);
      }
    }
    return destroyed;
  }

  onTargetDestroyed(target, cause) {
    if (!target || target.destroyed && target.rewarded) return;
    if (target.rewarded) return;
    target.rewarded = true;
    const reward = Math.round(target.value * this.progress.threat);
    this.progress.cash += reward;
    this.progress.destroyed += 1;
    this.sortie.earned += reward;
    this.sortie.kills.push({ name: target.name, value: reward, type: target.type });
    if (!target.destroyed) this.world.markDestroyed(target, this, this.drone?.position);
    this.hud.notify('TARGET DESTROYED', `${target.short}  + ${formatMoney(reward)}`, 'reward', 5600);
    this.audio.beep(840, 0.1, 0.035, 'triangle');
    this.save();
    if (target.kind === 'fuel' || target.kind === 'ammo') {
      this.scheduleSecondary(target);
    }
  }

  scheduleSecondary(target) {
    const isFuel = target.kind === 'fuel';
    const count = isFuel ? 4 : 5;
    const baseDamage = isFuel ? 170 : 120;
    const baseRadius = isFuel ? 58 : 44;
    for (let i = 0; i < count; i++) {
      this.chainQueue.push({
        at: this.simTime + 0.35 + i * (isFuel ? 0.55 : 0.32),
        target,
        damage: baseDamage * (0.7 + i * 0.08),
        radius: baseRadius,
        isFuel,
      });
    }
    this.hud.notify('SECONDARY DETONATION', target.short + ' — CHAIN REACTION', 'warning', 3800);
  }

  updateAmbientWar(dt) {
    this.ambientWarTimer -= dt;
    if (this.ambientWarTimer > 0 || !this.drone) return;
    this.ambientWarTimer = 6 + Math.random() * 11;
    const forward = this.drone.forward;
    const yaw = Math.atan2(-forward.x, -forward.z);
    const distance = 220 + Math.random() * 520;
    const lateral = (Math.random() - 0.5) * 420;
    const x = this.drone.position.x + Math.sin(yaw + Math.PI / 2) * lateral + forward.x * distance;
    const z = this.drone.position.z + Math.cos(yaw + Math.PI / 2) * lateral + forward.z * distance;
    const cx = clamp(x, -WORLD.half + 60, WORLD.half - 60);
    const cz = clamp(z, -WORLD.half + 60, WORLD.half - 60);
    const pos = new THREE.Vector3(cx, terrainHeight(cx, cz) + 0.5, cz);
    const scale = 0.45 + Math.random() * 0.9;
    this.fx.explosion(pos, scale);
    this.audio.artillery(this.camera.position.distanceTo(pos));
    if (this.camera.position.distanceTo(pos) < 350) this.fx.addShake(0.15, 0.3);
  }

  updateWeapons(dt) {
    this.updateFlares(dt);
    this.updateMissiles(dt);
    this.updateFireMissions(dt);
    this.updateChain(dt);
    this.aaWarningTimer = Math.max(0, this.aaWarningTimer - dt);
    this.glitch = Math.max(0, this.glitch - dt * 1.35);
  }

  updateChain(dt) {
    if (!this.chainQueue.length) return;
    const due = this.chainQueue.filter((c) => this.simTime >= c.at);
    this.chainQueue = this.chainQueue.filter((c) => this.simTime < c.at);
    for (const c of due) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * (c.isFuel ? 18 : 12);
      const pos = c.target.ground.clone();
      pos.x += Math.cos(angle) * r;
      pos.z += Math.sin(angle) * r;
      pos.y += 1.2;
      this.fx.explosion(pos, c.isFuel ? 2.3 : 1.7);
      this.audio.explosion(this.camera.position.distanceTo(pos), c.isFuel ? 1.4 : 1.1);
      this.applyBlast(pos, { radius: c.radius, damage: c.damage }, null);
    }
  }

  deployFlares() {
    const drone = this.drone;
    if (!drone || !this.isFlying) return;
    if (drone.flares <= 0) {
      this.hud.notify('NO FLARES', 'COUNTERMEASURE DISPENSER EMPTY', 'warning', 2200);
      this.audio.beep(140, 0.1, 0.04, 'sawtooth');
      return;
    }
    drone.flares -= 1;
    const base = drone.position.clone();
    const created = [];
    for (let i = 0; i < 4; i++) {
      const pos = base.clone().add(new THREE.Vector3(
        (Math.random() - 0.5) * 3.5, (Math.random() - 0.6) * 2.2, (Math.random() - 0.5) * 3.5,
      ));
      const vel = drone.forward.clone().multiplyScalar(-8 - Math.random() * 7);
      vel.x += (Math.random() - 0.5) * 5;
      vel.y += 2 + Math.random() * 4;
      vel.z += (Math.random() - 0.5) * 5;
      const mesh = new THREE.Mesh(this.flareGeo, this.flareMat);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      const flare = { pos, vel, life: 6.5, mesh, trail: 0 };
      this.flares.push(flare);
      created.push(flare);
    }
    let decoyed = 0;
    for (const missile of this.missiles) {
      if (missile.decoy) continue;
      if (missile.pos.distanceTo(drone.position) < 850 && Math.random() < 0.98) {
        missile.decoy = created[Math.floor(Math.random() * created.length)];
        missile.decoyTimer = 5.8;
        decoyed++;
      }
    }
    this.hud.notify('FLARES AWAY', decoyed ? `${decoyed} MISSILE${decoyed > 1 ? 'S' : ''} DECOYED` : 'COUNTERMEASURES DEPLOYED', decoyed ? 'success' : '', 3200);
    this.audio.beep(360, 0.14, 0.035, 'sawtooth');
  }

  updateFlares(dt) {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      f.vel.y -= 9.0 * dt;
      f.pos.addScaledVector(f.vel, dt);
      f.mesh.position.copy(f.pos);
      f.trail += dt;
      if (f.trail > 0.045) {
        f.trail = 0;
        this.fx.flare(f.pos, f.vel.clone().multiplyScalar(0.1));
      }
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        this.flares.splice(i, 1);
        for (const m of this.missiles) {
          if (m.decoy === f) m.decoy = null;
        }
      }
    }
  }

  enemyLaunchMissile(target) {
    if (!this.isFlying || !this.drone) return;
    const drone = this.drone;
    const pos = target.ground.clone();
    pos.y += 2.2;
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1.45, 6), this.missileMat);
    body.rotation.x = Math.PI / 2;
    group.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.38, 6), this.missileDark);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.87;
    group.add(nose);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.018, 0.22), this.missileDark);
      fin.position.z = 0.54;
      fin.rotation.z = i * Math.PI / 2;
      group.add(fin);
    }
    group.position.copy(pos);
    this.scene.add(group);
    const speed = this.weather?.missileSpeed ?? 58;
    const vel = drone.position.clone().sub(pos).normalize().multiplyScalar(speed);
    this.missiles.push({
      group, pos: group.position, vel, speed, turnRate: 0.8, seekerFov: 0.95, seekerLost: 0,
      life: 11, decoy: null, decoyTimer: 0, trail: 0, target, evadedNotified: false,
    });
    this.fx.muzzle(pos, 1.4);
    this.audio.missileLaunch(this.camera.position.distanceTo(pos));
    this.hud.notify('SAM LAUNCH', `${target.short} — BREAK HARD. X FOR FLARES.`, 'warning', 5200);
    this.glitch = Math.max(this.glitch, 0.25);
  }

  updateMissiles(dt) {
    if (!this.missiles.length) return;
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      if (m.decoy && m.decoyTimer <= 0) {
        this.fx.explosion(m.pos.clone(), 0.45);
        this.scene.remove(m.group);
        disposeObject3D(m.group, false);
        this.missiles.splice(i, 1);
        this.hud.notify('MISSILE DECOYED', 'FLARE SIGNATURE CAPTURED', 'success', 2200);
        continue;
      }
      let targetPos = null;
      if (m.decoy && m.decoyTimer > 0) {
        m.decoyTimer -= dt;
        if (m.decoy.life > 0) targetPos = m.decoy.pos; else { m.decoy = null; }
      }
      if (!targetPos && this.drone) targetPos = this.drone.position;
      if (targetPos) {
        this._v.copy(targetPos).sub(m.pos);
        const dist = this._v.length();
        if (dist > 0.001) {
          this._v.normalize();
          const dir = this._v2.copy(m.vel).normalize();
          const angle = dir.angleTo(this._v);
          if (m.seekerLost > 0) {
            m.seekerLost -= dt;
          } else if (angle > m.seekerFov) {
            m.seekerLost = 0.95;
            if (!m.evadedNotified) {
              m.evadedNotified = true;
              this.hud.notify('MISSILE LOST LOCK', 'KEEP BREAKING — DO NOT FLY STRAIGHT', 'success', 2600);
              this.audio.beep(740, 0.09, 0.035, 'triangle');
            }
          } else {
            const maxTurn = m.turnRate * dt;
            if (angle > maxTurn) dir.lerp(this._v, maxTurn / angle).normalize();
            else dir.copy(this._v);
            m.vel.copy(dir).multiplyScalar(m.speed);
          }
        }
      }
      m.pos.addScaledVector(m.vel, dt);
      m.group.lookAt(this._v2.copy(m.pos).add(m.vel));
      m.trail += dt;
      if (m.trail > 0.035) {
        m.trail = 0;
        this.fx.missileTrail(m.pos);
      }
      const ground = terrainHeight(m.pos.x, m.pos.z);
      const distDrone = this.drone ? m.pos.distanceTo(this.drone.position) : Infinity;
      const decoyDist = m.decoy ? m.pos.distanceTo(m.decoy.pos) : Infinity;
      let hit = false;
      let hitDrone = false;
      if (m.decoy && m.decoyTimer > 0 && decoyDist < 4.0) {
        hit = true;
      } else if (!m.decoy && distDrone < 5.0) {
        hit = true;
        hitDrone = true;
      } else if (m.pos.y <= ground + 1.2) {
        hit = true;
        if (distDrone < 18) hitDrone = true;
      } else if (m.life <= 0) {
        hit = true;
      }
      if (hit) {
        this.fx.explosion(m.pos.clone(), hitDrone ? 1.55 : 1.1);
        this.audio.explosion(this.camera.position.distanceTo(m.pos), 1.1);
        this.scene.remove(m.group);
        disposeObject3D(m.group, false);
        this.missiles.splice(i, 1);
        if (hitDrone && this.isFlying) {
          this.damageDrone(72, 'MANPADS');
          if (this.mode !== 'flight') break;
        } else if (m.decoy) {
          this.hud.notify('MISSILE DECOYED', 'FLARE SIGNATURE CAPTURED', 'success', 2500);
        }
      }
    }
  }

  callArtillery() {
    const drone = this.drone;
    if (!drone || !this.isFlying) return;
    if (drone.artillery <= 0) {
      this.hud.notify('NO FIRE MISSIONS', 'BATTERY TUBES EXPENDED — RETURN TO CONTROL', 'warning', 3600);
      return;
    }
    const target = this.world.findTargetUnderReticle(this.camera, 1500);
    if (!target) {
      this.hud.notify('NO VALID TARGET', 'CENTER A TARGET IN THE OPTIC', 'warning', 2500);
      this.audio.beep(220, 0.1, 0.035, 'square');
      return;
    }
    if (this.fireMissions.some((m) => m.target === target)) {
      this.hud.notify('MISSION ACTIVE', 'TARGET ALREADY REGISTERED', 'warning', 2400);
      return;
    }
    drone.artillery -= 1;
    this.sortie.shotsFired += 3;
    this.designatedId = target.id;
    this.fireMissions.push({
      target,
      impactAt: this.simTime + 5.4,
      nextAt: this.simTime + 5.4,
      shells: 0,
      totalShells: 3,
    });
    this.hud.notify('FIRE MISSION CONFIRMED', `${target.short} — 152 MM SHELLS INBOUND`, 'success', 5200);
    if (drone.artillery === 0) {
      setTimeout(() => this.hud.notify('RTB RECOMMENDED', 'FIRE MISSIONS EXPENDED — ESC TO END SORTIE', '', 5200), 1200);
    }
    this.audio.beep(680, 0.11, 0.04, 'square');
    setTimeout(() => this.audio.beep(880, 0.11, 0.04, 'square'), 130);
  }

  updateFireMissions(dt) {
    if (!this.fireMissions.length) {
      this.designatedId = null;
      return;
    }
    for (let i = this.fireMissions.length - 1; i >= 0; i--) {
      const mission = this.fireMissions[i];
      if (this.simTime >= mission.nextAt && mission.shells < mission.totalShells) {
        mission.shells += 1;
        const target = mission.target;
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * 7;
        const pos = target.ground.clone();
        pos.x += Math.cos(angle) * radius;
        pos.z += Math.sin(angle) * radius;
        pos.y += 0.8;
        this.fx.explosion(pos, 1.45);
        this.audio.artillery(this.camera.position.distanceTo(pos));
        const distanceToTarget = Math.hypot(pos.x - target.aim.x, pos.z - target.aim.z);
        if (distanceToTarget < target.radius + 10) this.sortie.shotsHit += 1;
        this.applyBlast(pos, { radius: 34, damage: 112 }, target.destroyed ? null : target);
        mission.nextAt += 0.56;
        if (target.destroyed) this.designatedId = null;
        if (mission.shells >= mission.totalShells) {
          this.fireMissions.splice(i, 1);
          this.designatedId = this.fireMissions[0]?.target.id ?? null;
        }
      }
    }
  }

  damageDrone(amount, source) {
    if (!this.isFlying || !this.drone) return;
    this.drone.hp = Math.max(0, this.drone.hp - amount);
    this.hud.damage(amount);
    this.audio.hit(1, 1);
    this.fx.addShake(0.18, 0.22);
    this.glitch = Math.max(this.glitch, 0.35);
    if (this.simTime - this.lastHitNotice > 4) {
      this.lastHitNotice = this.simTime;
      this.hud.notify('AIRFRAME HIT', `${source} // HULL ${Math.round(this.drone.hp)}%`, 'warning', 3000);
    }
    if (this.drone.hp <= 0) this.destroyDrone(source);
  }

  destroyDrone(source) {
    if (!this.isFlying || !this.drone) return;
    const pos = this.drone.position.clone();
    this.fx.explosion(pos, 1.35);
    this.audio.explosion(this.camera.position.distanceTo(pos), 1.25);
    this.drone.model.visible = false;
    if (this.drone.cfg.warhead) {
      const reduced = { radius: this.drone.cfg.warhead.radius * 0.7, damage: this.drone.cfg.warhead.damage * 0.45 };
      this.applyBlast(pos, reduced, null);
    }
    this.beginEnd('destroyed', `Airframe destroyed by ${source}. Feed terminated.`, pos, 2.35);
  }

  beginEnd(type, reason, focus, delay) {
    if (this.mode === 'ending' || this.mode === 'debrief') return;
    this.mode = 'ending';
    this.isFlying = false;
    this.endType = type;
    this.endReason = reason;
    this.endFocus.copy(focus ?? this.drone?.position ?? this.camera.position);
    this.endTimer = delay;
    this.endAngle = Math.atan2(this.camera.position.z - this.endFocus.z, this.camera.position.x - this.endFocus.x);
    this.keys.clear();
    this.dragging = false;
    this.hud.clearCombatUI();
    this.hud.endLaunchSequence();
    this.hud.hideHint();
    this.audio.stopDrone();
    for (const m of this.missiles) {
      this.scene.remove(m.group);
      disposeObject3D(m.group, false);
    }
    this.missiles = [];
    this.designatedId = null;
  }

  updateEnding(dt, fromFlight = false) {
    if (!fromFlight) {
      this.endTimer -= dt;
      this.updateFlares(dt);
      this.updateChain(dt);
      this.updateFireMissions(dt);
      this.updateWorldAndEffects(dt);
    }
    this.endAngle += dt * 0.18;
    const focus = this.endFocus;
    const radius = 29 + Math.min(30, this.flightTime * 0.12);
    this._v.set(
      focus.x + Math.cos(this.endAngle) * radius,
      Math.max(terrainHeight(focus.x, focus.z) + 9, focus.y + 12),
      focus.z + Math.sin(this.endAngle) * radius,
    );
    this.camera.position.lerp(this._v, 1 - Math.exp(-2.0 * dt));
    this.camera.lookAt(focus);
    this.camera.fov = damp(this.camera.fov, 55, 3, dt);
    this.camera.updateProjectionMatrix();
    const shake = this.fx.getShakeOffset(this.simTime);
    this.camera.position.add(shake);
    this.fx.update(dt, this.camera, this.simTime);
    this.camera.updateMatrixWorld(true);
    this.renderFrame();
    if (!fromFlight && this.endTimer <= 0) this.finalizeSortie();
  }

  abortSortie() {
    if (this.mode === 'hangar' || this.mode === 'debrief') return;
    this.hud.setPaused(false);
    this.isFlying = false;
    this.endType = 'abort';
    this.endReason = 'Operator ended the sortie. Airframe and footage recovered.';
    this.audio.stopDrone();
    if (this.fireMissions.length) {
      this.fireMissions = [];
      this.designatedId = null;
    }
    this.finalizeSortie();
  }

  finalizeSortie() {
    if (this.finalized) return;
    this.finalized = true;
    this.mode = 'debrief';
    this.isFlying = false;
    this.hud.endLaunchSequence();
    this.audio.stopDrone();
    this.progress.sorties += 1;
    this.progress.bestSortie = Math.max(this.progress.bestSortie, this.sortie?.earned ?? 0);
    this.progress.threat = clamp(1 + this.progress.sorties * 0.03, 1, 1.9);
    this.nextWeather = weatherForSortie(this.progress.sorties);
    this.save();
    const kills = this.sortie?.kills ?? [];
    const shots = this.sortie?.shotsFired ?? 0;
    const hits = this.sortie?.shotsHit ?? 0;
    const accuracy = shots > 0 ? `${Math.round((hits / shots) * 100)}%` : '—';
    const nextUnlock = DRONES.find((d) => !this.progress.owned.includes(d.id) && this.progress.cash >= d.price);
    let kicker = 'SORTIE COMPLETE';
    let title = 'FEED<br>TERMINATED';
    let reason = this.endReason || 'The feed has ended.';
    if (this.endType === 'abort') { kicker = 'SORTIE CLOSED'; title = 'FEED<br>RECOVERED'; }
    else if (this.endType === 'impact' && kills.length) { kicker = 'IMPACT CONFIRMED'; title = 'TARGET<br>DESTROYED'; }
    else if (this.endType === 'battery') { kicker = 'LINK LOST'; title = 'POWER<br>EXHAUSTED'; }
    else if (this.endType === 'destroyed') { kicker = 'AIRFRAME LOST'; title = 'FEED<br>TERMINATED'; }
    else if (this.endType === 'crash' || (this.endType === 'impact' && !kills.length)) { kicker = 'NO CONFIRMED KILL'; title = 'FEED<br>LOST'; }
    this.hud.showDebrief({
      kicker,
      title,
      reason,
      time: this.flightTime,
      targets: kills.length,
      accuracy,
      earned: this.sortie?.earned ?? 0,
      cash: this.progress.cash,
      list: kills,
      unlockText: nextUnlock ? `NEW AIRFRAME AVAILABLE: ${nextUnlock.name} // ${formatMoney(nextUnlock.price)}` : '',
    });
    this.hud.clearMarkers();
    this.hud.clearNotices();
  }

  returnToHangar() {
    if (this.mode !== 'debrief') return;
    this.mode = 'hangar';
    this.weather = this.nextWeather ?? weatherForSortie(this.progress.sorties);
    this.hud.setWeather(this.weather);
    this.previewId = this.progress.selected;
    this.setPreviewModel(this.previewId);
    this.hud.showHangar();
    this.hud.updateHangar(this.progress, this.previewId);
    this.hud.setAudio(this.progress.muted);
    this.hud.clearCombatUI();
    this.hud.endLaunchSequence();
    this.audio.stopDrone();
    this.resizePreview();
    this.save();
  }

  // ------------------------------------------------------------------ camera
  updateCameraFlight(dt) {
    const drone = this.drone;
    if (!drone) return;
    if (!this.dragging) {
      this.look.yaw = damp(this.look.yaw, 0, 3.4, dt);
      this.look.pitch = damp(this.look.pitch, 0, 3.4, dt);
    }
    if (this.cameraMode === 'fpv') {
      this._v.copy(drone.position).addScaledVector(drone.forward, drone.cfg.radius * 0.8 + 0.55);
      this._v.y += 0.38;
      this._v.y = Math.max(this._v.y, terrainHeight(this._v.x, this._v.z) + 1.0);
      this.camera.position.copy(this._v);
      this.camera.rotation.set(drone.pitch + this.look.pitch, drone.yaw + this.look.yaw, -drone.roll * 0.32, 'YXZ');
      this.camera.fov = damp(this.camera.fov, clamp(72 / this.zoom, 11, 76), 9, dt);
    } else {
      const camYaw = drone.yaw + this.look.yaw;
      const dist = 15.5 + drone.cfg.radius * 0.9;
      const height = 4.3 - this.look.pitch * dist * 0.82;
      this._v.set(
        drone.position.x + Math.sin(camYaw) * dist,
        drone.position.y + height,
        drone.position.z + Math.cos(camYaw) * dist,
      );
      this._v.y = Math.max(this._v.y, terrainHeight(this._v.x, this._v.z) + 2.0);
      this.camera.position.lerp(this._v, 1 - Math.exp(-6.2 * dt));
      this._v2.copy(drone.position).addScaledVector(drone.forward, 25);
      this._v2.y += 2.4;
      this.cameraLook.lerp(this._v2, 1 - Math.exp(-5.4 * dt));
      this.camera.lookAt(this.cameraLook);
      this.camera.fov = damp(this.camera.fov, clamp(61 / this.zoom, 11, 72), 9, dt);
    }
    this.camera.updateProjectionMatrix();
    this.camera.position.add(this.fx.getShakeOffset(this.simTime));
    this.camera.updateMatrixWorld(true);
    if (this.cameraMode === 'chase') {
      this.camera.position.x = Math.max(-WORLD.half + 4, Math.min(WORLD.half - 4, this.camera.position.x));
      this.camera.position.z = Math.max(-WORLD.half + 4, Math.min(WORLD.half - 4, this.camera.position.z));
    }
  }

  updateWorldAndEffects(dt) {
    if (this.world) this.world.update(dt, this.simTime, this);
    if (this.fx) this.fx.update(dt, this.camera, this.simTime);
    if (this.weatherFx) this.weatherFx.update(dt, this.camera);
    if (this.weather.id === 'rain') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 7 + Math.random() * 13;
        this.hud.flashLightning(0.28 + Math.random() * 0.18);
        this.audio.thunder(900 + Math.random() * 900);
      }
    }
  }

  // ------------------------------------------------------------------ HUD
  getGroundImpact(maxDistance = 1600) {
    const drone = this.drone;
    if (!drone || drone.forward.y > -0.015) return null;
    const f = drone.forward;
    let px = drone.position.x;
    let py = drone.position.y;
    let pz = drone.position.z;
    let ax = px, ay = py, az = pz;
    const step = 10;
    for (let d = 0; d <= maxDistance; d += step) {
      ax = px; ay = py; az = pz;
      px += f.x * step;
      py += f.y * step;
      pz += f.z * step;
      const ground = terrainHeight(px, pz) + 0.25;
      if (py <= ground) {
        let lo = 0;
        let hi = 1;
        let bx = px, by = py, bz = pz;
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) * 0.5;
          const mx = ax + (px - ax) * mid;
          const my = ay + (py - ay) * mid;
          const mz = az + (pz - az) * mid;
          if (my <= terrainHeight(mx, mz) + 0.25) {
            hi = mid; bx = mx; by = my; bz = mz;
          } else {
            lo = mid;
          }
        }
        this._impactPoint.set(bx, terrainHeight(bx, bz) + 0.3, bz);
        return this._impactPoint;
      }
    }
    return null;
  }

  updateHUD(dt = 1 / 60) {
    const drone = this.drone;
    if (!drone) return;
    const impactPoint = this.getGroundImpact(1500);
    const target = this.world.findTargetUnderReticle(this.camera, 1400);
    const targetDistance = target ? Math.hypot(
      drone.position.x - target.aim.x,
      drone.position.y - target.aim.y,
      drone.position.z - target.aim.z,
    ) : 0;
    let maxLock = 0;
    for (const t of this.world.targets) {
      if (!t.destroyed && t.kind === 'manpads') maxLock = Math.max(maxLock, t.ai.lock / 2.8);
    }
    const altitude = drone.altitude;
    const low = altitude < 38 && drone.forward.y < -0.14;
    const heading = headingFromYaw(drone.yaw);
    const objective = drone.cfg.id === 'orlan'
      ? (drone.artillery > 0 ? 'DESIGNATE TARGETS FOR ARTILLERY — SPACE' : 'FIRE MISSIONS EXPENDED — RETURN TO CONTROL')
      : 'STRIKE INFRASTRUCTURE / ARMOUR / PERSONNEL';
    const cameraMode = this.cameraMode === 'fpv'
      ? `OPTIC · ${this.zoom.toFixed(1)}×`
      : `CHASE · ${this.zoom.toFixed(1)}×`;
    const staticLevel = clamp(clamp((0.52 - drone.signal) * 1.2, 0, 0.4) + this.glitch, 0, 0.75);
    this.hud.updateFlight({
      drone,
      cash: this.progress.cash,
      flightTime: this.flightTime,
      threat: this.progress.threat,
      speed: drone.speed,
      altitude,
      heading,
      vertical: drone.forward.y * drone.speed,
      power: drone.power,
      hull: drone.hp,
      link: drone.signal,
      flares: drone.flares,
      arty: drone.artillery,
      cameraMode,
      objective,
      targets: this.world.targets,
      designated: this.designatedId,
      target,
      targetDistance,
      missileWarning: this.missiles.length > 0,
      lockWarning: this.missiles.length === 0 && maxLock > 0.12,
      samLock: Math.min(1, maxLock),
      aaWarning: this.aaWarningTimer > 0,
      lowWarning: low,
      abortWarning: false,
      static: staticLevel,
      camera: this.camera,
      impactPoint,
    });
    this.audio.update(this.isFlying ? dt : 0, Math.min(1, maxLock), this.missiles.length > 0);
  }

  // ------------------------------------------------------------------ render
  renderFrame() {
    this.renderer.render(this.scene, this.camera);
  }

  animate() {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.mode === 'hangar') {
      this.updatePreview(dt);
      return;
    }
    if (this.mode === 'paused') {
      this.renderFrame();
      return;
    }
    if (this.mode === 'debrief') {
      this.renderFrame();
      return;
    }
    this.simTime += dt;
    if (this.mode === 'launch') {
      this.updateLaunch(dt);
    } else if (this.mode === 'flight') {
      this.updateFlight(dt);
    } else if (this.mode === 'ending') {
      this.updateEnding(dt);
    }
  }
}
