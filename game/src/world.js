// The game's rules and state, with no drawing and no browser in it: the player's
// ojek bike, Jakarta traffic (cars, bajaj, buses, trucks, angkot, kopaja), coins,
// power-ups, fuel, waves, near-misses, combos and scoring. step() advances one fixed
// step and returns what happened as bit flags, so the caller can react (sound, shake)
// without the world knowing about screens or sound. Pools are allocated once.

import {
  COIN, COMBO, CONVOY, FIELD, FUEL, LIVES, NEAR_MISS, PLAYER, POOL, POWERUP, ROAD,
  TRAFFIC, WAVE,
} from './config.js';
import { chance, pick, range } from './random.js';

export const KIND_CAR = 'car';
export const KIND_BAJAJ = 'bajaj';
export const KIND_BUS = 'bus';
export const KIND_TRUCK = 'truck';
export const KIND_ANGKOT = 'angkot';
export const KIND_KOPAJA = 'kopaja';

export const EVENT_HIT = 1;
export const EVENT_COIN = 2;
export const EVENT_OVER = 4;
export const EVENT_NEAR = 8;
export const EVENT_POWER = 16;
export const EVENT_FUEL = 32;
export const EVENT_WAVE = 64;
export const EVENT_SHIELD = 128;

const CAR_COLORS = ['#e5484d', '#4a90d9', '#f2f2f2', '#ffd94d', '#7ec850', '#9b59b6', '#ff8c42'];
const BUS_COLORS = ['#2e9e6b', '#e8e8e8', '#f2b705'];
const TRUCK_COLORS = ['#8a6d3b', '#5b7fa6', '#b0483e'];
const BAJAJ_COLORS = ['#ff9f1c', '#ffd23f', '#ff6b35'];
const ANGKOT_COLORS = ['#2e9e6b', '#3a7bd5', '#e8b64c'];
const KOPAJA_COLORS = ['#ff7a1f', '#ff8c42', '#e86a10'];
const BILLBOARDS = ['NASI GORENG', 'WARUNG KOPI', 'OJEK RUSH', 'SATE AYAM', 'ES TEH MANIS', 'BAKSO 88', 'MONAS', 'KOPI TUBRUK', 'MIE AYAM', 'PARKIR 24 JAM', 'JAKARTA'];
const WARUNG_TEXTS = ['SATE', 'BAKSO', 'KOPI', 'GORENGAN', 'ES TEH'];

function overlaps(a, b, shrink) {
  return (
    a.x + shrink < b.x + b.width - shrink &&
    a.x + a.width - shrink > b.x + shrink &&
    a.y + shrink < b.y + b.height - shrink &&
    a.y + a.height - shrink > b.y + shrink
  );
}

export function createWorld(random) {
  const player = {
    x: 0, y: PLAYER.startY, width: PLAYER.width, height: PLAYER.height,
    shield: false, nitro: 0, magnet: 0, double: 0, invulnerable: 0, tilt: 0,
  };
  const traffic = [];
  for (let i = 0; i < POOL.traffic; i += 1) {
    traffic.push({ active: false, kind: KIND_CAR, x: 0, y: 0, baseX: 0, width: 0, height: 0, speed: 0, wobble: 0, color: '#fff', counted: false });
  }
  const coins = [];
  for (let i = 0; i < POOL.coins; i += 1) {
    coins.push({ active: false, x: 0, y: 0, size: COIN.size, spin: 0 });
  }
  const powerups = [];
  for (let i = 0; i < POOL.powerups; i += 1) {
    powerups.push({ active: false, kind: 'helm', x: 0, y: 0, spin: 0 });
  }
  const particles = [];
  for (let i = 0; i < POOL.particles; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#fff', gravity: 0 });
  }
  const popups = [];
  for (let i = 0; i < POOL.popups; i += 1) {
    popups.push({ active: false, x: 0, y: 0, text: '', life: 0, color: '#fff' });
  }
  // Tyre marks left on the asphalt by hard steering and near-misses.
  const skidmarks = [];
  for (let i = 0; i < POOL.skidmarks; i += 1) {
    skidmarks.push({ active: false, x: 0, y: 0, len: 0, alpha: 0, tilt: 0 });
  }
  const scenery = [];
  for (let i = 0; i < POOL.scenery; i += 1) {
    scenery.push({ side: -1, y: 0, height: 100, kind: 'building', seed: 0, text: '', windows: [] });
  }

  const state = {
    player, traffic, coins, powerups, particles, popups, scenery, skidmarks,
    score: 0, lives: LIVES, wave: 1, elapsed: 0, distance: 0,
    coinsCollected: 0, nearMisses: 0, bestCombo: 0, combo: 0, comboTimer: 0,
    fuel: FUEL.max, roadSpeed: 300, phase: 0, phaseBlend: 0,
    trafficTimer: 0, coinTimer: 0, powerupTimer: 0, fuelTimer: 0, exhaustTimer: 0, skidTimer: 0,
    shake: 0, overReason: '', multiplier: 1,
    banner: '', bannerSub: '', bannerTimer: 0, convoyActive: false, convoyTimer: 0,
  };

  function free(pool) {
    for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
    return null;
  }

  function spawnParticle(x, y, vx, vy, life, size, color, gravity = 0, round = false) {
    const p = free(particles);
    if (!p) return;
    p.active = true;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.maxLife = life; p.size = size; p.color = color; p.gravity = gravity;
    p.round = round;
  }

  /** A tyre mark on the asphalt: a pair (one per wheel) is spawned by the caller. */
  function spawnSkid(x, y, len, tilt) {
    const s = free(skidmarks);
    if (!s) return;
    s.active = true;
    s.x = x; s.y = y; s.len = len; s.alpha = 0.5; s.tilt = tilt;
  }

  function burst(x, y, count, colors, speed, life, size) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const v = range(random, speed * 0.3, speed);
      spawnParticle(x, y, Math.cos(angle) * v, Math.sin(angle) * v - 40, range(random, life * 0.5, life), range(random, size * 0.5, size), pick(random, colors), 300);
    }
  }

  function popup(x, y, text, color) {
    const p = free(popups);
    if (!p) return;
    p.active = true;
    p.x = x; p.y = y; p.text = text; p.life = 1.1; p.color = color;
  }

  function addScore(base, x, y, label) {
    const gained = Math.round(base * state.multiplier);
    state.score += gained;
    if (label) popup(x, y, `${label} +${gained}`, '#ffd94d');
    return gained;
  }

  function bumpCombo() {
    state.combo += 1;
    state.comboTimer = COMBO.window;
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;
    // Multiplier climbs to x8 at a 35-hit streak: a good run reaches x5+,
    // but the streak still has to be earned and kept alive.
    state.multiplier = Math.min(COMBO.max, 1 + Math.min(state.combo, 35) * COMBO.step);
  }

  function roadSpeedFor(wave, nitro) {
    const base = 300 + (wave - 1) * 22;
    return nitro > 0 ? base * 1.55 : base;
  }

  function spawnSceneryItem(item, y) {
    // `y` is the BOTTOM edge the new item stacks above: the height is picked
    // inside, so the item's top is derived from it — items on one side can
    // never overlap in y, whatever kind they respawn as.
    item.side = chance(random, 0.5) ? -1 : 1;
    const roll = random();
    if (roll < 0.5) {
      item.kind = 'building';
      item.height = range(random, 120, 260);
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      const cols = 3 + Math.floor(random() * 2);
      const rows = Math.floor(item.height / 34);
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) item.windows.push(chance(random, 0.55));
      }
      item.text = '';
    } else if (roll < 0.64) {
      item.kind = 'tree';
      item.height = range(random, 60, 90);
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      item.text = '';
    } else if (roll < 0.72) {
      // Palm tree: a Jakarta sidewalk signature.
      item.kind = 'palm';
      item.height = range(random, 90, 130);
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      item.text = '';
    } else if (roll < 0.84) {
      item.kind = 'lamp';
      item.height = 110;
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      item.text = '';
    } else if (roll < 0.92) {
      item.kind = 'billboard';
      item.height = 130;
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      item.text = pick(random, BILLBOARDS);
    } else if (roll < 0.95) {
      // Street-food stall with a striped awning.
      item.kind = 'warung';
      item.height = 110;
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      item.text = pick(random, WARUNG_TEXTS);
    } else if (roll < 0.97) {
      // Bus-stop shelter: a Jakarta sidewalk fixture.
      item.kind = 'halte';
      item.height = 120;
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      item.text = '';
    } else if (roll < 0.99) {
      // Traffic sign on a pole (parking or turn arrow).
      item.kind = 'sign';
      item.height = 96;
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      item.text = '';
    } else {
      // A parked motorbike by the curb.
      item.kind = 'parked';
      item.height = 64;
      item.seed = Math.floor(random() * 1e9);
      item.windows = [];
      item.text = '';
    }
    item.y = y - item.height;
  }

  function spawnTrafficRow() {
    // Never block all three lanes in one row: the player must always have a way through.
    // During a convoy the rush hour doubles up: two lanes, heavier vehicles.
    const lanes = [0, 1, 2].sort(() => random() - 0.5);
    const blocked = state.convoyActive ? 2 : (state.wave >= 2 && chance(random, 0.4) ? 2 : 1);
    for (let i = 0; i < blocked; i += 1) {
      const item = free(traffic);
      if (!item) return;
      const lane = ROAD.lanes[lanes[i]];
      const roll = random();
      let kind = KIND_CAR;
      if (state.convoyActive) {
        if (roll < 0.1) kind = KIND_BAJAJ;
        else if (roll < 0.32) kind = KIND_BUS;
        else if (roll < 0.52) kind = KIND_TRUCK;
        else if (roll < 0.66) kind = KIND_ANGKOT;
        else if (roll < 0.76) kind = KIND_KOPAJA;
      } else if (roll < 0.12 && state.wave >= 2) kind = KIND_ANGKOT;
      else if (roll < 0.22) kind = KIND_BAJAJ;
      else if (roll < 0.32) kind = state.wave >= 3 ? KIND_KOPAJA : KIND_TRUCK;
      else if (roll < 0.4) kind = state.wave >= 3 ? KIND_BUS : KIND_TRUCK;
      else if (roll < 0.5) kind = KIND_TRUCK;
      const spec = TRAFFIC[kind];
      item.active = true;
      item.kind = kind;
      item.width = spec.width;
      item.height = spec.height;
      item.baseX = lane - spec.width / 2 + range(random, -14, 14);
      item.x = item.baseX;
      // Keep this lane's column clear: never spawn on top of a vehicle already
      // entering in this lane — wide neighbours in one lane must not merge.
      let topY = Infinity;
      for (const other of traffic) {
        if (other.active && Math.abs(other.baseX - lane) < 60 && other.y < topY) topY = other.y;
      }
      item.y = topY < 0 ? topY - spec.height - 30 : -spec.height - range(random, 0, 300);
      item.speed = spec.ownSpeed + range(random, -14, 14);
      item.wobble = kind === KIND_BAJAJ ? range(random, 10, 18) : 0;
      item.color = kind === KIND_CAR ? pick(random, CAR_COLORS)
        : kind === KIND_BUS ? pick(random, BUS_COLORS)
        : kind === KIND_TRUCK ? pick(random, TRUCK_COLORS)
        : kind === KIND_ANGKOT ? pick(random, ANGKOT_COLORS)
        : kind === KIND_KOPAJA ? pick(random, KOPAJA_COLORS)
        : pick(random, BAJAJ_COLORS);
      item.counted = false;
    }
  }

  function spawnCoinLine() {
    const lane = pick(random, ROAD.lanes);
    const count = 4 + Math.floor(random() * 5);
    const drift = chance(random, 0.4) ? pick(random, [-1, 1]) : 0;
    for (let i = 0; i < count; i += 1) {
      const coin = free(coins);
      if (!coin) return;
      coin.active = true;
      coin.x = lane - COIN.size / 2 + drift * i * 26;
      coin.y = -COIN.size - i * 46;
      coin.spin = random() * Math.PI * 2;
    }
  }

  function spawnPowerup(kind) {
    const item = free(powerups);
    if (!item) return;
    const lane = pick(random, ROAD.lanes);
    item.active = true;
    item.kind = kind;
    item.x = lane - 20;
    item.y = -60;
    item.spin = 0;
  }

  function reset() {
    player.x = (FIELD.width - player.width) / 2;
    player.y = PLAYER.startY;
    player.shield = false;
    player.nitro = 0;
    player.magnet = 0;
    player.double = 0;
    player.invulnerable = 0;
    player.tilt = 0;
    for (const item of traffic) item.active = false;
    for (const coin of coins) coin.active = false;
    for (const item of powerups) item.active = false;
    for (const p of particles) p.active = false;
    for (const p of popups) p.active = false;
    for (const s of skidmarks) s.active = false;
    let y = -40;
    for (const item of scenery) {
      spawnSceneryItem(item, y);
      y -= item.height + range(random, 8, 42);
    }
    state.score = 0;
    state.lives = LIVES;
    state.wave = 1;
    state.elapsed = 0;
    state.distance = 0;
    state.coinsCollected = 0;
    state.nearMisses = 0;
    state.bestCombo = 0;
    state.combo = 0;
    state.comboTimer = 0;
    state.multiplier = 1;
    state.fuel = FUEL.max;
    state.roadSpeed = roadSpeedFor(1, 0);
    state.phase = 0;
    state.phaseBlend = 0;
    state.trafficTimer = 0.8;
    state.coinTimer = 1.2;
    state.powerupTimer = 9;
    state.fuelTimer = 7;
    state.exhaustTimer = 0;
    state.skidTimer = 0;
    state.shake = 0;
    state.overReason = '';
    state.banner = '';
    state.bannerSub = '';
    state.bannerTimer = 0;
    state.convoyActive = false;
    state.convoyTimer = 0;
    spawnCoinLine();
  }

  /**
   * One fixed step. `steer` is { dx, dy, pointerX } — dx/dy are -1/0/1, pointerX is
   * the pointer's x in field coordinates or null. With `harmless` set (the title
   * screen's backdrop) traffic flows but nothing touches the player and nothing scores.
   */
  function step(dt, steer, harmless) {
    let events = 0;
    state.elapsed += dt;
    const wave = Math.min(WAVE.max, 1 + Math.floor(state.elapsed / WAVE.seconds));
    if (wave !== state.wave) {
      state.wave = wave;
      events |= EVENT_WAVE;
      // A named rush-hour convoy every 4th wave: the game's boss moment.
      if (wave % CONVOY.every === 0) {
        state.convoyActive = true;
        state.convoyTimer = CONVOY.seconds;
        state.banner = 'KONVOI MACET!';
        state.bannerSub = 'LALU LINTAS MEMADAT 10 DETIK';
        state.bannerTimer = CONVOY.bannerSeconds;
      } else {
        state.banner = `JAM SIBUK ${wave}`;
        state.bannerSub = '';
        state.bannerTimer = 1.8;
      }
    }
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    if (state.convoyActive) {
      state.convoyTimer -= dt;
      if (state.convoyTimer <= 0) state.convoyActive = false;
    }
    const targetPhase = state.wave <= 2 ? 0 : state.wave <= 4 ? 1 : 2;
    if (targetPhase !== state.phase) {
      state.phase = targetPhase;
      state.phaseBlend = 0;
    }
    state.phaseBlend = Math.min(1, state.phaseBlend + dt / 1.5);
    state.roadSpeed = roadSpeedFor(state.wave, player.nitro);

    if (!harmless) {
      state.fuel -= FUEL.drain * dt * (0.7 + state.roadSpeed / 700);
      if (state.fuel <= 0) {
        state.fuel = 0;
        state.overReason = 'fuel';
        return events | EVENT_OVER;
      }
      state.distance += state.roadSpeed * dt;
      state.score += state.roadSpeed * dt * 0.02;
    }

    // Player movement.
    const px = player.x + player.width / 2;
    let targetX = px + steer.dx * PLAYER.speed * dt;
    if (steer.pointerX !== null && steer.pointerX !== undefined) {
      const diff = steer.pointerX - px;
      targetX = px + Math.max(-PLAYER.speed * dt, Math.min(PLAYER.speed * dt, diff * 10 * dt));
    }
    const newX = Math.min(ROAD.right - 14 - player.width, Math.max(ROAD.left + 14, targetX - player.width / 2));
    player.tilt = Math.max(-0.22, Math.min(0.22, (newX - player.x) * 0.03));
    player.x = newX;
    player.y = Math.min(PLAYER.maxY, Math.max(PLAYER.minY, player.y + steer.dy * PLAYER.verticalSpeed * dt));
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (player.nitro > 0) player.nitro = Math.max(0, player.nitro - dt);
    if (player.magnet > 0) player.magnet = Math.max(0, player.magnet - dt);
    if (player.double > 0) player.double = Math.max(0, player.double - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        state.multiplier = 1;
      }
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.2);

    // Hard steering at speed leaves tyre marks on the asphalt.
    state.skidTimer -= dt;
    if (state.skidTimer <= 0 && Math.abs(player.tilt) > 0.16 && state.roadSpeed > 340 && !harmless) {
      state.skidTimer = 0.12;
      spawnSkid(player.x + 10, player.y + player.height - 6, 26, player.tilt);
      spawnSkid(player.x + player.width - 10, player.y + player.height - 6, 26, player.tilt);
    }
    state.exhaustTimer -= dt;
    if (state.exhaustTimer <= 0 && !harmless) {
      state.exhaustTimer = 0.09;
      spawnParticle(
        player.x + player.width / 2 + range(random, -4, 4), player.y + player.height - 4,
        range(random, -12, 12), range(random, 60, 110), range(random, 0.3, 0.55),
        range(random, 3, 6), 'rgba(170,170,180,0.45)', 0, true,
      );
    }
    // Nitro speed lines — and at high waves the road itself streaks past.
    if ((player.nitro > 0 || state.roadSpeed > 430) && chance(random, 0.5)) {
      spawnParticle(
        range(random, ROAD.left, ROAD.right), -20, 0, state.roadSpeed * 2.2,
        0.25, 2, 'rgba(255,255,255,0.7)',
      );
    }

    // Spawning.
    state.trafficTimer -= dt;
    if (state.trafficTimer <= 0) {
      spawnTrafficRow();
      const interval = Math.max(0.5, 1.05 - state.wave * 0.06) * (state.convoyActive ? 0.65 : 1);
      state.trafficTimer += interval * range(random, 0.75, 1.25);
    }
    state.coinTimer -= dt;
    if (state.coinTimer <= 0) {
      spawnCoinLine();
      state.coinTimer += range(random, 1.2, 2.0);
    }
    state.powerupTimer -= dt;
    if (state.powerupTimer <= 0) {
      spawnPowerup(pick(random, ['helm', 'nitro', 'magnet', 'ganda']));
      state.powerupTimer += range(random, 7, 10);
    }
    state.fuelTimer -= dt;
    if (state.fuelTimer <= 0) {
      spawnPowerup('fuel');
      state.fuelTimer += range(random, 7, 10);
    }

    // Scenery scrolls with the road.
    for (const item of scenery) {
      item.y += state.roadSpeed * dt;
      if (item.y > FIELD.height + 40) {
        const top = scenery.reduce((min, s) => Math.min(min, s.y), 0);
        spawnSceneryItem(item, top - range(random, 8, 42));
      }
    }

    // Traffic.
    for (const item of traffic) {
      if (!item.active) continue;
      item.y += (state.roadSpeed - item.speed) * dt;
      if (item.wobble > 0) item.x = item.baseX + Math.sin(state.elapsed * 5 + item.y * 0.01) * item.wobble;
      // Same-lane following: a faster vehicle never drives through a slower one
      // ahead of it — it tucks in behind instead (no merged silhouettes).
      let leaderY = Infinity;
      for (const other of traffic) {
        if (other === item || !other.active) continue;
        if (Math.abs(other.baseX - item.baseX) < 60 && other.y > item.y && other.y < leaderY) leaderY = other.y;
      }
      if (leaderY !== Infinity) item.y = Math.min(item.y, leaderY - item.height - 24);
      // Heavy vehicles puff exhaust from the tailpipe.
      if ((item.kind === KIND_TRUCK || item.kind === KIND_BUS) && chance(random, 0.015) && item.y > -20 && item.y < FIELD.height) {
        spawnParticle(
          item.x + item.width / 2 + range(random, -8, 8), item.y - 2,
          range(random, -6, 6), range(random, 40, 90), range(random, 0.5, 0.9),
          range(random, 4, 7), 'rgba(150,150,160,0.35)', 0, true,
        );
      }
      if (item.y > FIELD.height + 40) {
        item.active = false;
        if (!harmless && !item.counted) state.score += 2;
        continue;
      }
      // Near-miss: it just slipped past the bike, close, without touching.
      if (!harmless && !item.counted && item.y > player.y + player.height) {
        item.counted = true;
        const gap = Math.min(
          Math.abs(item.x + item.width - player.x),
          Math.abs(player.x + player.width - item.x),
        );
        if (gap < NEAR_MISS.gap && player.invulnerable === 0) {
          state.nearMisses += 1;
          bumpCombo();
          addScore(NEAR_MISS.points, player.x + player.width / 2, player.y - 14, 'NYARIS!');
          // The swerve leaves tyre marks behind the bike.
          spawnSkid(player.x + 10, player.y + player.height, 20, 0.12);
          spawnSkid(player.x + player.width - 10, player.y + player.height, 20, 0.12);
          events |= EVENT_NEAR;
        }
      }
      if (harmless || player.invulnerable > 0) continue;
      if (!overlaps(item, player, 10)) continue;
      item.active = false;
      if (player.nitro > 0) {
        burst(item.x + item.width / 2, item.y + item.height / 2, 18, [item.color, '#ffd94d', '#ffffff'], 320, 0.7, 5);
        addScore(50, item.x + item.width / 2, item.y, 'TABRAK!');
        state.shake = Math.min(1, state.shake + 0.45);
        continue;
      }
      if (player.shield) {
        player.shield = false;
        burst(item.x + item.width / 2, item.y + item.height / 2, 16, ['#ffd94d', '#ffffff', item.color], 280, 0.6, 5);
        popup(player.x + player.width / 2, player.y - 14, 'HELM PECAH!', '#ffd94d');
        player.invulnerable = PLAYER.invulnerable;
        state.shake = Math.min(1, state.shake + 0.6);
        events |= EVENT_SHIELD;
        continue;
      }
      burst(player.x + player.width / 2, player.y + player.height / 2, 34, ['#ff5a1f', '#ffb020', '#e5484d', '#888888'], 380, 0.9, 6);
      for (let i = 0; i < 6; i += 1) {
        spawnParticle(
          player.x + player.width / 2 + range(random, -20, 20), player.y + player.height / 2 + range(random, -20, 20),
          range(random, -30, 30), range(random, -60, -10), range(random, 0.6, 1.1),
          range(random, 8, 14), 'rgba(120,120,130,0.5)', -40, true,
        );
      }
      state.lives -= 1;
      player.invulnerable = PLAYER.invulnerable;
      state.combo = 0;
      state.multiplier = 1;
      state.shake = 1;
      events |= EVENT_HIT;
      if (state.lives === 0) {
        state.overReason = 'crash';
        events |= EVENT_OVER;
        break;
      }
    }

    // Coins.
    for (const coin of coins) {
      if (!coin.active) continue;
      coin.spin += dt * 7;
      if (player.magnet > 0 && !harmless) {
        const dx = player.x + player.width / 2 - (coin.x + coin.size / 2);
        const dy = player.y + player.height / 2 - (coin.y + coin.size / 2);
        const dist = Math.hypot(dx, dy);
        if (dist < 280 && dist > 1) {
          coin.x += (dx / dist) * 520 * dt;
          coin.y += (dy / dist) * 520 * dt;
        }
      }
      coin.y += state.roadSpeed * dt;
      if (coin.y > FIELD.height + 30) {
        coin.active = false;
        continue;
      }
      if (harmless) continue;
      if (!overlaps({ x: coin.x, y: coin.y, width: coin.size, height: coin.size }, player, 2)) continue;
      coin.active = false;
      state.coinsCollected += 1;
      state.fuel = Math.min(FUEL.max, state.fuel + FUEL.coin);
      bumpCombo();
      // KOIN GANDA doubles the coin's points (before the combo multiplier).
      addScore(COIN.points * (player.double > 0 ? 2 : 1), coin.x, coin.y, '');
      for (let i = 0; i < 6; i += 1) {
        spawnParticle(coin.x + coin.size / 2, coin.y + coin.size / 2, range(random, -90, 90), range(random, -140, -20), 0.4, 3, '#ffd94d');
      }
      events |= EVENT_COIN;
    }

    // Power-ups and fuel cans.
    for (const item of powerups) {
      if (!item.active) continue;
      item.spin += dt * 3;
      item.y += state.roadSpeed * dt;
      if (item.y > FIELD.height + 30) {
        item.active = false;
        continue;
      }
      if (harmless) continue;
      if (!overlaps({ x: item.x, y: item.y, width: 40, height: 40 }, player, 2)) continue;
      item.active = false;
      if (item.kind === 'fuel') {
        state.fuel = Math.min(FUEL.max, state.fuel + FUEL.can);
        popup(player.x + player.width / 2, player.y - 14, `BENSIN +${FUEL.can}`, '#7ec850');
        events |= EVENT_FUEL;
      } else {
        const spec = POWERUP[item.kind];
        if (item.kind === 'helm') player.shield = true;
        else if (item.kind === 'nitro') player.nitro = spec.seconds;
        else if (item.kind === 'magnet') player.magnet = spec.seconds;
        else if (item.kind === 'ganda') player.double = spec.seconds;
        popup(player.x + player.width / 2, player.y - 14, spec.label, '#38d6ff');
        events |= EVENT_POWER;
      }
    }

    // Skid marks scroll with the road and fade.
    for (const s of skidmarks) {
      if (!s.active) continue;
      s.y += state.roadSpeed * dt;
      s.alpha -= dt / 2.2;
      if (s.alpha <= 0 || s.y > FIELD.height + 40) s.active = false;
    }

    // Particles.
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Popups float up and fade.
    for (const p of popups) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.y -= 46 * dt;
    }

    return events;
  }

  reset();
  return { state, reset, step, burst, popup };
}
