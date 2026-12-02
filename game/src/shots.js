// The screenshot scenes behind ?shot=start|play|night|end. Each one plays the real
// rules forward from a fresh world for a fixed amount of play, steered by a simple
// autopilot (look ahead each way the bike could move, keep clear of traffic, chase
// the lowest coin — or a fuel can when the tank runs low), so the frame is what a
// short game really looks like and the same seed always gives the same frame.

import { FIELD, PLAYER, ROAD, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const NIGHT_WAVE = 5;
const END_LIMIT_SECONDS = 180;
/**
 * How far ahead, in seconds, the autopilot checks each way it could move: the play
 * scene's pilot looks well ahead and keeps all its lives; the night pilot looks even
 * further ahead so it survives to the night waves; the end scene's pilot is nearly
 * blind and never chases fuel, so it is caught out once traffic speeds up — or the
 * tank runs dry — as a hurried player is.
 */
const HORIZON_PLAY = 0.7;
const HORIZON_NIGHT = 1.0;
const HORIZON_END = 0.12;
const SAMPLE = 1 / 30;
const DIRECTIONS = [0, -1, 1];
/** Extra room, each side, it keeps between the bike and a vehicle. */
const MARGIN = 12;

/** Seconds until moving in `direction` (-1, 0, 1) runs the bike into traffic; Infinity when it never does. */
function timeToHit(state, direction, horizon) {
  const player = state.player;
  for (let t = SAMPLE; t <= horizon; t += SAMPLE) {
    const centre = player.x + player.width / 2 + direction * PLAYER.speed * t;
    const x = Math.min(ROAD.right - 14 - player.width, Math.max(ROAD.left + 14, centre - player.width / 2));
    for (let index = 0; index < state.traffic.length; index += 1) {
      const item = state.traffic[index];
      if (!item.active) continue;
      const y = item.y + (state.roadSpeed - item.speed) * t;
      if (y + item.height > player.y + 10 && y < player.y + player.height - 10 && item.x < x + player.width + MARGIN && item.x + item.width > x - MARGIN) return t;
    }
  }
  return Infinity;
}

/** The x the pilot wants to be at: a fuel can when the tank is low (only when it chases fuel), else the lowest coin, else the centre. */
function targetX(state, chaseFuel) {
  const player = state.player;
  if (chaseFuel && state.fuel < 45) {
    for (const item of state.powerups) {
      if (item.active && item.kind === 'fuel') return item.x + 20;
    }
  }
  let coin = null;
  for (let index = 0; index < state.coins.length; index += 1) {
    const item = state.coins[index];
    if (item.active && (coin === null || item.y > coin.y)) coin = item;
  }
  if (coin !== null) return coin.x + 13;
  return FIELD.width / 2;
}

/** Of the safe ways to move, the one toward the target; else the one that is hit last. */
function autopilot(state, horizon, chaseFuel = true) {
  const player = state.player;
  const centre = player.x + player.width / 2;
  const target = targetX(state, chaseFuel);
  const wanted = target > centre + 8 ? 1 : target < centre - 8 ? -1 : 0;
  let best = wanted;
  let bestTime = timeToHit(state, wanted, horizon);
  for (let index = 0; index < DIRECTIONS.length && bestTime !== Infinity; index += 1) {
    const time = timeToHit(state, DIRECTIONS[index], horizon);
    if (time > bestTime) {
      bestTime = time;
      best = DIRECTIONS[index];
    }
  }
  return best;
}

function runAutopilot(world, seconds, horizon) {
  for (let index = 0; index < seconds / STEP; index += 1) {
    if (world.step(STEP, { dx: autopilot(world.state, horizon), dy: 0, pointerX: null }, false) & EVENT_OVER) return true;
  }
  return false;
}

/**
 * Set `world` to the named scene (start, play, night or end; any other name is start)
 * and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'night' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, { dx: 0, dy: 0, pointerX: null }, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    // Reach wave 4, the first KONVOI MACET boss moment, and stop while its banner
    // and boss bar are still on screen; retry with a fresh world if the pilot dies
    // early. Falls back to the old 26-second staging when no attempt survives.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (attempt > 0) world.reset();
      let over = false;
      for (let index = 0; index < 140 / STEP; index += 1) {
        if (world.step(STEP, { dx: autopilot(world.state, HORIZON_PLAY), dy: 0, pointerX: null }, false) & EVENT_OVER) {
          over = true;
          break;
        }
        if (world.state.wave >= 4 && world.state.elapsed >= 76.5) break;
      }
      if (!over && world.state.wave >= 4) return { screen: SCREEN_PLAY, best: world.state.score };
    }
    world.reset();
    runAutopilot(world, PLAY_SECONDS, HORIZON_PLAY);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'night') {
    // Reach the night waves (5+); retry with a fresh world if the pilot dies early.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (attempt > 0) world.reset();
      let over = false;
      for (let index = 0; index < 400 / STEP; index += 1) {
        if (world.step(STEP, { dx: autopilot(world.state, HORIZON_NIGHT), dy: 0, pointerX: null }, false) & EVENT_OVER) {
          over = true;
          break;
        }
        if (world.state.wave >= NIGHT_WAVE && world.state.phaseBlend >= 1) break;
      }
      if (!over && world.state.wave >= NIGHT_WAVE) {
        // A few more seconds so the frame is dense with night traffic.
        runAutopilot(world, 3, HORIZON_NIGHT);
        return { screen: SCREEN_PLAY, best: world.state.score };
      }
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // end: a nearly blind pilot that never chases fuel, caught out as traffic speeds up (or the tank runs dry).
  for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
    if (world.step(STEP, { dx: autopilot(world.state, HORIZON_END, false), dy: 0, pointerX: null }, false) & EVENT_OVER) break;
  }
  const over = world.state.lives === 0 || world.state.fuel <= 0;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
