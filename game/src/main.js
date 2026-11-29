/* Rooftop Rumble — an original 2-player fighting game.
 * Two fighters, Volt (cyan) and Ember (orange), duel on a city rooftop at dusk.
 * P1: A/D move, W jump, S block, F punch, G kick, H special.
 * P2: Arrow keys move/jump/block, "," punch, "." kick, "/" special.
 * Best of 3 rounds, 60-second timer, health + meter bars, projectiles.
 * All art is drawn in code, all sound is synthesised with WebAudio.
 * No network, no external files. ?demo=1 runs both fighters on AI (attract
 * mode). ?shot=title|fight|special|ko stages a scene and sets
 * window.__shotReady when it is on screen (for screenshots).
 */
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
const W = 960, H = 540, GROUND = 462;
const params = new URLSearchParams(location.search);
const DEMO = params.get('demo') === '1' || params.get('shot') !== null;
const SHOT = params.get('shot');

function fit() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = W * dpr; cv.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fit();
addEventListener('resize', fit);

/* ---------------- audio (synthesised, no files) ---------------- */
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f0, f1, dur, type, vol) {
  const ac = audio(); if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), ac.currentTime + dur);
  g.gain.setValueAtTime(vol, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
}
function noiseBurst(dur, vol, freq) {
  const ac = audio(); if (!ac) return;
  const n = ac.sampleRate * dur, buf = ac.createBuffer(1, n, ac.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = ac.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(ac.destination); src.start();
}
const sfx = {
  punch() { noiseBurst(0.08, 0.5, 900); tone(170, 60, 0.1, 'sine', 0.5); },
  kick() { noiseBurst(0.12, 0.6, 500); tone(120, 38, 0.16, 'sine', 0.6); },
  block() { tone(700, 650, 0.05, 'square', 0.12); },
  special() { tone(280, 980, 0.28, 'sawtooth', 0.22); noiseBurst(0.2, 0.2, 2400); },
  ko() { tone(90, 28, 0.55, 'sine', 0.8); noiseBurst(0.45, 0.5, 300); },
  bell() { tone(880, 880, 0.35, 'sine', 0.3); tone(1318, 1318, 0.3, 'sine', 0.15); },
  jump() { tone(220, 420, 0.09, 'sine', 0.1); },
};

/* ---------------- input ---------------- */
const keys = {};
const PREVENT = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', ',', '.', '/'];
addEventListener('keydown', (e) => {
  if (PREVENT.includes(e.key)) e.preventDefault();
  if (!e.repeat) { keys[e.key.toLowerCase()] = true; keys[e.key] = true; onPress(e.key); }
  audio();
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; keys[e.key] = false; });
cv.addEventListener('mousedown', () => { audio(); onPress('Enter'); });

/* ---------------- fighters ---------------- */
function makeFighter(def, x, facing) {
  return {
    ...def, x, y: GROUND, vx: 0, vy: 0, facing,
    hp: 100, meter: 0, wins: 0,
    state: 'idle', t: 0, atk: null, atkHasHit: false,
    hitstun: 0, blockstun: 0, ko: false, walkPhase: 0, flash: 0,
  };
}
const VOLT = { name: 'VOLT', color: '#28d8ff', dark: '#0a6d8a', glow: '#aef3ff', x0: 300 };
const EMBER = { name: 'EMBER', color: '#ff7a2f', dark: '#8a3a0a', glow: '#ffd2a8', x0: 620 };

const P1_KEYS = { left: 'a', right: 'd', jump: 'w', block: 's', punch: 'f', kick: 'g', special: 'h' };
const P2_KEYS = { left: 'arrowleft', right: 'arrowright', jump: 'arrowup', block: 'arrowdown', punch: ',', kick: '.', special: '/' };

const ATK = {
  punch: { startup: 4, active: 4, recover: 9, range: 62, dmg: 6, stun: 10, meter: 7, h: 30 },
  kick: { startup: 8, active: 5, recover: 15, range: 88, dmg: 10, stun: 15, meter: 10, h: 42 },
  special: { startup: 12, active: 2, recover: 18, range: 0, dmg: 12, stun: 17, meter: 0, h: 30 },
};

let P1, P2, projectiles, particles, floats, shake, hitStop, freezeT;
let phase, phaseT, round, timer, banner, bannerT, winner, shotDone;

function resetMatch() {
  P1 = makeFighter(VOLT, 300, 1);
  P2 = makeFighter(EMBER, 620, -1);
  projectiles = []; particles = []; floats = [];
  shake = 0; hitStop = 0; freezeT = 0;
  round = 1; timer = 60; banner = ''; bannerT = 0; winner = null; shotDone = false;
  startRound();
}
function startRound() {
  P1.x = 300; P2.x = 620; P1.y = P2.y = GROUND; P1.vx = P2.vx = 0; P1.vy = P2.vy = 0;
  P1.hp = P2.hp = 100; P1.meter = P2.meter = Math.min(P1.meter, 50);
  P1.state = P2.state = 'idle'; P1.ko = P2.ko = false; P1.atk = P2.atk = null;
  projectiles = []; phase = 'intro'; phaseT = 0; timer = 60;
  banner = 'ROUND ' + round; bannerT = 90;
}
resetMatch();
phase = 'title'; phaseT = 0;

function other(f) { return f === P1 ? P2 : P1; }
function dist(a, b) { return Math.abs(a.x - b.x); }

function startAttack(f, kind) {
  if (f.state !== 'idle' && f.state !== 'walk') return;
  if (kind === 'special' && f.meter < 30) return;
  if (kind === 'special') f.meter -= 30;
  f.atk = kind; f.t = 0; f.atkHasHit = false; f.state = 'attack'; f.vx = 0;
  if (kind === 'special') sfx.special();
}
function spawnProjectile(f) {
  projectiles.push({ x: f.x + f.facing * 34, y: GROUND - 78, vx: f.facing * 8.5, owner: f, color: f.color, r: 15, life: 90 });
  burst(f.x + f.facing * 40, GROUND - 78, f.color, 8);
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    particles.push({ x, y, vx: (Math.random() - 0.5) * 7, vy: -Math.random() * 5 - 1, life: 18 + Math.random() * 14, color, size: 2 + Math.random() * 3 });
  }
}
function damageNumber(x, y, txt, color) { floats.push({ x, y, txt, color, life: 34 }); }

function applyHit(att, def, dmg, stun, kx) {
  if (def.state === 'block' || def.blockstun > 0) {
    def.hp = Math.max(0, def.hp - 1); def.blockstun = 7; def.vx = kx * 0.4;
    sfx.block(); burst(def.x - def.facing * 26, GROUND - 80, '#cfe8ff', 5);
    return;
  }
  def.hp = Math.max(0, def.hp - dmg);
  def.hitstun = stun; def.state = 'hit'; def.t = 0; def.vx = kx; def.flash = 6; def.atk = null;
  att.meter = Math.min(100, att.meter + (att.atk ? ATK[att.atk].meter : 8));
  def.meter = Math.min(100, def.meter + 4);
  hitStop = dmg >= 10 ? 5 : 3; shake = dmg >= 10 ? 7 : 4;
  burst(def.x - def.facing * 20, GROUND - 80, att.color, dmg >= 10 ? 14 : 8);
  damageNumber(def.x, GROUND - 140, '-' + dmg, att.color);
  if (SHOT === 'fight' && !shotDone && phase === 'fight') { shotDone = true; window.__shotReady = true; }
  if (dmg >= 10) sfx.kick(); else sfx.punch();
  if (def.hp <= 0) endRound(att);
}

function endRound(w) {
  phase = 'roundEnd'; phaseT = 0; winner = w; w.wins++;
  const loser = other(w); loser.ko = true; loser.state = 'ko'; loser.t = 0;
  banner = 'K.O.!'; bannerT = 110; sfx.ko(); shake = 12;
  statusEl.textContent = w.name + ' wins round ' + round;
}

function updateFighter(f, foe, input, dt) {
  f.t++;
  if (f.flash > 0) f.flash--;
  if (f.hitstun > 0) { f.hitstun--; if (f.hitstun === 0 && f.state === 'hit') f.state = 'idle'; }
  if (f.blockstun > 0) { f.blockstun--; if (f.blockstun === 0 && f.state === 'block') f.state = 'idle'; }
  if (f.ko) return;
  f.facing = foe.x >= f.x ? 1 : -1;

  if (f.state === 'attack' && f.atk) {
    const a = ATK[f.atk];
    if (f.t === a.startup + a.active && f.atk === 'special' && !f.atkHasHit) {
      spawnProjectile(f); f.atkHasHit = true;
    }
    if (!f.atkHasHit && f.t >= a.startup && f.t < a.startup + a.active && f.atk !== 'special') {
      const reach = a.range;
      const facingDist = (foe.x - f.x) * f.facing;
      if (facingDist > -10 && facingDist < reach + 24 && Math.abs(foe.y - f.y) < 60) {
        f.atkHasHit = true;
        applyHit(f, foe, a.dmg, a.stun, f.facing * (a.dmg >= 10 ? 6 : 3.5));
      }
    }
    if (f.t >= a.startup + a.active + a.recover) { f.atk = null; f.state = 'idle'; f.t = 0; }
    return;
  }
  if (f.state === 'hit' || f.state === 'block') {
    if (f.state === 'block' && !input.block) { f.state = 'idle'; }
    return;
  }
  // movement
  let move = 0;
  if (input.left) move -= 1;
  if (input.right) move += 1;
  if (input.block && f.y >= GROUND) { f.state = 'block'; f.vx = 0; return; }
  if (input.jump && f.y >= GROUND) { f.vy = -13.5; sfx.jump(); }
  if (input.punch) startAttack(f, 'punch');
  else if (input.kick) startAttack(f, 'kick');
  else if (input.special) startAttack(f, 'special');
  f.vx = move * 3.4;
  if (f.state !== 'attack') f.state = move !== 0 ? 'walk' : 'idle';
  if (move !== 0) f.walkPhase += 0.35;
}

/* ---------------- AI (demo / attract mode) ---------------- */
function aiInput(f, foe, t) {
  const d = dist(f, foe);
  const inp = { left: false, right: false, jump: false, block: false, punch: false, kick: false, special: false };
  if (f.state === 'attack' || f.hitstun > 0 || f.blockstun > 0 || f.ko) return inp;
  // Scripted attacker for screenshots: P1 walks up and punches, P2 stands still (ko shot).
  if ((SHOT === 'ko' || SHOT === 'fight') && f === P1) {
    if (d > 58) { inp[foe.x > f.x ? 'right' : 'left'] = true; return inp; }
    inp.punch = true; return inp;
  }
  if (SHOT === 'ko' && f === P2) return inp;
  const toward = foe.x > f.x ? 'right' : 'left';
  const away = foe.x > f.x ? 'left' : 'right';
  if (foe.atk && d < 110 && Math.random() < 0.35) { inp.block = true; return inp; }
  if (d > 90) { inp[toward] = true; if (Math.random() < 0.004) inp.jump = true; }
  else if (d > 60) { if (Math.random() < 0.06) inp.kick = true; else inp[toward] = true; }
  else {
    const r = Math.random();
    if (r < 0.05) inp.punch = true;
    else if (r < 0.09) inp.kick = true;
    else if (r < 0.11 && f.meter >= 30) inp.special = true;
    else if (r < 0.14) inp[away] = true;
    else if (r < 0.16) inp.jump = true;
  }
  if (f.meter >= 30 && d > 170 && Math.random() < 0.05) inp.special = true;
  return inp;
}
function readInput(f, kmap) {
  const k = (name) => !!keys[kmap[name]];
  return { left: k('left'), right: k('right'), jump: k('jump'), block: k('block'), punch: k('punch'), kick: k('kick'), special: k('special') };
}

/* ---------------- flow ---------------- */
function onPress(key) {
  if (phase === 'title' && (key === 'Enter' || key === ' ')) { startMatch(); return; }
  if (phase === 'matchEnd' && (key === 'Enter' || key === 'r' || key === 'R' || key === ' ')) { resetMatch(); phase = 'title'; return; }
  if (phase === 'title' && SHOT === 'title') { window.__shotReady = true; }
}
function startMatch() {
  P1.wins = 0; P2.wins = 0; round = 1; startRound(); sfx.bell();
  statusEl.textContent = 'Round 1. Fight!';
}
function step(dt) {
  if (phase === 'title') {
    phaseT++;
    if (DEMO && phaseT > 30 && !startMatch.done) { startMatch.done = true; startMatch(); }
    if (SHOT === 'title' && phaseT > 20 && !shotDone) { shotDone = true; window.__shotReady = true; }
    updateBackground(dt);
    return;
  }
  if (hitStop > 0) { hitStop--; return; }
  phaseT++;
  if (bannerT > 0) bannerT--;

  if (phase === 'intro') {
    if (phaseT === 50) { banner = 'FIGHT!'; bannerT = 45; sfx.bell(); }
    if (phaseT > 95) { phase = 'fight'; phaseT = 0; }
  } else if (phase === 'fight') {
    timer -= dt / 60;
    if (timer <= 0) {
      timer = 0;
      const w = P1.hp === P2.hp ? (Math.random() < 0.5 ? P1 : P2) : (P1.hp > P2.hp ? P1 : P2);
      banner = 'TIME UP!'; bannerT = 110; endRound(w);
    }
    const in1 = DEMO ? aiInput(P1, P2, phaseT) : readInput(P1, P1_KEYS);
    const in2 = DEMO ? aiInput(P2, P1, phaseT) : readInput(P2, P2_KEYS);
    updateFighter(P1, P2, in1, dt);
    updateFighter(P2, P1, in2, dt);
    // physics
    for (const f of [P1, P2]) {
      f.vy += 0.7; f.x += f.vx; f.y += f.vy;
      if (f.y > GROUND) { f.y = GROUND; f.vy = 0; }
      f.x = Math.max(40, Math.min(W - 40, f.x));
      if (Math.abs(P1.x - P2.x) < 44 && P1.y >= GROUND - 1 && P2.y >= GROUND - 1) {
        const mid = (P1.x + P2.x) / 2;
        P1.x = mid - 22; P2.x = mid + 22;
      }
    }
    // projectiles
    for (const p of projectiles) {
      p.x += p.vx; p.life--;
      const foe = p.owner === P1 ? P2 : P1;
      if (Math.abs(p.x - foe.x) < 34 && Math.abs(p.y - (GROUND - 78)) < 60 && !foe.ko) {
        applyHit(p.owner, foe, 12, 17, Math.sign(p.vx) * 5);
        p.life = 0;
      }
    }
    projectiles = projectiles.filter((p) => p.life > 0 && p.x > -30 && p.x < W + 30);
    // shot staging
    if (SHOT === 'fight' && phaseT === 5 && !shotDone) { P1.x = P2.x - 55; P1.facing = 1; }
    if (SHOT === 'special' && phaseT === 8 && !shotDone) { P1.meter = 100; startAttack(P1, 'special'); }
    if (SHOT === 'special' && projectiles.length > 0 && !shotDone) { shotDone = true; window.__shotReady = true; }
    if (SHOT === 'ko' && phaseT === 5 && !shotDone) { P2.hp = 8; P1.x = P2.x - 50; P1.facing = 1; }
  } else if (phase === 'roundEnd') {
    if (SHOT === 'ko' && phaseT > 25 && !shotDone) { shotDone = true; window.__shotReady = true; }
    if (phaseT > 150) {
      if (winner.wins >= 2) { phase = 'matchEnd'; phaseT = 0; banner = winner.name + ' WINS!'; bannerT = 9999; sfx.bell(); statusEl.textContent = winner.name + ' wins the match!'; }
      else { round++; startRound(); }
    }
  } else if (phase === 'matchEnd') {
    phaseT++;
  }
  updateBackground(dt);
  // particles
  for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.life--; }
  particles = particles.filter((p) => p.life > 0);
  for (const f of floats) { f.y -= 1; f.life--; }
  floats = floats.filter((f) => f.life > 0);
  if (shake > 0) shake *= 0.85;
}

/* ---------------- background ---------------- */
let clouds = [];
for (let i = 0; i < 5; i++) clouds.push({ x: Math.random() * W, y: 30 + Math.random() * 90, s: 0.4 + Math.random() * 0.7, v: 0.12 + Math.random() * 0.2 });
let windowsLit = [];
for (let i = 0; i < 90; i++) windowsLit.push(Math.random() < 0.55);
function updateBackground(dt) {
  for (const c of clouds) { c.x += c.v * dt; if (c.x > W + 120) c.x = -120; }
}
function drawBackground(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1b1440'); g.addColorStop(0.45, '#4a2358'); g.addColorStop(0.72, '#b34a3a'); g.addColorStop(1, '#e08a4c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun
  ctx.fillStyle = '#ffb347';
  ctx.beginPath(); ctx.arc(740, 150, 46, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,179,71,0.25)';
  ctx.beginPath(); ctx.arc(740, 150, 66, 0, 7); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,190,170,0.35)';
  for (const c of clouds) {
    ctx.beginPath(); ctx.ellipse(c.x, c.y, 52 * c.s, 13 * c.s, 0, 0, 7); ctx.fill();
  }
  // skyline
  const buildings = [[0, 300, 90, 170], [80, 260, 70, 210], [150, 320, 110, 150], [255, 280, 80, 190], [330, 330, 90, 140], [620, 300, 100, 170], [710, 260, 80, 210], [790, 320, 90, 150], [870, 290, 90, 180]];
  ctx.fillStyle = '#241a33';
  for (const [x, y, w, h] of buildings) ctx.fillRect(x, y, w, H - y);
  // lit windows
  let wi = 0;
  ctx.fillStyle = '#ffd76a';
  for (const [x, y, w, h] of buildings) {
    for (let wy = y + 14; wy < H - 30; wy += 26) {
      for (let wx = x + 10; wx < x + w - 12; wx += 22) {
        if (windowsLit[wi++ % windowsLit.length] && ((wx + wy + Math.floor(t / 90)) % 5 !== 0)) ctx.fillRect(wx, wy, 9, 12);
      }
    }
  }
  // rooftop floor
  ctx.fillStyle = '#2c2338'; ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = '#3a2f4d'; ctx.fillRect(0, GROUND, W, 6);
  ctx.fillStyle = '#241a33';
  ctx.fillRect(0, GROUND + 26, W, 4);
  // antenna + AC units
  ctx.fillStyle = '#1c1428';
  ctx.fillRect(60, GROUND - 64, 8, 64); ctx.fillRect(52, GROUND - 70, 24, 6);
  ctx.fillStyle = '#ff5a4e'; ctx.beginPath(); ctx.arc(64, GROUND - 74, 4, 0, 7); ctx.fill();
  ctx.fillStyle = '#1c1428'; ctx.fillRect(850, GROUND - 34, 60, 34); ctx.fillRect(862, GROUND - 42, 36, 8);
}

/* ---------------- fighters drawing ---------------- */
function drawFighter(f, t) {
  const c = f.color, d = f.dark, glow = f.glow;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(f.facing, 1);
  const bob = f.state === 'idle' ? Math.sin(t * 0.09 + (f === P1 ? 0 : 2)) * 2 : 0;
  const flash = f.flash > 0;
  ctx.fillStyle = flash ? '#ffffff' : d;
  ctx.strokeStyle = flash ? '#ffffff' : d;
  ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (f.state === 'ko') {
    // lying flat (flash ignored: the body keeps its colours)
    ctx.rotate(0.06);
    ctx.fillStyle = c;
    roundRect(-52, -14, 104, 22, 10); ctx.fill();
    ctx.fillStyle = d;
    ctx.beginPath(); ctx.arc(56, -8, 13, 0, 7); ctx.fill();
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(60, -12, 3, 0, 7); ctx.fill();
    ctx.restore(); return;
  }
  const crouch = f.state === 'block' ? 6 : 0;
  const legSwing = f.state === 'walk' ? Math.sin(f.walkPhase) * 10 : 0;
  // legs
  ctx.beginPath(); ctx.moveTo(0, -52 + crouch); ctx.lineTo(-8 + legSwing, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -52 + crouch); ctx.lineTo(10 - legSwing, 0); ctx.stroke();
  // kick leg
  if (f.state === 'attack' && f.atk === 'kick') {
    const ext = Math.min(1, f.t / 8) * 62;
    ctx.strokeStyle = flash ? '#fff' : c; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(4, -46 + crouch); ctx.lineTo(10 + ext, -58 + crouch); ctx.stroke();
    ctx.strokeStyle = flash ? '#fff' : d; ctx.lineWidth = 7;
  }
  // torso
  ctx.fillStyle = flash ? '#ffffff' : c;
  roundRect(-15, -104 + bob + crouch, 30, 56, 9); ctx.fill();
  ctx.fillStyle = flash ? '#ffffff' : d;
  ctx.fillRect(-15, -62 + bob + crouch, 30, 7);
  // belt glow
  ctx.fillStyle = glow; ctx.fillRect(-15, -64 + bob + crouch, 30, 3);
  // head + hood
  ctx.fillStyle = flash ? '#ffffff' : d;
  ctx.beginPath(); ctx.arc(2, -118 + bob + crouch, 15, 0, 7); ctx.fill();
  ctx.fillStyle = flash ? '#ffffff' : c;
  ctx.beginPath(); ctx.arc(2, -120 + bob + crouch, 15, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  // eyes
  ctx.fillStyle = glow;
  ctx.fillRect(8, -121 + bob + crouch, 5, 3); ctx.fillRect(14, -121 + bob + crouch, 2, 3);
  // back arm
  ctx.beginPath(); ctx.moveTo(-6, -92 + bob + crouch); ctx.lineTo(-20, -70 + bob + crouch); ctx.stroke();
  // front arm
  if (f.state === 'attack' && f.atk === 'punch') {
    const ext = Math.min(1, f.t / 4) * 42;
    ctx.strokeStyle = flash ? '#fff' : c; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(6, -92 + bob + crouch); ctx.lineTo(14 + ext, -92 + bob + crouch); ctx.stroke();
    ctx.fillStyle = flash ? '#fff' : glow;
    ctx.beginPath(); ctx.arc(16 + ext, -92 + bob + crouch, 6, 0, 7); ctx.fill();
    ctx.strokeStyle = flash ? '#fff' : d; ctx.lineWidth = 7;
  } else if (f.state === 'block') {
    ctx.strokeStyle = flash ? '#fff' : c; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(6, -92 + bob + crouch); ctx.lineTo(26, -84 + crouch); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -80 + bob + crouch); ctx.lineTo(26, -72 + crouch); ctx.stroke();
    ctx.strokeStyle = flash ? '#fff' : d; ctx.lineWidth = 7;
  } else if (f.state === 'attack' && f.atk === 'special') {
    ctx.strokeStyle = flash ? '#fff' : c; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(6, -92 + bob + crouch); ctx.lineTo(30, -96 + bob + crouch); ctx.stroke();
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(32, -96 + bob + crouch, 7 + Math.sin(t * 0.4) * 2, 0, 7); ctx.fill();
    ctx.strokeStyle = flash ? '#fff' : d; ctx.lineWidth = 7;
  } else {
    const sw = f.state === 'walk' ? Math.sin(f.walkPhase) * 6 : Math.sin(t * 0.09) * 3;
    ctx.beginPath(); ctx.moveTo(6, -92 + bob + crouch); ctx.lineTo(20, -72 + bob + crouch + sw); ctx.stroke();
  }
  ctx.restore();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/* ---------------- HUD ---------------- */
function bar(x, y, w, h, frac, color, bg) {
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * Math.max(0, frac), h);
  ctx.strokeStyle = '#0d1020'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
}
function drawHUD(t) {
  ctx.textBaseline = 'alphabetic';
  // health bars (P2 drains right-to-left)
  bar(28, 22, 380, 22, P1.hp / 100, '#28d8ff', '#12202e');
  ctx.save(); ctx.translate(932, 22); ctx.scale(-1, 1); bar(0, 0, 380, 22, P2.hp / 100, '#ff7a2f', '#2e1a12'); ctx.restore();
  // meter bars
  bar(28, 48, 380, 8, P1.meter / 100, '#aef3ff', '#12202e');
  ctx.save(); ctx.translate(932, 48); ctx.scale(-1, 1); bar(0, 0, 380, 8, P2.meter / 100, '#ffd2a8', '#2e1a12'); ctx.restore();
  // names + pips
  ctx.font = 'bold 20px system-ui, sans-serif'; ctx.fillStyle = '#fff';
  ctx.textAlign = 'left'; ctx.fillText('VOLT', 28, 76);
  ctx.textAlign = 'right'; ctx.fillText('EMBER', 932, 76);
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = i < P1.wins ? '#ffd21f' : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(96 + i * 20, 70, 6, 0, 7); ctx.fill();
    ctx.fillStyle = i < P2.wins ? '#ffd21f' : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(864 - i * 20, 70, 6, 0, 7); ctx.fill();
  }
  // timer
  ctx.fillStyle = '#0d1020'; ctx.fillRect(438, 14, 84, 52);
  ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 2; ctx.strokeRect(438, 14, 84, 52);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(String(Math.ceil(timer)), 480, 52);
  ctx.font = 'bold 11px system-ui, sans-serif'; ctx.fillStyle = '#ffd21f';
  ctx.fillText('ROUND ' + round, 480, 80);
  ctx.textAlign = 'left';
  // controls hint
  ctx.font = '12px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText('P1  A/D move · W jump · S block · F punch · G kick · H special', 28, H - 14);
  ctx.textAlign = 'right';
  ctx.fillText('P2  Arrows move · , punch · . kick · / special', 932, H - 14);
  ctx.textAlign = 'left';
  // banner
  if (bannerT > 0 && banner) {
    const a = bannerT > 80 ? (110 - bannerT) / 30 : bannerT < 20 ? bannerT / 20 : 1;
    ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, a));
    ctx.font = 'bold 64px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 10; ctx.strokeStyle = '#0d1020';
    ctx.strokeText(banner, 480, 240);
    ctx.fillStyle = banner === 'K.O.!' ? '#ff3b30' : '#ffd21f';
    ctx.fillText(banner, 480, 240);
    ctx.restore(); ctx.textAlign = 'left';
  }
  if (phase === 'matchEnd') {
    ctx.fillStyle = 'rgba(13,16,32,0.55)'; ctx.fillRect(0, 0, W, H);
    ctx.font = 'bold 54px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 8; ctx.strokeStyle = '#0d1020';
    ctx.strokeText(winner.name + ' WINS!', 480, 230);
    ctx.fillStyle = '#ffd21f'; ctx.fillText(winner.name + ' WINS!', 480, 230);
    ctx.font = '20px system-ui, sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText('Press R or Enter for a rematch', 480, 280);
    ctx.textAlign = 'left';
  }
}
function drawTitle(t) {
  drawBackground(t);
  // idle fighters as silhouettes
  ctx.save(); ctx.globalAlpha = 0.9;
  const save1 = P1, save2 = P2;
  P1 = makeFighter(VOLT, 300, 1); P2 = makeFighter(EMBER, 660, -1);
  drawFighter(P1, t); drawFighter(P2, t);
  P1 = save1; P2 = save2; ctx.restore();
  ctx.fillStyle = 'rgba(13,16,32,0.45)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = 'bold 74px system-ui, sans-serif';
  ctx.lineWidth = 12; ctx.strokeStyle = '#0d1020';
  ctx.strokeText('ROOFTOP RUMBLE', 480, 150);
  const grad = ctx.createLinearGradient(0, 90, 0, 160);
  grad.addColorStop(0, '#aef3ff'); grad.addColorStop(0.5, '#ffd21f'); grad.addColorStop(1, '#ff7a2f');
  ctx.fillStyle = grad; ctx.fillText('ROOFTOP RUMBLE', 480, 150);
  ctx.font = 'bold 22px system-ui, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText('VOLT  vs  EMBER  —  best of 3 rounds, 60 seconds each', 480, 196);
  ctx.font = '17px system-ui, sans-serif'; ctx.fillStyle = '#e8e8f0';
  ctx.fillText('P1:  A / D move   ·   W jump   ·   S block   ·   F punch   ·   G kick   ·   H special', 480, 250);
  ctx.fillText('P2:  Arrow keys move   ·   , punch   ·   . kick   ·   / special', 480, 280);
  ctx.fillText('Fill your meter to fire a long-range energy blast. Block to take almost no damage.', 480, 310);
  if (Math.floor(t / 30) % 2 === 0) {
    ctx.font = 'bold 24px system-ui, sans-serif'; ctx.fillStyle = '#ffd21f';
    ctx.fillText('PRESS ENTER OR CLICK TO START', 480, 380);
  }
  ctx.font = '14px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('An original game — no licensed characters, art or music', 480, 430);
  ctx.textAlign = 'left';
}

/* ---------------- main loop ---------------- */
let last = performance.now(), acc = 0, frame = 0;
function loop(now) {
  const dt = Math.min(3, (now - last) / 16.667); last = now; frame++;
  ctx.save();
  if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  step(dt);
  if (phase === 'title') drawTitle(frame);
  else {
    drawBackground(frame);
    for (const p of projectiles) {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(p.x - p.vx, p.y, p.r * 0.55, 0, 7); ctx.fill();
    }
    drawFighter(P1, frame); drawFighter(P2, frame);
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / 30); ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 18px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (const f of floats) {
      ctx.globalAlpha = Math.max(0, f.life / 34); ctx.fillStyle = f.color;
      ctx.fillText(f.txt, f.x, f.y);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
    drawHUD(frame);
  }
  ctx.restore();
  requestAnimationFrame(loop);
}
window.__dbg = () => ({ phase, phaseT, shot: SHOT, demo: DEMO, p1: { x: Math.round(P1.x), y: Math.round(P1.y), state: P1.state, atk: P1.atk, t: P1.t, hp: P1.hp, hitstun: P1.hitstun }, p2: { x: Math.round(P2.x), state: P2.state, hp: P2.hp }, proj: projectiles.length, hitStop });

// stage deterministic screenshots
if (SHOT === 'fight') { phase = 'title'; phaseT = 0; }
if (SHOT === 'special') { phase = 'title'; phaseT = 0; }
if (SHOT === 'ko') { phase = 'title'; phaseT = 0; }
requestAnimationFrame(loop);
