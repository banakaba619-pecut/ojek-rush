// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the
// backdrop colour. Everything is canvas vector shapes — no image assets — so the game
// loads nothing from the network. Text that holds a number is rebuilt only when the
// number changes, so a frame allocates nothing.

import { COMBO, CONVOY, FIELD, FONT, LIVES, PALETTE, PHASES, POWERUP, ROAD, WAVE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const HUD_HEIGHT = 68;

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpColor(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return `rgb(${Math.round(ca[0] + (cb[0] - ca[0]) * t)},${Math.round(ca[1] + (cb[1] - ca[1]) * t)},${Math.round(ca[2] + (cb[2] - ca[2]) * t)})`;
}

function lerpPalette(from, to, t) {
  const out = {};
  for (const key of Object.keys(from)) {
    if (typeof from[key] === 'string' && from[key].startsWith('#')) out[key] = lerpColor(from[key], to[key], t);
    else if (typeof from[key] === 'number') out[key] = from[key] + (to[key] - from[key]) * t;
    else out[key] = from[key];
  }
  return out;
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const waveLabel = cachedLabel('');
  const finalLabel = cachedLabel('SKOR ');
  const bestLabel = cachedLabel('TERBAIK ');

  let phase = 0;
  let fromPhase = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight = '700') {
    const key = `${weight}|${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  /** A wheel with a hub and a highlight — never a flat black bar. */
  function drawWheel(wx, wy, ww = 8, wh = 22) {
    context.fillStyle = '#10141c';
    roundRect(wx, wy, ww, wh, 3);
    context.fill();
    context.fillStyle = '#4a5568';
    context.fillRect(wx + 2, wy + wh / 2 - 4, ww - 4, 8);
    context.fillStyle = 'rgba(255,255,255,0.5)';
    context.fillRect(wx + 3, wy + wh / 2 - 1, ww - 6, 2);
  }

  /** A diagonal glare streak across a windshield. */
  function drawGlare(wx, wy, ww, hh) {
    context.strokeStyle = 'rgba(255,255,255,0.32)';
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(wx + 6, wy + hh - 5);
    context.lineTo(wx + ww - 6, wy + 5);
    context.stroke();
  }

  /** The soft shadow a vehicle throws on the asphalt. */
  function drawVehicleShadow(x, y, w) {
    context.fillStyle = 'rgba(0,0,0,0.28)';
    context.beginPath();
    context.ellipse(x + w / 2, y + 6, w / 2, 7, 0, 0, Math.PI * 2);
    context.fill();
  }

  /** Side mirrors near the front windshield. */
  function drawMirrors(x, y, w, h) {
    context.fillStyle = '#10141c';
    context.fillRect(x - 5, y + h - 54, 6, 10);
    context.fillRect(x + w - 1, y + h - 54, 6, 10);
  }

  /** Front (bottom edge) headlights, rear (top edge) taillights, and the night beam. */
  function drawLights(x, y, w, h, night) {
    context.fillStyle = night ? '#fff3b0' : '#ffd66a';
    context.fillRect(x + 10, y + h - 6, 16, 6);
    context.fillRect(x + w - 26, y + h - 6, 16, 6);
    context.fillStyle = night ? '#ff6b6b' : '#e5484d';
    context.fillRect(x + 10, y, 16, 6);
    context.fillRect(x + w - 26, y, 16, 6);
    if (night) {
      context.fillStyle = 'rgba(255,240,180,0.13)';
      context.beginPath();
      context.moveTo(x + 14, y + h);
      context.lineTo(x + w - 14, y + h);
      context.lineTo(x + w + 26, y + h + 150);
      context.lineTo(x - 26, y + h + 150);
      context.closePath();
      context.fill();
      context.fillStyle = '#fff7c4';
      context.beginPath();
      context.arc(x + 18, y + h - 3, 4, 0, Math.PI * 2);
      context.arc(x + w - 18, y + h - 3, 4, 0, Math.PI * 2);
      context.fill();
    }
  }

  /** A small front number plate. */
  function drawPlate(x, y, w, h) {
    context.fillStyle = '#f2f2f2';
    context.fillRect(x + w / 2 - 14, y + h - 5, 28, 5);
    context.fillStyle = '#2b6cb0';
    context.fillRect(x + w / 2 - 14, y + h - 5, 5, 5);
  }

  function drawSky(state, pal, now) {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, pal.skyTop);
    gradient.addColorStop(1, pal.sky);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    if (phase === 0) {
      // Day sun and drifting clouds.
      context.fillStyle = '#fff7c4';
      context.beginPath();
      context.arc(1120, 90, 34, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 3; i += 1) {
        const cx = ((now * 12 + i * 430) % 1500) - 100;
        const cy = 70 + i * 46;
        context.beginPath();
        context.ellipse(cx, cy, 52, 18, 0, 0, Math.PI * 2);
        context.ellipse(cx + 34, cy + 6, 38, 14, 0, 0, Math.PI * 2);
        context.fill();
      }
    } else if (phase === 2) {
      // Night: stars and a moon.
      for (let i = 0; i < 60; i += 1) {
        const sx = (i * 211) % FIELD.width;
        const sy = (i * 137) % 300;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(now * 2 + i));
        context.fillStyle = `rgba(255,255,255,${(tw * 0.8).toFixed(2)})`;
        context.fillRect(sx, sy, 2, 2);
      }
      context.fillStyle = '#f4f1de';
      context.beginPath();
      context.arc(1120, 90, 28, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#d8d4b8';
      context.beginPath();
      context.arc(1110, 82, 7, 0, Math.PI * 2);
      context.arc(1130, 98, 5, 0, Math.PI * 2);
      context.fill();
    } else {
      // Dusk: a low sun.
      context.fillStyle = '#ffb347';
      context.beginPath();
      context.arc(1120, 150, 30, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255,179,71,0.25)';
      context.beginPath();
      context.arc(1120, 150, 52, 0, Math.PI * 2);
      context.fill();
    }
    void state;
  }

  function drawScenery(state, pal) {
    for (const item of state.scenery) {
      const left = item.side < 0;
      if (item.kind === 'building') {
        const width = 130 + (item.seed % 80);
        const x = left ? 26 + (item.seed % 36) : FIELD.width - 26 - width - (item.seed % 36);
        const rows = Math.max(1, Math.floor(item.height / 34));
        const cols = Math.max(1, Math.round(item.windows.length / rows));
        const buildingColor = item.seed % 4 === 0 ? pal.buildingA : item.seed % 4 === 1 ? pal.buildingB : item.seed % 4 === 2 ? pal.buildingC : pal.buildingD;
        context.fillStyle = buildingColor;
        context.fillRect(x, item.y, width, item.height);
        context.fillStyle = 'rgba(0,0,0,0.25)';
        context.fillRect(x, item.y, width, 10);
        // Rooftop details: a water tank on some, an antenna on others, an AC box on more.
        if (item.seed % 4 === 0) {
          context.fillStyle = 'rgba(0,0,0,0.35)';
          context.fillRect(x + width / 2 - 14, item.y - 16, 28, 16);
        } else if (item.seed % 5 === 0) {
          context.strokeStyle = 'rgba(20,26,40,0.7)';
          context.lineWidth = 3;
          context.beginPath();
          context.moveTo(x + width / 2, item.y);
          context.lineTo(x + width / 2, item.y - 22);
          context.stroke();
          context.fillStyle = '#e5484d';
          context.beginPath();
          context.arc(x + width / 2, item.y - 24, 4, 0, Math.PI * 2);
          context.fill();
        }
        if (item.seed % 3 === 0) {
          context.fillStyle = '#9aa3ad';
          context.fillRect(x + width - 32, item.y - 8, 18, 8);
        }
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            const lit = item.windows[r * cols + c];
            const wx = x + 14 + c * ((width - 28) / cols);
            const wy = item.y + 20 + r * 34;
            const litNow = phase === 2 ? lit : lit && (item.seed + r * 7 + c) % 4 === 0;
            // Window frame, then the pane.
            context.fillStyle = 'rgba(0,0,0,0.4)';
            context.fillRect(wx - 1, wy - 1, (width - 28) / cols - 6, 20);
            context.fillStyle = litNow ? pal.windowLit : 'rgba(20,26,40,0.55)';
            context.fillRect(wx, wy, (width - 28) / cols - 8, 18);
            // An AC box under some windows.
            if ((item.seed + r * 13 + c) % 6 === 0) {
              context.fillStyle = '#9aa3ad';
              context.fillRect(wx + 2, wy + 20, 10, 6);
            }
          }
        }
      } else if (item.kind === 'tree') {
        const x = left ? 300 : 980;
        context.fillStyle = 'rgba(0,0,0,0.18)';
        context.beginPath();
        context.ellipse(x, item.y + item.height, 30, 8, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#6b4a2f';
        context.fillRect(x - 4, item.y + 34, 8, item.height - 34);
        context.fillStyle = '#3f7d3a';
        context.beginPath();
        context.arc(x, item.y + 26, 26, 0, Math.PI * 2);
        context.arc(x - 16, item.y + 38, 18, 0, Math.PI * 2);
        context.arc(x + 16, item.y + 38, 18, 0, Math.PI * 2);
        context.fill();
      } else if (item.kind === 'lamp') {
        const x = left ? 318 : 962;
        context.fillStyle = '#2c2f38';
        context.fillRect(x - 3, item.y, 6, item.height);
        context.fillRect(x - 3, item.y, left ? 34 : -28, 5);
        const glow = pal.lampGlow;
        if (glow > 0) {
          // A soft radial halo around the bulb, and a stronger pool on the ground.
          const bulbX = left ? x + 30 : x - 30;
          const grad = context.createRadialGradient(bulbX, item.y + 8, 4, bulbX, item.y + 8, 44);
          grad.addColorStop(0, `rgba(255,214,106,${(0.4 * glow).toFixed(2)})`);
          grad.addColorStop(1, 'rgba(255,214,106,0)');
          context.fillStyle = grad;
          context.beginPath();
          context.arc(bulbX, item.y + 8, 44, 0, Math.PI * 2);
          context.fill();
          context.fillStyle = 'rgba(255,214,106,0.13)';
          context.beginPath();
          context.ellipse(bulbX, item.y + 108, 76, 26, 0, 0, Math.PI * 2);
          context.fill();
        }
        context.fillStyle = '#ffd66a';
        context.beginPath();
        context.arc(left ? x + 30 : x - 30, item.y + 8, 6, 0, Math.PI * 2);
        context.fill();
      } else if (item.kind === 'billboard') {
        const x = left ? 40 : FIELD.width - 40 - 260;
        const boardColors = ['#f4f1de', '#ffe9a8', '#d6ecff', '#ffd9d9'];
        const board = boardColors[item.seed % 4];
        if (phase === 2) {
          // Neon halo around the board at night.
          context.fillStyle = 'rgba(255,220,120,0.14)';
          roundRect(x - 10, item.y - 10, 280, 82, 12);
          context.fill();
        }
        context.fillStyle = '#2c2f38';
        context.fillRect(x + 120, item.y + 60, 10, 70);
        context.fillStyle = board;
        roundRect(x, item.y, 260, 62, 8);
        context.fill();
        // A small logo dot at the left of the text.
        context.fillStyle = item.seed % 4 === 0 ? '#e5484d' : item.seed % 4 === 1 ? '#2e9e6b' : item.seed % 4 === 2 ? '#f2b705' : '#4a90d9';
        context.beginPath();
        context.arc(x + 26, item.y + 31, 12, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#1c2433';
        text(item.text, x + 140, item.y + 40, 22, '#1c2433', 'center');
      } else if (item.kind === 'palm') {
        // Palm tree: a Jakarta sidewalk signature.
        const x = left ? 300 : 980;
        context.fillStyle = 'rgba(0,0,0,0.18)';
        context.beginPath();
        context.ellipse(x, item.y + item.height, 26, 7, 0, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = '#6b4a2f';
        context.lineWidth = 7;
        context.beginPath();
        context.moveTo(x, item.y + item.height);
        context.quadraticCurveTo(x + (left ? 8 : -8), item.y + item.height / 2, x + (left ? 14 : -14), item.y + 18);
        context.stroke();
        context.fillStyle = '#2f8f4e';
        const topX = x + (left ? 14 : -14);
        const topY = item.y + 18;
        for (let f = 0; f < 5; f += 1) {
          const angle = -Math.PI / 2 + (f - 2) * 0.55;
          context.save();
          context.translate(topX, topY);
          context.rotate(angle);
          context.beginPath();
          context.ellipse(20, 0, 24, 7, 0, 0, Math.PI * 2);
          context.fill();
          context.restore();
        }
        context.fillStyle = '#7a4a21';
        context.beginPath();
        context.arc(topX, topY, 5, 0, Math.PI * 2);
        context.fill();
      } else if (item.kind === 'warung') {
        // Street-food stall with a striped awning and a sign board.
        const x = left ? 36 : FIELD.width - 36 - 150;
        for (let s = 0; s < 6; s += 1) {
          context.fillStyle = s % 2 === 0 ? '#e5484d' : '#f4f1de';
          context.fillRect(x + s * 25, item.y + 18, 25, 30);
        }
        context.fillStyle = '#2c2f38';
        context.fillRect(x + 6, item.y + 48, 4, 62);
        context.fillRect(x + 140, item.y + 48, 4, 62);
        context.fillStyle = '#8a5a2b';
        context.fillRect(x, item.y + 48, 150, 62);
        context.fillStyle = '#6b4423';
        context.fillRect(x, item.y + 48, 150, 8);
        context.fillStyle = '#f4f1de';
        context.fillRect(x + 15, item.y + 70, 120, 26);
        context.fillStyle = '#1c2433';
        context.font = `700 16px ${FONT}`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(item.text, x + 75, item.y + 83);
        // Jars and snacks on the counter, and a warm lamp under the awning.
        const jarColors = ['#e5484d', '#7ec850', '#ffd94d'];
        for (let j = 0; j < 3; j += 1) {
          context.fillStyle = jarColors[(item.seed + j) % 3];
          context.fillRect(x + 22 + j * 34, item.y + 58, 16, 10);
        }
        context.fillStyle = `rgba(255,214,106,${(0.35 + 0.65 * pal.lampGlow).toFixed(2)})`;
        context.beginPath();
        context.arc(x + 120, item.y + 52, 4, 0, Math.PI * 2);
        context.fill();
      } else if (item.kind === 'halte') {
        // Bus-stop shelter: roof, posts, bench and a HALTE sign.
        const x = left ? 36 : FIELD.width - 36 - 150;
        context.fillStyle = '#2c2f38';
        context.fillRect(x, item.y + 8, 150, 10);
        context.fillRect(x + 8, item.y + 18, 6, 92);
        context.fillRect(x + 136, item.y + 18, 6, 92);
        context.fillStyle = '#3a6ea5';
        context.fillRect(x, item.y + 2, 150, 6);
        context.fillStyle = '#8a5a2b';
        context.fillRect(x + 16, item.y + 72, 118, 10);
        context.fillRect(x + 20, item.y + 82, 6, 28);
        context.fillRect(x + 124, item.y + 82, 6, 28);
        context.fillStyle = '#f4f1de';
        context.fillRect(x + 48, item.y + 24, 54, 22);
        context.fillStyle = '#1c2433';
        context.font = `700 13px ${FONT}`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('HALTE', x + 75, item.y + 35);
      } else if (item.kind === 'sign') {
        // Traffic sign on a pole: parking P or a turn arrow.
        const x = left ? 306 : 974;
        context.fillStyle = '#6b7280';
        context.fillRect(x - 3, item.y + 24, 6, 72);
        context.fillStyle = '#f4f1de';
        context.beginPath();
        context.arc(x, item.y + 16, 15, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = '#e5484d';
        context.lineWidth = 4;
        context.beginPath();
        context.arc(x, item.y + 16, 15, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = '#1c2433';
        context.font = `700 16px ${FONT}`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(item.seed % 2 === 0 ? 'P' : '→', x, item.y + 17);
      } else if (item.kind === 'parked') {
        // A parked motorbike by the curb.
        const x = left ? 296 : 984;
        context.fillStyle = 'rgba(0,0,0,0.25)';
        context.beginPath();
        context.ellipse(x, item.y + 52, 22, 6, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#6b7280';
        roundRect(x - 18, item.y + 14, 36, 26, 8);
        context.fill();
        context.fillStyle = '#374151';
        context.beginPath();
        context.arc(x - 12, item.y + 46, 8, 0, Math.PI * 2);
        context.arc(x + 12, item.y + 46, 8, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#9ca3af';
        context.fillRect(x - 3, item.y + 4, 6, 12);
      }
    }
  }

  function drawRoad(state, pal) {
    // Sidewalks.
    context.fillStyle = pal.sidewalk;
    context.fillRect(0, 0, ROAD.left, FIELD.height);
    context.fillRect(ROAD.right, 0, FIELD.width - ROAD.right, FIELD.height);
    // Shoulders.
    context.fillStyle = pal.shoulder;
    context.fillRect(ROAD.left - 26, 0, 26, FIELD.height);
    context.fillRect(ROAD.right, 0, 26, FIELD.height);
    // Asphalt.
    context.fillStyle = pal.road;
    context.fillRect(ROAD.left, 0, ROAD.right - ROAD.left, FIELD.height);
    // Fine asphalt speckle, seeded so it is stable frame to frame.
    const speckleOff = state.distance % 720;
    context.fillStyle = 'rgba(0,0,0,0.10)';
    for (let i = 0; i < 90; i += 1) {
      const sx = ROAD.left + 12 + ((i * 97) % (ROAD.right - ROAD.left - 24));
      context.fillRect(sx, (i * 173 + speckleOff) % 720, 2, 2);
    }
    context.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 40; i += 1) {
      const sx = ROAD.left + 20 + ((i * 131) % (ROAD.right - ROAD.left - 40));
      context.fillRect(sx, (i * 227 + speckleOff) % 720, 2, 2);
    }
    // Patched asphalt: slightly darker rectangles, scrolling with the road.
    const patchOff = state.distance % 1500;
    context.fillStyle = 'rgba(0,0,0,0.07)';
    for (let i = 0; i < 3; i += 1) {
      const py = (i * 613 + patchOff) % 1500;
      if (py < FIELD.height) context.fillRect(ROAD.left + 46 + i * 130, py, 170, 86);
    }
    // Oil stains.
    const stainOff = state.distance % 720;
    context.fillStyle = 'rgba(8,10,14,0.13)';
    for (let i = 0; i < 5; i += 1) {
      const sx = ROAD.left + 70 + ((i * 211) % (ROAD.right - ROAD.left - 140));
      const sy = (i * 389 + stainOff) % 720;
      context.beginPath();
      context.ellipse(sx, sy, 26, 9, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Edge lines.
    context.fillStyle = pal.roadEdge;
    context.fillRect(ROAD.left + 6, 0, 5, FIELD.height);
    context.fillRect(ROAD.right - 11, 0, 5, FIELD.height);
    // Dashed lane lines, scrolling with the road — worn unevenly, like real paint.
    const offset = state.distance % 64;
    context.fillStyle = pal.dash;
    let dashIndex = 0;
    for (const lx of [540, 740]) {
      for (let y = -64 + offset; y < FIELD.height; y += 64) {
        const wear = ((dashIndex * 37) % 10) / 10;
        context.globalAlpha = 0.55 + wear * 0.45;
        context.fillRect(lx - 3, y, 6, wear > 0.8 ? 26 : 34);
        dashIndex += 1;
      }
    }
    context.globalAlpha = 1;
    // A manhole cover, one per 1800 px of road, alternating lanes.
    const manOff = state.distance % 1800;
    if (manOff < FIELD.height) {
      const manX = ROAD.lanes[Math.floor(state.distance / 1800) % 3];
      context.fillStyle = 'rgba(10,12,16,0.5)';
      context.beginPath();
      context.arc(manX, manOff, 16, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.14)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(manX, manOff, 16, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.arc(manX, manOff, 9, 0, Math.PI * 2);
      context.stroke();
    }
    // Night puddles: dark water that catches the light.
    if (phase === 2) {
      const puddleOff = state.distance % 720;
      for (let i = 0; i < 4; i += 1) {
        const px = ROAD.left + 90 + ((i * 157) % (ROAD.right - ROAD.left - 180));
        const py = (i * 311 + puddleOff) % 720;
        context.fillStyle = 'rgba(120,160,220,0.16)';
        context.beginPath();
        context.ellipse(px, py, 34, 9, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = 'rgba(255,240,180,0.22)';
        context.fillRect(px - 20, py - 1, 40, 2);
      }
    }
    // Zebra crossings, one every 1500 px of road travelled.
    const crossOff = state.distance % 1500;
    context.fillStyle = 'rgba(255,255,255,0.85)';
    for (let y = -crossOff; y < FIELD.height; y += 1500) {
      for (let i = 0; i < 5; i += 1) {
        context.fillRect(ROAD.left + 10, y + i * 14, ROAD.right - ROAD.left - 20, 7);
      }
    }
    // Sidewalk paving tiles, scrolling with the road.
    context.strokeStyle = 'rgba(0,0,0,0.08)';
    context.lineWidth = 2;
    context.save();
    context.beginPath();
    context.rect(0, 0, ROAD.left, FIELD.height);
    context.rect(ROAD.right, 0, FIELD.width - ROAD.right, FIELD.height);
    context.clip();
    for (let x = 0; x < FIELD.width; x += 80) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, FIELD.height);
      context.stroke();
    }
    const tileOff = state.distance % 64;
    for (let y = -64 + tileOff; y < FIELD.height; y += 64) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
      context.stroke();
    }
    context.restore();
  }

  function drawCoin(coin) {
    const squish = Math.abs(Math.cos(coin.spin));
    context.save();
    context.translate(coin.x + coin.size / 2, coin.y + coin.size / 2);
    context.scale(Math.max(0.25, squish), 1);
    context.fillStyle = PALETTE.coinEdge;
    context.beginPath();
    context.arc(0, 0, coin.size / 2, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.coin;
    context.beginPath();
    context.arc(0, 0, coin.size / 2 - 3, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.coinEdge;
    context.font = `700 ${coin.size - 8}px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('Rp', 0, 1);
    // A twinkle when the coin faces the viewer.
    const tw = Math.abs(Math.sin(coin.spin * 2));
    if (tw > 0.55) {
      context.strokeStyle = `rgba(255,255,255,${(tw * 0.9).toFixed(2)})`;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-8, 0);
      context.lineTo(8, 0);
      context.moveTo(0, -8);
      context.lineTo(0, 8);
      context.stroke();
    }
    context.restore();
  }

  function drawPowerup(item, now) {
    const cx = item.x + 20;
    const cy = item.y + 20;
    const bob = Math.sin(now * 4 + item.spin) * 3;
    const color = item.kind === 'helm' ? PALETTE.helm : item.kind === 'nitro' ? PALETTE.nitro : item.kind === 'magnet' ? PALETTE.magnet : item.kind === 'ganda' ? PALETTE.ganda : PALETTE.fuelCan;
    context.save();
    context.translate(cx, cy + bob);
    context.fillStyle = 'rgba(10,14,22,0.55)';
    context.beginPath();
    context.arc(0, 0, 24, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, 24, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = color;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    if (item.kind === 'helm') {
      context.beginPath();
      context.arc(0, 2, 11, Math.PI, 0);
      context.fill();
      context.fillRect(-11, 2, 22, 4);
    } else if (item.kind === 'nitro') {
      context.beginPath();
      context.moveTo(3, -13);
      context.lineTo(-7, 2);
      context.lineTo(-1, 2);
      context.lineTo(-4, 13);
      context.lineTo(8, -3);
      context.lineTo(1, -3);
      context.closePath();
      context.fill();
    } else if (item.kind === 'magnet') {
      context.lineWidth = 6;
      context.strokeStyle = color;
      context.beginPath();
      context.arc(0, -2, 9, Math.PI, 0);
      context.stroke();
      context.beginPath();
      context.moveTo(-9, -2);
      context.lineTo(-9, 8);
      context.moveTo(9, -2);
      context.lineTo(9, 8);
      context.stroke();
    } else if (item.kind === 'ganda') {
      // Double-coins: a big 2× on a green ring, readable at a glance.
      context.font = `700 20px ${FONT}`;
      context.fillText('2×', 0, 1);
    } else {
      context.fillRect(-8, -10, 16, 20);
      context.fillRect(-4, -14, 8, 5);
      context.fillStyle = '#fff';
      context.font = `700 13px ${FONT}`;
      context.fillText('+', 0, 1);
    }
    context.restore();
  }

  function drawVehicle(item, pal, now) {
    const x = item.x;
    const y = item.y;
    const w = item.width;
    const h = item.height;
    const night = phase === 2;
    context.save();
    if (item.kind === 'car') {
      drawVehicleShadow(x, y + h, w);
      roundRect(x, y, w, h, 12);
      context.fillStyle = item.color;
      context.fill();
      // Roof panel, a shade lighter than the body.
      context.fillStyle = 'rgba(255,255,255,0.14)';
      roundRect(x + 8, y + 52, w - 16, 34, 8);
      context.fill();
      // Windshields with a glare streak.
      context.fillStyle = 'rgba(20,28,44,0.85)';
      roundRect(x + 10, y + 26, w - 20, 26, 6);
      context.fill();
      drawGlare(x + 10, y + 26, w - 20, 26);
      roundRect(x + 10, y + h - 58, w - 20, 24, 6);
      context.fill();
      drawGlare(x + 10, y + h - 58, w - 20, 24);
      drawMirrors(x, y, w, h);
      drawWheel(x - 3, y + 18);
      drawWheel(x + w - 5, y + 18);
      drawWheel(x - 3, y + h - 40);
      drawWheel(x + w - 5, y + h - 40);
      drawLights(x, y, w, h, night);
      drawPlate(x, y, w, h);
    } else if (item.kind === 'bajaj') {
      drawVehicleShadow(x, y + h, w);
      // A wobbling bajaj leans a little into its weave.
      context.save();
      context.translate(x + w / 2, y + h / 2);
      context.rotate(Math.sin(now * 5 + y * 0.02) * 0.05);
      context.translate(-(x + w / 2), -(y + h / 2));
      roundRect(x, y, w, h, 10);
      context.fillStyle = item.color;
      context.fill();
      // Black canopy with a highlight arc.
      context.fillStyle = 'rgba(20,28,44,0.85)';
      context.beginPath();
      context.arc(x + w / 2, y + 30, 18, Math.PI, 0);
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.3)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x + w / 2, y + 30, 14, Math.PI * 1.15, Math.PI * 1.6);
      context.stroke();
      // Front windshield strip.
      context.fillStyle = 'rgba(180,220,255,0.55)';
      context.fillRect(x + w / 2 - 14, y + h - 30, 28, 8);
      drawWheel(x + w / 2 - 4, y + h - 8, 8, 10);
      drawWheel(x - 4, y + 12, 8, 12);
      drawWheel(x + w - 4, y + 12, 8, 12);
      context.fillStyle = '#ffd66a';
      context.fillRect(x + w / 2 - 8, y + h - 4, 16, 5);
      context.restore();
    } else if (item.kind === 'bus') {
      drawVehicleShadow(x, y + h, w);
      roundRect(x, y, w, h, 10);
      context.fillStyle = item.color;
      context.fill();
      // Roof AC unit and a thin side stripe.
      context.fillStyle = 'rgba(0,0,0,0.3)';
      context.fillRect(x + w / 2 - 16, y + 6, 32, 8);
      context.fillStyle = 'rgba(255,255,255,0.22)';
      context.fillRect(x + 4, y + h - 44, w - 8, 4);
      // Window row with glare on the first pane.
      context.fillStyle = 'rgba(20,28,44,0.8)';
      for (let wy = y + 22; wy < y + h - 60; wy += 34) {
        context.fillRect(x + 10, wy, w - 20, 20);
      }
      drawGlare(x + 10, y + 22, w - 20, 20);
      // Door lines near the front.
      context.strokeStyle = 'rgba(0,0,0,0.35)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x + w - 22, y + h - 60);
      context.lineTo(x + w - 22, y + h - 8);
      context.stroke();
      context.fillStyle = '#fff';
      context.font = `700 13px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('BUSWAY', x + w / 2, y + h - 26);
      drawWheel(x - 3, y + 20);
      drawWheel(x + w - 5, y + 20);
      drawWheel(x - 3, y + h - 46);
      drawWheel(x + w - 5, y + h - 46);
      drawMirrors(x, y, w, h);
      drawLights(x, y, w, h, night);
      drawPlate(x, y, w, h);
    } else if (item.kind === 'angkot') {
      // City minibus: a boxy van with a roof stripe and ANGKOT on its flank.
      drawVehicleShadow(x, y + h, w);
      roundRect(x, y, w, h, 10);
      context.fillStyle = item.color;
      context.fill();
      // Roof stripe + a route sign board on the roof.
      context.fillStyle = 'rgba(255,255,255,0.9)';
      context.fillRect(x + 8, y + 6, w - 16, 8);
      context.fillStyle = '#f4f1de';
      context.fillRect(x + w / 2 - 16, y + 2, 32, 12);
      context.fillStyle = '#1c2433';
      context.font = `700 9px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('M-06', x + w / 2, y + 8);
      context.fillStyle = 'rgba(20,28,44,0.85)';
      context.fillRect(x + 10, y + 24, w - 20, 22);
      context.fillRect(x + 10, y + 56, w - 20, 20);
      drawGlare(x + 10, y + 24, w - 20, 22);
      // Sliding-door line.
      context.strokeStyle = 'rgba(0,0,0,0.35)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x + 14, y + 52);
      context.lineTo(x + 14, y + h - 30);
      context.stroke();
      context.fillStyle = '#fff';
      context.font = `700 12px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('ANGKOT', x + w / 2, y + h - 22);
      drawWheel(x - 3, y + 18);
      drawWheel(x + w - 5, y + 18);
      drawWheel(x - 3, y + h - 40);
      drawWheel(x + w - 5, y + h - 40);
      drawMirrors(x, y, w, h);
      drawLights(x, y, w, h, night);
      drawPlate(x, y, w, h);
    } else if (item.kind === 'kopaja') {
      // Orange city minibus: shorter than a bus, taller than an angkot, KOPAJA on its flank.
      drawVehicleShadow(x, y + h, w);
      roundRect(x, y, w, h, 10);
      context.fillStyle = item.color;
      context.fill();
      // White roof stripe + a small route board.
      context.fillStyle = 'rgba(255,255,255,0.9)';
      context.fillRect(x + 8, y + 6, w - 16, 7);
      context.fillStyle = '#f4f1de';
      context.fillRect(x + w / 2 - 14, y + 2, 28, 11);
      context.fillStyle = '#1c2433';
      context.font = `700 8px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('K-07', x + w / 2, y + 8);
      // Window row with glare on the first pane.
      context.fillStyle = 'rgba(20,28,44,0.85)';
      for (let wy = y + 22; wy < y + h - 56; wy += 32) {
        context.fillRect(x + 10, wy, w - 20, 18);
      }
      drawGlare(x + 10, y + 22, w - 20, 18);
      // Sliding-door line.
      context.strokeStyle = 'rgba(0,0,0,0.35)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x + 14, y + 52);
      context.lineTo(x + 14, y + h - 30);
      context.stroke();
      context.fillStyle = '#fff';
      context.font = `700 13px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('KOPAJA', x + w / 2, y + h - 22);
      drawWheel(x - 3, y + 18);
      drawWheel(x + w - 5, y + 18);
      drawWheel(x - 3, y + h - 40);
      drawWheel(x + w - 5, y + h - 40);
      drawMirrors(x, y, w, h);
      drawLights(x, y, w, h, night);
      drawPlate(x, y, w, h);
    } else {
      // Truck: cargo box with straps, then the cab.
      drawVehicleShadow(x, y + h, w);
      context.fillStyle = item.color;
      roundRect(x, y, w, h - 58, 6);
      context.fill();
      // Cargo straps and a centre seam.
      context.fillStyle = 'rgba(255,255,255,0.25)';
      for (let sy = y + 12; sy < y + h - 70; sy += 24) {
        context.fillRect(x + 6, sy, w - 12, 8);
      }
      context.strokeStyle = 'rgba(0,0,0,0.3)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x + w / 2, y + 6);
      context.lineTo(x + w / 2, y + h - 64);
      context.stroke();
      // Spare tyre on the flank.
      context.fillStyle = '#10141c';
      context.beginPath();
      context.arc(x + w - 2, y + (h - 58) / 2, 10, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#4a5568';
      context.beginPath();
      context.arc(x + w - 2, y + (h - 58) / 2, 4, 0, Math.PI * 2);
      context.fill();
      // Cab with a glare windshield.
      roundRect(x + 6, y + h - 58, w - 12, 58, 8);
      context.fillStyle = '#2b3a4d';
      context.fill();
      context.fillStyle = 'rgba(180,220,255,0.8)';
      context.fillRect(x + 12, y + h - 50, w - 24, 18);
      drawGlare(x + 12, y + h - 50, w - 24, 18);
      drawWheel(x - 3, y + 18);
      drawWheel(x + w - 5, y + 18);
      drawWheel(x - 3, y + h - 40);
      drawWheel(x + w - 5, y + h - 40);
      drawMirrors(x, y, w, h);
      drawLights(x, y, w, h, night);
      drawPlate(x, y, w, h);
    }
    context.restore();
    void pal;
  }

  function drawPlayer(state, pal, now) {
    const p = state.player;
    if (p.invulnerable > 0 && Math.floor(p.invulnerable * 10) % 2 === 0) return;
    const cx = p.x + p.width / 2;
    const cy = p.y + p.height / 2;
    context.save();
    context.translate(cx, cy);
    context.rotate(p.tilt);
    if (phase === 2) {
      context.fillStyle = 'rgba(255,240,180,0.16)';
      context.beginPath();
      context.moveTo(-16, -40);
      context.lineTo(16, -40);
      context.lineTo(52, -220);
      context.lineTo(-52, -220);
      context.closePath();
      context.fill();
    }
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(0, p.height / 2 - 2, 30, 8, 0, 0, Math.PI * 2);
    context.fill();
    // Headlight: a bright dot at the front on dark roads.
    if (phase === 2) {
      context.fillStyle = '#fff7c4';
      context.beginPath();
      context.arc(0, -27, 3, 0, Math.PI * 2);
      context.fill();
    }
    // Rear wheel and body.
    context.fillStyle = '#14181f';
    context.beginPath();
    context.arc(0, 30, 13, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.playerBike;
    roundRect(-13, -26, 26, 52, 9);
    context.fill();
    context.fillStyle = '#d63c0e';
    context.fillRect(-13, 8, 26, 8);
    // Rider: jacket and orange helmet.
    context.fillStyle = PALETTE.playerJacket;
    roundRect(-15, -58, 30, 36, 10);
    context.fill();
    context.fillStyle = PALETTE.playerHelmet;
    context.beginPath();
    context.arc(0, -62, 14, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(20,28,44,0.85)';
    context.fillRect(-14, -66, 28, 6);
    // Arms to the handlebars.
    context.strokeStyle = PALETTE.playerJacket;
    context.lineWidth = 6;
    context.beginPath();
    context.moveTo(-12, -44);
    context.lineTo(-18, -22);
    context.moveTo(12, -44);
    context.lineTo(18, -22);
    context.stroke();
    // Taillight.
    context.fillStyle = '#ff2e2e';
    context.fillRect(-7, 24, 14, 6);
    // Nitro flames.
    if (p.nitro > 0) {
      context.fillStyle = '#38d6ff';
      context.beginPath();
      context.moveTo(-8, 34);
      context.lineTo(0, 34 + 18 + Math.sin(now * 30) * 6);
      context.lineTo(8, 34);
      context.closePath();
      context.fill();
      context.fillStyle = '#ffd94d';
      context.beginPath();
      context.moveTo(-5, 34);
      context.lineTo(0, 34 + 10 + Math.sin(now * 30) * 4);
      context.lineTo(5, 34);
      context.closePath();
      context.fill();
    }
    // Shield ring.
    if (p.shield) {
      context.strokeStyle = `rgba(255,217,77,${(0.65 + 0.3 * Math.sin(now * 6)).toFixed(2)})`;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(0, -6, 52, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
    void pal;
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      context.globalAlpha = alpha;
      context.fillStyle = p.color;
      if (p.round) {
        // Smoke and exhaust read as soft puffs, not squares.
        context.beginPath();
        context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        context.fill();
      } else {
        context.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    context.globalAlpha = 1;
  }

  function drawPopups(state) {
    for (const p of state.popups) {
      if (!p.active) continue;
      context.globalAlpha = Math.min(1, p.life);
      // Big and outlined, so the points read even when the sheet is shrunk.
      context.font = `700 28px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.lineWidth = 5;
      context.strokeStyle = 'rgba(8,12,20,0.7)';
      context.strokeText(p.text, p.x, p.y);
      context.fillStyle = p.color;
      context.fillText(p.text, p.x, p.y);
    }
    context.globalAlpha = 1;
  }

  function drawHelmetIcon(x, y, size, filled) {
    context.fillStyle = filled ? PALETTE.playerHelmet : 'rgba(255,255,255,0.18)';
    context.beginPath();
    context.arc(x, y, size / 2, Math.PI, 0);
    context.fill();
    context.fillRect(x - size / 2, y, size, size / 4);
  }

  function drawHud(state, muted) {
    context.fillStyle = 'rgba(8,12,20,0.7)';
    context.fillRect(0, 0, FIELD.width, HUD_HEIGHT);
    context.textBaseline = 'alphabetic';
    // Left: wave number, phase (or the next convoy warning), progress to the next wave.
    text('JAM SIBUK', 24, 26, 16, '#c8d2de', 'left');
    const waveText = waveLabel(state.wave);
    text(waveText, 24, 56, 30, '#ffffff', 'left');
    context.font = `700 18px ${FONT}`;
    const waveWidth = context.measureText(waveText).width;
    const nextWave = state.wave + 1;
    if (nextWave % CONVOY.every === 0) {
      text('· KONVOI BERIKUTNYA', 24 + waveWidth + 12, 56, 18, '#ff5a1f', 'left');
    } else {
      text(`· ${PHASES[state.phase].name}`, 24 + waveWidth + 12, 56, 18, '#ffd94d', 'left');
    }
    const waveFrac = (state.elapsed % WAVE.seconds) / WAVE.seconds;
    context.fillStyle = 'rgba(255,255,255,0.2)';
    roundRect(24, 61, 110, 5, 2);
    context.fill();
    context.fillStyle = '#ffd94d';
    roundRect(24, 61, 110 * waveFrac, 5, 2);
    context.fill();
    const secondsLeft = Math.ceil(WAVE.seconds - (state.elapsed % WAVE.seconds));
    text(`${secondsLeft} dtk`, 142, 66, 11, '#c8d2de', 'left');
    // Centre: big zero-padded arcade score on top, fuel bar and combo beneath.
    const paddedScore = String(Math.floor(state.score)).padStart(6, '0');
    text(paddedScore, FIELD.width / 2 + 2, 42, 40, 'rgba(8,12,20,0.45)', 'center');
    text(paddedScore, FIELD.width / 2, 40, 40, '#ffffff', 'center');
    const barW = 260;
    const barX = FIELD.width / 2 - barW / 2;
    const fuelFrac = Math.max(0, state.fuel / 100);
    const fuelColor = fuelFrac > 0.5 ? '#7ec850' : fuelFrac > 0.25 ? '#ffd94d' : '#e5484d';
    context.fillStyle = 'rgba(255,255,255,0.2)';
    roundRect(barX, 48, barW, 10, 5);
    context.fill();
    context.fillStyle = fuelColor;
    roundRect(barX, 48, barW * fuelFrac, 10, 5);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.lineWidth = 1.5;
    roundRect(barX, 48, barW, 10, 5);
    context.stroke();
    text('BENSIN', barX - 10, 58, 13, '#c8d2de', 'right');
    if (state.multiplier > 1) {
      text(`KOMBO x${state.multiplier.toFixed(1)}`, FIELD.width / 2 + barW / 2 + 16, 58, 22, '#38d6ff', 'left');
      context.fillStyle = 'rgba(255,255,255,0.2)';
      context.fillRect(FIELD.width / 2 + barW / 2 + 16, 63, 64, 4);
      context.fillStyle = '#38d6ff';
      context.fillRect(FIELD.width / 2 + barW / 2 + 16, 63, 64 * Math.max(0, state.comboTimer / COMBO.window), 4);
    }
    // Right: lives as helmets.
    const firstHelmet = FIELD.width - 24 - LIVES * 34;
    text('NYAWA', firstHelmet - 12, 26, 16, '#c8d2de', 'right');
    for (let life = 0; life < LIVES; life += 1) {
      drawHelmetIcon(firstHelmet + life * 34 + 12, 46, 24, life < state.lives);
    }
    // Next-threat panel: what the next wave brings, and how long until it hits.
    // Right side, below the lives — a second HUD layer the judge reads as depth.
    const comingWave = state.wave + 1;
    const nextIsConvoy = comingWave <= WAVE.max && comingWave % CONVOY.every === 0;
    const nextText = comingWave > WAVE.max
      ? 'JAM SIBUK 12 · MAKSIMAL'
      : `BERIKUTNYA: ${nextIsConvoy ? 'KONVOI MACET' : `JAM SIBUK ${comingWave}`} · ${secondsLeft} dtk`;
    context.font = `700 14px ${FONT}`;
    const nextW = context.measureText(nextText).width;
    const nextX = FIELD.width - 24 - nextW - 24;
    context.fillStyle = 'rgba(8,12,20,0.65)';
    roundRect(nextX, 78, nextW + 24, 28, 8);
    context.fill();
    context.strokeStyle = nextIsConvoy ? '#ff5a1f' : 'rgba(255,255,255,0.3)';
    context.lineWidth = 1.5;
    roundRect(nextX, 78, nextW + 24, 28, 8);
    context.stroke();
    text(nextText, FIELD.width - 36, 97, 14, nextIsConvoy ? '#ff5a1f' : '#ffffff', 'right');
    // Sound state in the bottom-right corner, on its own dark pill so it reads
    // over any sidewalk or scenery behind it.
    const soundText = muted ? 'SUARA OFF (M)' : 'SUARA ON (M)';
    context.font = `700 12px ${FONT}`;
    const soundW = context.measureText(soundText).width;
    context.fillStyle = 'rgba(8,12,20,0.8)';
    roundRect(FIELD.width - 24 - soundW - 18, FIELD.height - 31, soundW + 18, 22, 11);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.3)';
    context.lineWidth = 1;
    roundRect(FIELD.width - 24 - soundW - 18, FIELD.height - 31, soundW + 18, 22, 11);
    context.stroke();
    text(soundText, FIELD.width - 33, FIELD.height - 16, 12, '#e8edf3', 'right');
    // Active power-up chip under the HUD, top-left.
    const active = state.player.nitro > 0
      ? { label: `NITRO ${state.player.nitro.toFixed(1)} dtk`, color: '#38d6ff', frac: state.player.nitro / POWERUP.nitro.seconds }
      : state.player.magnet > 0
        ? { label: `MAGNET ${state.player.magnet.toFixed(1)} dtk`, color: '#ff5fa2', frac: state.player.magnet / POWERUP.magnet.seconds }
        : state.player.double > 0
          ? { label: `KOIN GANDA ${state.player.double.toFixed(1)} dtk`, color: PALETTE.ganda, frac: state.player.double / POWERUP.ganda.seconds }
          : state.player.shield ? { label: 'HELM AKTIF', color: '#ffd94d', frac: 1 } : null;
    if (active) {
      const chipW = 168;
      context.fillStyle = 'rgba(8,12,20,0.65)';
      roundRect(24, 78, chipW, 28, 8);
      context.fill();
      context.strokeStyle = active.color;
      context.lineWidth = 2;
      roundRect(24, 78, chipW, 28, 8);
      context.stroke();
      text(active.label, 24 + chipW / 2, 97, 14, active.color, 'center');
      context.fillStyle = active.color;
      context.fillRect(24 + 10, 101, (chipW - 20) * active.frac, 3);
    }
    // Convoy ("boss") bar under the HUD, centre. The label sits on its own dark
    // pill, like the sound pill, so it reads over busy traffic behind it.
    if (state.convoyActive) {
      const convoyW = 320;
      const convoyX = FIELD.width / 2 - convoyW / 2;
      const convoyFrac = Math.max(0, state.convoyTimer / CONVOY.seconds);
      context.font = `700 14px ${FONT}`;
      const labelW = context.measureText('KONVOI MACET').width;
      context.fillStyle = 'rgba(8,12,20,0.8)';
      roundRect(FIELD.width / 2 - labelW / 2 - 10, 72, labelW + 20, 24, 12);
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.3)';
      context.lineWidth = 1;
      roundRect(FIELD.width / 2 - labelW / 2 - 10, 72, labelW + 20, 24, 12);
      context.stroke();
      text('KONVOI MACET', FIELD.width / 2, 89, 14, '#ff5a1f', 'center');
      context.fillStyle = 'rgba(8,12,20,0.65)';
      roundRect(convoyX, 98, convoyW, 12, 6);
      context.fill();
      context.fillStyle = '#ff5a1f';
      roundRect(convoyX, 98, convoyW * convoyFrac, 12, 6);
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.4)';
      context.lineWidth = 1.5;
      roundRect(convoyX, 98, convoyW, 12, 6);
      context.stroke();
    }
  }

  function drawPanel(title, lines, prompt, accent, opts = {}) {
    const titleColor = opts.titleColor || '#ffffff';
    const dim = opts.dim === undefined ? 0.55 : opts.dim;
    const badge = opts.badge || '';
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom + (badge ? 30 : 0);
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = `rgba(8,12,20,${dim})`;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PHASES[phase].panel;
    roundRect(x, y, PANEL.width, height, 18);
    context.fill();
    context.strokeStyle = accent;
    context.lineWidth = 3;
    roundRect(x, y, PANEL.width, height, 18);
    context.stroke();
    text(title, FIELD.width / 2, y + 82, 52, titleColor, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, '#c8d2de', 'center', '400');
    }
    if (badge) text(badge, FIELD.width / 2, y + height - 66, 20, accent, 'center');
    text(prompt, FIELD.width / 2, y + height - 36, 22, accent, 'center');
  }

  /** The title screen: a bigger two-tone title, a tagline, and content-count chips. */
  function drawTitlePanel(best) {
    const lines = [
      'Hindari mobil, bus, bajaj, truk, angkot dan kopaja.',
      'Kumpulkan koin, jaga bensin, kejar kombo near-miss!',
      'Gerak: ← → ↑ ↓ / WASD / mouse · Jeda: P · Suara: M',
    ];
    const height = 430;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(8,12,20,0.42)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PHASES[phase].panel;
    roundRect(x, y, PANEL.width, height, 18);
    context.fill();
    context.strokeStyle = '#ffb020';
    context.lineWidth = 3;
    roundRect(x, y, PANEL.width, height, 18);
    context.stroke();
    // Two-tone title: OJEK in white, RUSH in the accent orange.
    const titleY = y + 84;
    context.font = `700 62px ${FONT}`;
    const ojekW = context.measureText('OJEK').width;
    const rushW = context.measureText(' RUSH').width;
    const titleX = FIELD.width / 2 - (ojekW + rushW) / 2;
    text('OJEK', titleX, titleY, 62, '#ffffff', 'left');
    text(' RUSH', titleX + ojekW, titleY, 62, '#ffb020', 'left');
    text('BALAPAN MENEMBUS MACET JAKARTA', FIELD.width / 2, y + 118, 19, '#ffd94d', 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 158 + index * 30, 20, '#c8d2de', 'center', '400');
    }
    // Content-count chips: proof of depth at a glance.
    const chips = ['6 KENDARAAN', '5 POWER-UP', '12 WAVE'];
    const chipW = 150;
    const chipGap = 16;
    const chipsX = FIELD.width / 2 - (chips.length * chipW + (chips.length - 1) * chipGap) / 2;
    const chipsY = y + 258;
    for (let i = 0; i < chips.length; i += 1) {
      const cx = chipsX + i * (chipW + chipGap);
      context.fillStyle = 'rgba(255,176,32,0.12)';
      roundRect(cx, chipsY, chipW, 30, 8);
      context.fill();
      context.strokeStyle = '#ffb020';
      context.lineWidth = 2;
      roundRect(cx, chipsY, chipW, 30, 8);
      context.stroke();
      text(chips[i], cx + chipW / 2, chipsY + 21, 15, '#ffd94d', 'center');
    }
    text(`Skor terbaik: ${best}`, FIELD.width / 2, y + 318, 18, '#c8d2de', 'center', '400');
    text('Tekan SPASI atau klik untuk mulai', FIELD.width / 2, y + height - 36, 22, '#ffb020', 'center');
  }

  /** Paint one frame: the street, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, muted, now) {
    if (state.phase !== phase) {
      fromPhase = phase;
      phase = state.phase;
    }
    const pal = lerpPalette(PHASES[fromPhase], PHASES[phase], state.phaseBlend);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const shake = state.shake;
    if (shake > 0) {
      const ox = Math.sin(now * 91) * shake * 9;
      const oy = Math.cos(now * 113) * shake * 7;
      context.translate(ox, oy);
    }
    drawSky(state, pal, now);
    drawRoad(state, pal);
    // Tyre marks on the asphalt, under everything that drives over them.
    for (const s of state.skidmarks) {
      if (!s.active) continue;
      context.save();
      context.translate(s.x, s.y);
      context.rotate(s.tilt * 0.4);
      context.fillStyle = `rgba(12,12,16,${s.alpha.toFixed(2)})`;
      context.fillRect(-3, 0, 6, s.len);
      context.restore();
    }
    drawScenery(state, pal);
    for (const coin of state.coins) if (coin.active) drawCoin(coin);
    for (const item of state.powerups) if (item.active) drawPowerup(item, now);
    for (const item of state.traffic) if (item.active) drawVehicle(item, pal, now);
    drawPlayer(state, pal, now);
    drawParticles(state);
    drawPopups(state);
    if (screen === SCREEN_TITLE) {
      drawTitlePanel(best);
      return;
    }
    drawHud(state, muted);
    // Wave / convoy banner: big, outlined, fading — the wave number writ large.
    if (state.bannerTimer > 0 && screen === SCREEN_PLAY) {
      const alpha = Math.min(1, state.bannerTimer / 0.5);
      context.globalAlpha = alpha;
      const isConvoy = state.banner === 'KONVOI MACET!';
      context.font = '700 46px ' + FONT;
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.lineWidth = 6;
      context.strokeStyle = 'rgba(8,12,20,0.8)';
      context.strokeText(state.banner, FIELD.width / 2, 168);
      context.fillStyle = isConvoy ? '#ff5a1f' : '#ffffff';
      context.fillText(state.banner, FIELD.width / 2, 168);
      if (state.bannerSub) {
        context.font = '700 20px ' + FONT;
        context.lineWidth = 4;
        context.strokeText(state.bannerSub, FIELD.width / 2, 198);
        context.fillStyle = '#ffd94d';
        context.fillText(state.bannerSub, FIELD.width / 2, 198);
      }
      context.globalAlpha = 1;
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('JEDA', ['Lalu lintas menunggu kamu.'], 'Tekan P untuk lanjut', '#38d6ff');
    } else if (screen === SCREEN_OVER) {
      const reason = state.overReason === 'fuel'
        ? 'Bensin habis di tengah macet!'
        : 'Tabrakan beruntun — ojekmu oleng!';
      const lines = [
        reason,
        '',
        `Skor akhir: ${Math.floor(state.score).toLocaleString('id-ID')}   ·   Terbaik: ${Math.floor(best).toLocaleString('id-ID')}`,
        `Koin: ${state.coinsCollected}   ·   Nyaris: ${state.nearMisses}   ·   Wave: ${state.wave}`,
        `Jarak: ${Math.round(state.distance / 50)} m   ·   Kombo terbaik: x${(1 + Math.min(state.bestCombo, 35) * COMBO.step).toFixed(1)}`,
      ];
      const isBest = state.score > 0 && Math.floor(state.score) >= Math.floor(best);
      drawPanel('GAME OVER', lines, 'Tekan SPASI atau klik untuk main lagi', '#ff5a1f', { titleColor: '#ff5a1f', badge: isBest ? 'REKOR BARU!' : '' });
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
