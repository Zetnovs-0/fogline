import * as THREE from '../vendor/three.module.js';
import { DRONES, DRONE_BY_ID, TARGET_TYPES, WORLD } from './config.js';
import { formatMoney, formatTime, headingFromYaw, roadCenterX } from './utils.js';

const $ = (id) => document.getElementById(id);

const ICONS = {
  kub: `<svg viewBox="0 0 100 56" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M7 28 L35 20 L65 20 L93 28 L65 34 L35 34 Z"/><path d="M45 20 L50 10 L55 20 M44 34 L50 44 L56 34"/><circle cx="50" cy="28" r="3"/></svg>`,
  lancet: `<svg viewBox="0 0 100 56" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M50 6 L58 20 L92 48 L62 36 L50 50 L38 36 L8 48 L42 20 Z"/><path d="M50 6 L50 50"/><circle cx="50" cy="29" r="4"/></svg>`,
  orlan: `<svg viewBox="0 0 100 56" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M5 25 L92 25"/><path d="M50 25 L50 47"/><path d="M40 44 L60 44"/><path d="M44 16 L56 16 L56 25"/><circle cx="50" cy="33" r="4"/><path d="M35 25 L42 31 M65 25 L58 31"/></svg>`,
  geran: `<svg viewBox="0 0 100 56" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M50 7 L92 44 L58 35 L50 47 L42 35 L8 44 Z"/><path d="M50 7 L50 38"/><path d="M43 48 L57 48"/></svg>`,
  lancet_m: `<svg viewBox="0 0 100 56" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M50 3 L58 19 L96 47 L64 36 L50 52 L36 36 L4 47 L42 19 Z"/><path d="M50 3 L50 52" stroke-dasharray="2 2"/><circle cx="50" cy="29" r="5"/><path d="M45 12 L55 12"/></svg>`,
};

export class HUD {
  constructor() {
    this.el = {
      app: $('app'), flight: $('flight-ui'), hangar: $('hangar'), pause: $('pause'), debrief: $('debrief'),
      loading: $('loading'), fatal: $('fatal'), fatalMsg: $('fatal-message'),
      credits: $('hud-credits'), clock: $('sortie-clock'), threat: $('hud-threat'),
      droneName: $('hud-drone-name'), speed: $('tele-speed'), alt: $('tele-alt'), hdg: $('tele-hdg'), vert: $('tele-vert'),
      power: $('bar-power'), powerVal: $('val-power'), hull: $('bar-hull'), hullVal: $('val-hull'),
      linkBars: [...document.querySelectorAll('#signal-bars i')], linkVal: $('link-value'),
      reticle: $('reticle'), reticleCaption: $('reticle-caption'), markers: $('markers'),
      tp: $('target-panel'), tpType: $('tp-type'), tpName: $('tp-name'), tpDist: $('tp-distance'), tpHp: $('tp-hpbar'),
      tpNote: $('tp-note'), tpAction: $('tp-action'),
      warningMissile: $('warning-missile'), warningLock: $('warning-lock'), warningLockBar: document.querySelector('#warning-lock .lock-meter span'),
      warningAA: $('warning-aa'), warningLow: $('warning-low'), warningAbort: $('warning-abort'),
      minimap: $('minimap'), compassStrip: $('compass-strip'), compass: $('compass'),
      impactMarker: $('impact-marker'), impactDist: $('impact-dist'),
      cameraMode: $('camera-mode'), loadoutTitle: $('loadout-title'), loadoutValue: $('loadout-value'),
      flares: $('flare-count'), arty: $('arty-count'), objective: $('objective-text'),
      flightHint: $('flight-hint'), flightHintText: $('flight-hint-text'), notices: $('notices'),
      damageFlash: $('damage-flash'), staticOverlay: $('static-overlay'), lightningFlash: $('lightning-flash'),
      pauseBtn: $('btn-pause'), btnResume: $('btn-resume'), btnAbort: $('btn-abort'), btnMutePause: $('btn-mute-pause'),
      btnPause: $('btn-pause'), btnHangar: $('btn-hangar'), btnAction: $('btn-action'), btnLaunch: $('launch-btn'),
      btnAudio: $('btn-audio'), cards: $('drone-cards'), cash: $('hangar-cash'), sorties: $('hangar-sorties'),
      hangarThreat: $('hangar-threat'), hangarWeather: $('hangar-weather'), hudWeather: $('hud-weather'), briefThreat: $('brief-threat-label'), threatFill: $('threat-fill'), threatCopy: $('threat-copy'),
      previewName: $('preview-name'), previewLatin: $('preview-latin'), previewRole: $('preview-role'), previewMaker: $('preview-maker'),
      previewIndex: $('preview-index'), specRole: $('spec-role'), specDesc: $('spec-desc'), specAbility: $('spec-ability'),
      specPrice: $('spec-price'), specSpeed: $('spec-speed'), specSpeedVal: $('spec-speed-val'),
      specEndurance: $('spec-endurance'), specEnduranceVal: $('spec-endurance-val'), specWarhead: $('spec-warhead'),
      specWarheadVal: $('spec-warhead-val'), specAgility: $('spec-agility'), specAgilityVal: $('spec-agility-val'),
      specOptics: $('spec-optics'), specOpticsVal: $('spec-optics-val'), launchReady: $('launch-ready'),
      launchSub: $('launch-sub'), toastRoot: $('toast-root'),
      dbKicker: $('debrief-kicker'), dbTitle: $('debrief-title'), dbReason: $('debrief-reason'), dbTime: $('db-time'),
      dbTargets: $('db-targets'), dbAccuracy: $('db-accuracy'), dbEarned: $('db-earned'), dbList: $('db-list'),
      dbBalance: $('db-balance'), dbUnlock: $('db-unlock'),
      launchSequence: $('launch-sequence'), lsCount: $('ls-count'), lsSub: $('ls-sub'), lsBar: $('ls-bar-fill'),
    };
    this.callbacks = {};
    this.markerMap = new Map();
    this.noticeTimeouts = new Set();
    this.hintTimeout = null;
    this.buildCompass();
    this.bindUI();
    this.minimapCtx = this.el.minimap.getContext('2d');
    this._ndc = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
  }

  setCallbacks(cb) { this.callbacks = cb; }

  bindUI() {
    this.el.btnPause.addEventListener('click', () => this.callbacks.onPause?.());
    this.el.btnResume.addEventListener('click', () => this.callbacks.onResume?.());
    this.el.btnAbort.addEventListener('click', () => this.callbacks.onAbort?.());
    this.el.btnMutePause.addEventListener('click', () => this.callbacks.onMute?.());
    this.el.btnAudio.addEventListener('click', () => this.callbacks.onMute?.());
    this.el.btnHangar.addEventListener('click', () => this.callbacks.onHangar?.());
    this.el.btnAction.addEventListener('click', () => this.callbacks.onAction?.());
    this.el.btnLaunch.addEventListener('click', () => this.callbacks.onLaunch?.());
    this.el.cards.addEventListener('click', (e) => {
      const card = e.target.closest('.drone-card');
      if (!card) return;
      this.callbacks.onPreview?.(card.dataset.id);
    });
  }

  buildCompass() {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const frag = document.createDocumentFragment();
    for (let copy = 0; copy < 3; copy++) {
      for (let i = 0; i < 24; i++) {
        const deg = i * 15;
        const tick = document.createElement('div');
        tick.className = 'compass-tick';
        if (deg % 90 === 0) tick.classList.add('cardinal');
        else if (deg % 45 === 0) tick.classList.add('major');
        const label = document.createElement('span');
        label.textContent = deg % 45 === 0 ? dirs[(deg / 45) % 8] : String(deg).padStart(2, '0');
        const mark = document.createElement('i');
        tick.append(label, mark);
        frag.append(tick);
      }
    }
    this.el.compassStrip.append(frag);
    this.compassTickWidth = 30;
  }

  setLoadingDone() {
    this.el.loading.classList.add('out');
    setTimeout(() => this.el.loading.classList.add('hidden'), 800);
  }

  showFatal(message) {
    this.el.fatalMsg.textContent = message;
    this.el.loading.classList.add('hidden');
    this.el.fatal.classList.remove('hidden');
  }

  showHangar() {
    this.el.hangar.classList.remove('hidden');
    this.el.flight.classList.add('hidden');
    this.el.pause.classList.add('hidden');
    this.el.debrief.classList.add('hidden');
    this.el.app.classList.remove('view-fpv');
  }

  showFlight() {
    this.el.hangar.classList.add('hidden');
    this.el.flight.classList.remove('hidden');
    this.el.debrief.classList.add('hidden');
    this.el.pause.classList.add('hidden');
  }

  setPaused(paused) {
    this.el.pause.classList.toggle('hidden', !paused);
  }

  startLaunchSequence() {
    this.el.launchSequence.classList.remove('hidden');
    this.el.lsCount.textContent = '3';
    this.el.lsSub.textContent = 'FEED HANDOVER / AIRFRAME ON RAIL';
    this.el.lsBar.style.width = '4%';
  }

  setLaunchSequence(text, sub, progress) {
    this.el.lsCount.textContent = text;
    if (sub) this.el.lsSub.textContent = sub;
    if (progress !== undefined) this.el.lsBar.style.width = `${progress}%`;
  }

  endLaunchSequence() {
    this.el.launchSequence.classList.add('hidden');
  }

  clearMarkers() {
    this.markerMap.clear();
    this.el.markers.innerHTML = '';
  }


  setFpv(fpv) {
    this.el.app.classList.toggle('view-fpv', fpv);
  }

  setAudio(muted) {
    const text = muted ? 'AUDIO OFF' : 'AUDIO ON';
    this.el.btnAudio.textContent = text;
    this.el.btnMutePause.textContent = text;
  }

  setWeather(weather) {
    this.weather = weather;
    for (const id of ['fog', 'snow', 'rain', 'smoke', 'dawn']) {
      this.el.app.classList.remove(`weather-${id}`);
    }
    this.el.app.classList.add(`weather-${weather.id}`);
    this.el.hangarWeather.textContent = weather.short;
    this.el.hangarWeather.title = `${weather.name} · ${weather.temp} · ${weather.wind}`;
    this.el.hudWeather.textContent = `${weather.name} · ${weather.temp}`;
    if (this.el.lightningFlash) {
      this.el.lightningFlash.style.transition = 'none';
      this.el.lightningFlash.style.opacity = '0';
    }
  }

  updateHangar(state, previewId) {
    this.el.cash.textContent = formatMoney(state.cash);
    this.el.sorties.textContent = String(state.sorties);
    this.el.hangarThreat.textContent = `×${state.threat.toFixed(2)}`;
    const threatLevel = state.threat < 1.18 ? 'ELEVATED' : state.threat < 1.45 ? 'HIGH' : 'SEVERE';
    this.el.briefThreat.textContent = threatLevel;
    this.el.threatFill.style.width = `${Math.min(94, 32 + (state.threat - 1) * 150)}%`;
    if (threatLevel === 'ELEVATED') {
      this.el.threatCopy.textContent = 'MANPADS and ZU-23 teams are active. Keep below the cloud deck and use terrain.';
    } else if (threatLevel === 'HIGH') {
      this.el.threatCopy.textContent = 'Air defence is alert and radar-cued. Expect concentrated fire near logistics nodes.';
    } else {
      this.el.threatCopy.textContent = 'The sector is saturated with air defence. Strike fast, use flares, and do not loiter.';
    }
    this.renderCards(state, previewId);
    this.updateSpecPreview(state, previewId);
  }

  renderCards(state, previewId) {
    this.el.cards.innerHTML = '';
    DRONES.forEach((drone, i) => {
      const owned = state.owned.includes(drone.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `drone-card ${owned ? 'owned' : 'locked'} ${drone.id === previewId ? 'active' : ''}`;
      card.dataset.id = drone.id;
      card.innerHTML = `
        <div class="dc-icon">${ICONS[drone.id] ?? ICONS.kub}</div>
        <div class="dc-name">${drone.name}</div>
        <div class="dc-role">${drone.latin} · ${drone.role}</div>
        <div class="dc-foot">
          <span class="dc-state">${owned ? (state.selected === drone.id ? 'EQUIPPED' : 'READY') : 'LOCKED'}</span>
          <b>${owned ? 'OWNED' : formatMoney(drone.price)}</b>
        </div>`;
      this.el.cards.append(card);
    });
  }

  updateSpecPreview(state, previewId) {
    const drone = DRONE_BY_ID[previewId] ?? DRONES[0];
    const index = DRONES.findIndex((d) => d.id === drone.id);
    const owned = state.owned.includes(drone.id);
    this.el.previewName.textContent = drone.name;
    this.el.previewLatin.textContent = drone.latin;
    this.el.previewRole.textContent = drone.role;
    this.el.previewMaker.textContent = drone.maker;
    this.el.previewIndex.textContent = `AIRFRAME 0${index + 1} / 0${DRONES.length}`;
    this.el.specRole.textContent = drone.role;
    this.el.specDesc.textContent = drone.description;
    this.el.specAbility.textContent = drone.ability;
    const warheadDamage = drone.warhead?.damage ?? 0;
    this.el.specSpeed.style.width = `${Math.min(100, (drone.maxSpeed / 60) * 100)}%`;
    this.el.specEndurance.style.width = `${Math.min(100, (drone.endurance / 720) * 100)}%`;
    this.el.specWarhead.style.width = `${drone.warhead ? Math.min(100, (warheadDamage / 340) * 100) : 8}%`;
    this.el.specAgility.style.width = `${Math.min(100, (drone.agility / 1.4) * 100)}%`;
    this.el.specOptics.style.width = `${Math.min(100, (drone.optics / 5.6) * 100)}%`;
    this.el.specSpeedVal.textContent = String(Math.round(drone.maxSpeed * 3.6));
    this.el.specEnduranceVal.textContent = formatTime(drone.endurance);
    this.el.specWarheadVal.textContent = drone.warhead ? `${drone.warhead.mass} KG` : 'NONE';
    this.el.specAgilityVal.textContent = drone.agility.toFixed(2);
    this.el.specOpticsVal.textContent = `${drone.optics.toFixed(1)}×`;
    if (owned) {
      this.el.specPrice.textContent = 'OWNED';
      this.el.btnAction.textContent = 'EQUIPPED';
      this.el.btnAction.disabled = true;
    } else {
      this.el.specPrice.textContent = formatMoney(drone.price);
      const affordable = state.cash >= drone.price;
      this.el.btnAction.textContent = affordable ? `ACQUIRE // ${formatMoney(drone.price)}` : 'INSUFFICIENT FUNDS';
      this.el.btnAction.disabled = !affordable;
    }
    this.el.btnLaunch.disabled = !owned;
    if (owned) {
      this.el.launchReady.textContent = 'AIRFRAME READY';
      this.el.launchSub.textContent = `${drone.name} is fueled and on the rail. Feed switches to the drone after launch.`;
    } else {
      this.el.launchReady.textContent = 'AIRFRAME LOCKED';
      this.el.launchSub.textContent = `Acquire the ${drone.latin} before launch. Earn contract funds by destroying targets.`;
    }
    // Cards highlight preview
    for (const card of this.el.cards.querySelectorAll('.drone-card')) {
      card.classList.toggle('active', card.dataset.id === drone.id);
    }
  }

  updateFlight(d) {
    this.el.credits.textContent = formatMoney(d.cash);
    this.el.clock.textContent = formatTime(d.flightTime);
    this.el.threat.textContent = `THREAT ×${d.threat.toFixed(2)}`;
    this.el.droneName.textContent = d.drone.name;
    this.el.speed.textContent = String(Math.round(d.speed * 3.6));
    this.el.alt.textContent = String(Math.max(0, Math.round(d.altitude)));
    this.el.hdg.textContent = String(Math.round(d.heading)).padStart(3, '0');
    this.el.vert.textContent = `${d.vertical >= 0 ? '+' : ''}${d.vertical.toFixed(1)}`;
    const power = Math.max(0, Math.min(100, d.power));
    const hull = Math.max(0, Math.min(100, d.hull));
    const link = Math.max(0, Math.min(1, d.link));
    this.el.power.style.width = `${power}%`;
    this.el.power.style.background = power > 30 ? 'var(--success)' : 'var(--danger)';
    this.el.powerVal.textContent = `${Math.round(power)}%`;
    this.el.hull.style.width = `${hull}%`;
    this.el.hull.style.background = hull > 55 ? 'var(--accent)' : hull > 25 ? 'var(--danger)' : '#ff2f20';
    this.el.hullVal.textContent = `${Math.round(hull)}%`;
    const lit = Math.round(link * 5);
    this.el.linkBars.forEach((b, i) => b.classList.toggle('on', i < lit));
    this.el.linkVal.textContent = `${Math.round(link * 100)}%`;
    this.el.cameraMode.textContent = d.cameraMode;
    const w = d.drone.warhead;
    this.el.loadoutTitle.textContent = w ? w.label.toUpperCase() : 'RECON / FIRE CONTROL';
    this.el.loadoutValue.textContent = w ? '1 × WARHEAD' : '3 × FIRE MISSIONS';
    this.el.flares.textContent = String(d.flares);
    this.el.arty.textContent = d.drone.id === 'orlan' ? String(d.arty) : '—';
    this.el.objective.textContent = d.objective;
    this.el.warningMissile.classList.toggle('hidden', !d.missileWarning);
    if (d.missileWarning) this.el.warningMissile.classList.add('blink');
    const lock = d.samLock ?? 0;
    this.el.warningLock.classList.toggle('hidden', !d.lockWarning);
    if (d.lockWarning) {
      this.el.warningLock.classList.add('blink');
      this.el.warningLockBar.style.width = `${Math.round(lock * 100)}%`;
    }
    this.el.warningAA.classList.toggle('hidden', !d.aaWarning);
    if (d.aaWarning) this.el.warningAA.classList.add('blink');
    this.el.warningLow.classList.toggle('hidden', !d.lowWarning);
    this.el.warningAbort.classList.toggle('hidden', !d.abortWarning);
    this.el.staticOverlay.style.opacity = String(d.static ?? 0);
    this.el.reticleCaption.textContent = d.cameraMode.startsWith('OPTIC') ? 'STABILIZED OPTIC' : 'FLIGHT VECTOR';
    this.updateCompass(d.heading);
    this.updateMarkers(d.targets, d.camera, d.drone, d.designated);
    this.updateImpactMarker(d.impactPoint, d.camera, d.drone);
    this.updateTargetPanel(d);
    this.drawMinimap(d.targets, d.drone, d.heading, d.camera);
  }

  updateCompass(heading) {
    const w = this.el.compass.clientWidth || 490;
    const shift = -(720 + 15 + (heading % 360) * 2 - w / 2);
    this.el.compassStrip.style.transform = `translateX(${shift}px)`;
  }

  updateMarkers(targets, camera, drone, designated) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.getWorldDirection(this._camDir);
    for (const target of targets) {
      let marker = this.markerMap.get(target.id);
      if (!marker) {
        const el = document.createElement('div');
        const markerClass = target.type === 'infrastructure' ? 'infra' : target.type === 'infantry' ? 'personnel' : target.type === 'vehicle' ? 'enemy' : target.type;
        el.className = `marker ${markerClass}`;
        el.innerHTML = '<div class="m-box"></div><div class="m-label"></div><div class="m-dist"></div>';
        this.el.markers.append(el);
        marker = { el, label: el.querySelector('.m-label'), dist: el.querySelector('.m-dist'), lastLabel: '', lastDist: '' };
        this.markerMap.set(target.id, marker);
      }
      if (target.destroyed) {
        marker.el.style.display = 'none';
        continue;
      }
      const aim = target.aim;
      this._v.copy(aim).sub(camera.position);
      const dist = this._v.length();
      if (dist > 1250 || (target.type === 'infantry' && dist > 330 && target.id !== designated)) {
        marker.el.style.display = 'none';
        continue;
      }
      if (this._v.dot(this._camDir) <= 0) {
        marker.el.style.display = 'none';
        continue;
      }
      this._ndc.copy(aim).project(camera);
      if (this._ndc.z < -1 || this._ndc.z > 1 || Math.abs(this._ndc.x) > 1.15 || Math.abs(this._ndc.y) > 1.15) {
        marker.el.style.display = 'none';
        continue;
      }
      marker.el.style.display = '';
      const x = (this._ndc.x * 0.5 + 0.5) * w;
      const y = (-this._ndc.y * 0.5 + 0.5) * h;
      marker.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      const showText = dist < 720 || target.id === designated;
      marker.label.style.display = showText ? '' : 'none';
      marker.dist.style.display = showText ? '' : 'none';
      const label = target.short;
      if (marker.lastLabel !== label) {
        marker.label.textContent = label;
        marker.lastLabel = label;
      }
      const distText = `${Math.round(dist)} M`;
      if (marker.lastDist !== distText) {
        marker.dist.textContent = distText;
        marker.lastDist = distText;
      }
      marker.el.classList.toggle('designated', target.id === designated);
    }
  }

  updateImpactMarker(point, camera, drone) {
    if (!point) {
      this.el.impactMarker.classList.add('hidden');
      return;
    }
    this._v.copy(point).sub(camera.position);
    camera.getWorldDirection(this._camDir);
    if (this._v.dot(this._camDir) <= 0) {
      this.el.impactMarker.classList.add('hidden');
      return;
    }
    this._ndc.copy(point).project(camera);
    if (this._ndc.z < -1 || this._ndc.z > 1 || Math.abs(this._ndc.x) > 1.1 || Math.abs(this._ndc.y) > 1.1) {
      this.el.impactMarker.classList.add('hidden');
      return;
    }
    this.el.impactMarker.classList.remove('hidden');
    const x = (this._ndc.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this._ndc.y * 0.5 + 0.5) * window.innerHeight;
    this.el.impactMarker.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    const d = drone.position.distanceTo(point);
    this.el.impactDist.textContent = `IMPACT ${Math.round(d)}M`;
  }

  updateTargetPanel(d) {
    const target = d.target;
    if (!target || target.destroyed) {
      this.el.tp.classList.add('hidden');
      this.el.reticle.classList.remove('lock', 'designate');
      return;
    }
    this.el.tp.classList.remove('hidden');
    this.el.tpType.textContent = TARGET_TYPES[target.type]?.label ?? target.type.toUpperCase();
    this.el.tpType.style.color = TARGET_TYPES[target.type]?.color ?? 'var(--accent)';
    this.el.tpName.textContent = target.name;
    this.el.tpDist.textContent = `${Math.round(d.targetDistance)} M`;
    this.el.tpHp.style.width = `${Math.max(0, (target.hp / target.maxHp) * 100)}%`;
    this.el.tpNote.textContent = target.note;
    const canDesignate = d.drone.id === 'orlan' && d.arty > 0;
    this.el.tpAction.classList.remove('hidden');
    this.el.tpAction.textContent = d.drone.id === 'orlan'
      ? (d.arty > 0 ? 'SPACE — FIRE MISSION' : 'FIRE MISSIONS EXPENDED')
      : 'DIVE TO IMPACT — FUSE ARMED';
    this.el.reticle.classList.toggle('lock', d.drone.id !== 'orlan');
    this.el.reticle.classList.toggle('designate', canDesignate);
  }

  drawMinimap(targets, drone, heading, camera) {
    const now = performance.now();
    if (this.lastMapDraw && now - this.lastMapDraw < 90) return;
    this.lastMapDraw = now;
    const ctx = this.minimapCtx;
    const w = 440;
    const h = 440;
    const half = WORLD.half;
    const sx = (x) => ((x + half) / (half * 2)) * w;
    const sy = (z) => ((z + half) / (half * 2)) * h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0e100c';
    ctx.fillRect(0, 0, w, h);
    // grid
    ctx.strokeStyle = 'rgba(180,176,148,0.09)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const p = (i / 10) * w;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
    }
    // main road
    ctx.strokeStyle = 'rgba(160,154,128,0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let z = 860, i = 0; z >= -940; z -= 40, i++) {
      const x = roadCenterX(z);
      if (i === 0) ctx.moveTo(sx(x), sy(z)); else ctx.lineTo(sx(x), sy(z));
    }
    ctx.stroke();
    // front line
    ctx.strokeStyle = 'rgba(220,90,66,0.24)';
    ctx.setLineDash([8, 9]);
    ctx.beginPath();
    ctx.moveTo(sx(-700), sy(-492));
    ctx.bezierCurveTo(sx(-200), sy(-470), sx(220), sy(-510), sx(700), sy(-492));
    ctx.stroke();
    ctx.setLineDash([]);
    // base
    ctx.fillStyle = '#d7a44c';
    ctx.fillRect(sx(35) - 4, sy(690) - 4, 8, 8);
    ctx.strokeStyle = 'rgba(215,164,76,0.5)';
    ctx.beginPath(); ctx.arc(sx(35), sy(690), 15, 0, Math.PI * 2); ctx.stroke();
    // AA range rings
    for (const t of targets) {
      if (t.destroyed || (t.type !== 'aa' && t.kind !== 'radar')) continue;
      const r = t.kind === 'radar' ? 30 : 22;
      ctx.strokeStyle = t.kind === 'radar' ? 'rgba(255,178,74,0.16)' : 'rgba(255,80,60,0.12)';
      ctx.beginPath(); ctx.arc(sx(t.aim.x), sy(t.aim.z), r, 0, Math.PI * 2); ctx.stroke();
    }
    // target marks
    for (const t of targets) {
      const x = sx(t.aim.x);
      const y = sy(t.aim.z);
      if (t.destroyed) {
        ctx.strokeStyle = '#5b5c51';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4); ctx.stroke();
      } else if (t.type === 'infantry') {
        ctx.fillStyle = '#ffd56b';
        ctx.fillRect(x - 2, y - 2, 4, 4);
      } else if (t.type === 'vehicle') {
        ctx.fillStyle = '#ff7657';
        ctx.fillRect(x - 3, y - 3, 6, 6);
      } else if (t.type === 'aa') {
        ctx.fillStyle = '#ff4d42';
        ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y + 4); ctx.lineTo(x - 5, y + 4); ctx.closePath(); ctx.fill();
      } else {
        ctx.strokeStyle = '#ffb24a';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x - 4, y - 4, 8, 8);
      }
    }
    // drone
    if (drone) {
      const x = sx(drone.position.x);
      const y = sy(drone.position.z);
      const yaw = Math.atan2(-drone.forward.x, -drone.forward.z);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-yaw);
      // sensor cone
      ctx.fillStyle = 'rgba(215,164,76,0.09)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 48, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe0a0';
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(5, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-5, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // line to base
      ctx.strokeStyle = 'rgba(215,164,76,0.14)';
      ctx.setLineDash([3, 7]);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(sx(35), sy(690)); ctx.stroke();
      ctx.setLineDash([]);
    }
    // sweep
    const t = performance.now() / 1000;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((t * 0.8) % (Math.PI * 2));
    const grad = ctx.createLinearGradient(0, 0, 0, -150);
    grad.addColorStop(0, 'rgba(169,191,139,0)');
    grad.addColorStop(1, 'rgba(169,191,139,0.11)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 160, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.1); ctx.closePath(); ctx.fill();
    ctx.restore();
    // heading north
    ctx.fillStyle = 'rgba(222,217,200,0.45)';
    ctx.font = '18px monospace';
    ctx.fillText('N', w / 2 - 6, 20);
  }

  notify(title, sub = '', kind = '', duration = 3800) {
    while (this.el.notices.children.length >= 4) {
      this.el.notices.firstElementChild.remove();
    }
    const el = document.createElement('div');
    el.className = `notice ${kind}`;
    el.innerHTML = `<strong>${title}</strong>${sub ? `<span>${sub}</span>` : ''}`;
    this.el.notices.append(el);
    const timeout = setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 420);
      this.noticeTimeouts.delete(timeout);
    }, duration);
    this.noticeTimeouts.add(timeout);
  }

  toast(text) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    this.el.toastRoot.append(el);
    setTimeout(() => el.remove(), 4200);
  }

  showHint(text, duration = 9000) {
    clearTimeout(this.hintTimeout);
    this.el.flightHintText.textContent = text;
    this.el.flightHint.classList.remove('hidden', 'out');
    this.hintTimeout = setTimeout(() => {
      this.el.flightHint.classList.add('out');
      setTimeout(() => this.el.flightHint.classList.add('hidden'), 650);
    }, duration);
  }

  hideHint() {
    clearTimeout(this.hintTimeout);
    this.el.flightHint.classList.add('out', 'hidden');
  }

  flashLightning(strength = 0.35) {
    const el = this.el.lightningFlash;
    el.style.transition = 'none';
    el.style.opacity = String(strength);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.style.transition = 'opacity 0.55s ease-out';
        el.style.opacity = '0';
      });
    });
  }

  damage(amount = 10) {
    this.el.damageFlash.style.transition = 'none';
    this.el.damageFlash.style.opacity = String(Math.min(0.9, 0.22 + amount / 60));
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.el.damageFlash.style.transition = 'opacity 0.6s';
        this.el.damageFlash.style.opacity = '0';
      });
    });
  }

  setAbortWarning(on) {
    this.el.warningAbort.classList.toggle('hidden', !on);
  }

  clearCombatUI() {
    for (const el of [this.el.warningMissile, this.el.warningLock, this.el.warningAA, this.el.warningLow, this.el.warningAbort, this.el.tp, this.el.impactMarker]) {
      el.classList.add('hidden');
    }
    this.el.reticle.classList.remove('lock', 'designate');
    this.el.reticleCaption.textContent = 'FLIGHT VECTOR';
    this.el.damageFlash.style.opacity = '0';
    this.el.markers.innerHTML = '';
    this.markerMap.clear();
  }

  clearNotices() {
    for (const t of this.noticeTimeouts) clearTimeout(t);
    this.noticeTimeouts.clear();
    this.el.notices.innerHTML = '';
  }

  showDebrief(d) {
    this.el.flight.classList.add('hidden');
    this.el.debrief.classList.remove('hidden');
    this.el.pause.classList.add('hidden');
    this.el.dbKicker.textContent = d.kicker;
    this.el.dbTitle.innerHTML = d.title;
    this.el.dbReason.textContent = d.reason;
    this.el.dbTime.textContent = formatTime(d.time);
    this.el.dbTargets.textContent = String(d.targets);
    this.el.dbAccuracy.textContent = d.accuracy;
    this.el.dbEarned.textContent = formatMoney(d.earned);
    this.el.dbBalance.textContent = formatMoney(d.cash);
    this.el.dbList.innerHTML = '';
    if (!d.list.length) {
      this.el.dbList.innerHTML = '<div class="db-empty">NO CONFIRMED TARGETS</div>';
    } else {
      for (const row of d.list) {
        const el = document.createElement('div');
        el.className = 'db-row';
        el.innerHTML = `<span>${row.name}</span><span>+ ${formatMoney(row.value)}</span>`;
        this.el.dbList.append(el);
      }
    }
    this.el.dbUnlock.classList.toggle('hidden', !d.unlockText);
    if (d.unlockText) this.el.dbUnlock.textContent = d.unlockText;
  }
}

