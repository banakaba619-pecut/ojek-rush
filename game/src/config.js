// OJEK RUSH — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Three traffic lanes across the road. */
export const ROAD = { left: 340, right: 940, lanes: [440, 640, 840] };
export const LANE_WIDTH = 200;

export const PLAYER = {
  width: 56,
  height: 92,
  speed: 620,
  verticalSpeed: 300,
  minY: 480,
  maxY: 640,
  startY: 600,
  invulnerable: 1.6,
};

export const LIVES = 3;

/** Fuel: drains over time, refilled by jerry cans (and a little by coins). Empty tank ends the run. */
export const FUEL = { max: 100, drain: 1.15, drainPerSpeed: 0.9, can: 35, coin: 1 };

/** Traffic kinds. screenSpeed = roadSpeed - ownSpeed, so a bajaj (fast) drifts down slowly. */
export const TRAFFIC = {
  car: { width: 84, height: 148, ownSpeed: 200, score: 0 },
  bajaj: { width: 62, height: 88, ownSpeed: 285, score: 0 },
  bus: { width: 96, height: 224, ownSpeed: 140, score: 0 },
  truck: { width: 96, height: 196, ownSpeed: 155, score: 0 },
  angkot: { width: 76, height: 132, ownSpeed: 230, score: 0 },
  kopaja: { width: 92, height: 180, ownSpeed: 165, score: 0 },
};

export const COIN = { size: 26, points: 10 };

export const POWERUP = {
  helm: { seconds: 0, label: 'HELM!' },
  nitro: { seconds: 4, label: 'NITRO!' },
  magnet: { seconds: 6, label: 'MAGNET!' },
  ganda: { seconds: 6, label: 'KOIN GANDA!' },
};

/** Seconds of play per wave ("Jam Sibuk"), and the last wave: growth stops there. */
export const WAVE = { seconds: 25, max: 12 };

/** A named rush-hour convoy (the game's "boss" moment): every 4th wave, 10 seconds of double-lane traffic. */
export const CONVOY = { every: 4, seconds: 10, bannerSeconds: 3 };

/** How many falling things can exist at once; pools are allocated once, at boot. */
export const POOL = { traffic: 24, coins: 40, powerups: 8, particles: 220, popups: 16, scenery: 36, skidmarks: 24 };

export const COMBO = { window: 4, step: 0.2, max: 8 };
export const NEAR_MISS = { points: 25, gap: 46 };

/** Day (waves 1-2), dusk (3-4), night (5+). The renderer lerps between them. */
export const PHASES = [
  {
    name: 'SIANG',
    sky: '#7ec8f2', skyTop: '#4aa8e0', road: '#3a3f4a', roadEdge: '#f2f2f2',
    dash: '#ffd94d', shoulder: '#8a9a6b', sidewalk: '#b8b0a4', buildingA: '#e07856',
    buildingB: '#5b8dd9', buildingC: '#e8b64c', buildingD: '#7a5fd0', windowLit: '#fff3c4', lampGlow: 0,
    panel: 'rgba(16, 20, 30, 0.92)', text: '#f4f7fa', muted: '#aab4c2', accent: '#ffb020',
  },
  {
    name: 'SENJA',
    sky: '#f2a35e', skyTop: '#c65f7e', road: '#35343f', roadEdge: '#f2e6d0',
    dash: '#ffd94d', shoulder: '#7d6b52', sidewalk: '#a89a88', buildingA: '#c96a4e',
    buildingB: '#4e6fa8', buildingC: '#c99a3f', buildingD: '#6a4a9e', windowLit: '#ffd76a', lampGlow: 0.35,
    panel: 'rgba(20, 14, 26, 0.92)', text: '#fdf3e3', muted: '#c9b3a6', accent: '#ff7a3c',
  },
  {
    name: 'MALAM',
    sky: '#141c33', skyTop: '#0a0f22', road: '#262a35', roadEdge: '#cfd6e4',
    dash: '#e8c33c', shoulder: '#3d4a35', sidewalk: '#6f6a72', buildingA: '#3a3f5e',
    buildingB: '#2c3a5e', buildingC: '#4a4030', buildingD: '#4a3a6e', windowLit: '#ffe27a', lampGlow: 1,
    panel: 'rgba(8, 12, 24, 0.94)', text: '#eef2ff', muted: '#93a0bd', accent: '#38d6ff',
  },
];

export const PALETTE = {
  backdrop: '#0b0e16',
  playerBike: '#ff5a1f',
  playerJacket: '#ffb020',
  playerHelmet: '#ff7a1f',
  coin: '#ffd94d',
  coinEdge: '#c98f1b',
  helm: '#ffd94d',
  nitro: '#38d6ff',
  magnet: '#ff5fa2',
  ganda: '#7ee081',
  fuelCan: '#e5484d',
  smoke: 'rgba(180, 180, 190, 0.5)',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'ojek-rush.best';
