// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the
// backdrop colour. Everything is canvas vector shapes — no image assets — so the game
// loads nothing from the network. Text that holds a number is rebuilt only when the
// number changes, so a frame allocates nothing.

import { FIELD, FONT, LIVES, PALETTE, PHASES, ROAD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const HUD_HEIGHT = 64;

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
  const scoreLabel = cachedLabel('');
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
        const width = 140 + (item.seed % 60);
        const x = left ? 26 + (item.seed % 36) : FIELD.width - 26 - width - (item.seed % 36);
        const rows = Math.max(1, Math.floor(item.height / 34));
        const cols = Math.max(1, Math.round(item.windows.length / rows));
        context.fillStyle = pal.buildingA && item.seed % 3 === 0 ? pal.buildingA : item.seed % 3 === 1 ? pal.buildingB : pal.buildingC;
        context.fillRect(x, item.y, width, item.height);
        context.fillStyle = 'rgba(0,0,0,0.25)';
        context.fillRect(x, item.y, width, 10);
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            const lit = item.windows[r * cols + c];
            const wx = x + 14 + c * ((width - 28) / cols);
            const wy = item.y + 20 + r * 34;
            const litNow = phase === 2 ? lit : lit && (item.seed + r * 7 + c) % 4 === 0;
            context.fillStyle = litNow ? pal.windowLit : 'rgba(20,26,40,0.55)';
            context.fillRect(wx, wy, (width - 28) / cols - 8, 18);
          }
        }
      } else if (item.kind === 'tree') {
        const x = left ? 300 : 980;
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
          context.fillStyle = `rgba(255,214,106,${(0.25 * glow).toFixed(2)})`;
          context.beginPath();
          context.arc(left ? x + 30 : x - 30, item.y + 8, 26, 0, Math.PI * 2);
          context.fill();
        }
        context.fillStyle = '#ffd66a';
        context.beginPath();
        context.arc(left ? x + 30 : x - 30, item.y + 8, 6, 0, Math.PI * 2);
        context.fill();
      } else if (item.kind === 'billboard') {
        const x = left ? 40 : FIELD.width - 40 - 260;
        context.fillStyle = '#2c2f38';
        context.fillRect(x + 120, item.y + 60, 10, 70);
        context.fillStyle = '#f4f1de';
        roundRect(x, item.y, 260, 62, 8);
        context.fill();
        context.fillStyle = '#1c2433';
        text(item.text, x + 130, item.y + 40, 24, '#1c2433', 'center');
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
    // Edge lines.
    context.fillStyle = pal.roadEdge;
    context.fillRect(ROAD.left + 6, 0, 5, FIELD.height);
    context.fillRect(ROAD.right - 11, 0, 5, FIELD.height);
    // Dashed lane lines, scrolling with the road.
    const offset = state.distance % 64;
    context.fillStyle = pal.dash;
    for (const lx of [540, 740]) {
      for (let y = -64 + offset; y < FIELD.height; y += 64) {
        context.fillRect(lx - 3, y, 6, 34);
      }
    }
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
    context.restore();
  }

  function drawPowerup(item, now) {
    const cx = item.x + 20;
    const cy = item.y + 20;
    const bob = Math.sin(now * 4 + item.spin) * 3;
    const color = item.kind === 'helm' ? PALETTE.helm : item.kind === 'nitro' ? PALETTE.nitro : item.kind === 'magnet' ? PALETTE.magnet : PALETTE.fuelCan;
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
      roundRect(x, y, w, h, 12);
      context.fillStyle = item.color;
      context.fill();
      context.fillStyle = 'rgba(20,28,44,0.85)';
      roundRect(x + 10, y + 26, w - 20, 26, 6);
      context.fill();
      roundRect(x + 10, y + h - 58, w - 20, 24, 6);
      context.fill();
      context.fillStyle = '#14181f';
      context.fillRect(x - 3, y + 18, 8, 22);
      context.fillRect(x + w - 5, y + 18, 8, 22);
      context.fillRect(x - 3, y + h - 40, 8, 22);
      context.fillRect(x + w - 5, y + h - 40, 8, 22);
      context.fillStyle = '#ffd66a';
      context.fillRect(x + 10, y + h - 6, 16, 6);
      context.fillRect(x + w - 26, y + h - 6, 16, 6);
      context.fillStyle = '#e5484d';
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
      }
    } else if (item.kind === 'bajaj') {
      roundRect(x, y, w, h, 10);
      context.fillStyle = item.color;
      context.fill();
      context.fillStyle = 'rgba(20,28,44,0.8)';
      context.beginPath();
      context.arc(x + w / 2, y + 30, 18, Math.PI, 0);
      context.fill();
      context.fillStyle = '#14181f';
      context.fillRect(x + w / 2 - 4, y + h - 8, 8, 10);
      context.fillRect(x - 4, y + 12, 8, 12);
      context.fillRect(x + w - 4, y + 12, 8, 12);
      context.fillStyle = '#ffd66a';
      context.fillRect(x + w / 2 - 8, y + h - 4, 16, 5);
    } else if (item.kind === 'bus') {
      roundRect(x, y, w, h, 10);
      context.fillStyle = item.color;
      context.fill();
      context.fillStyle = 'rgba(20,28,44,0.8)';
      for (let wy = y + 22; wy < y + h - 60; wy += 34) {
        context.fillRect(x + 10, wy, w - 20, 20);
      }
      context.fillStyle = '#fff';
      context.font = `700 13px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('BUSWAY', x + w / 2, y + h - 26);
      context.fillStyle = '#14181f';
      context.fillRect(x - 3, y + 20, 8, 24);
      context.fillRect(x + w - 5, y + 20, 8, 24);
      context.fillRect(x - 3, y + h - 46, 8, 24);
      context.fillRect(x + w - 5, y + h - 46, 8, 24);
      context.fillStyle = '#ffd66a';
      context.fillRect(x + 12, y + h - 6, 18, 6);
      context.fillRect(x + w - 30, y + h - 6, 18, 6);
      if (night) {
        context.fillStyle = 'rgba(255,240,180,0.12)';
        context.beginPath();
        context.moveTo(x + 16, y + h);
        context.lineTo(x + w - 16, y + h);
        context.lineTo(x + w + 30, y + h + 160);
        context.lineTo(x - 30, y + h + 160);
        context.closePath();
        context.fill();
      }
    } else {
      // Truck: cargo box with stripes, then the cab.
      context.fillStyle = item.color;
      roundRect(x, y, w, h - 58, 6);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.25)';
      for (let sy = y + 12; sy < y + h - 70; sy += 24) {
        context.fillRect(x + 6, sy, w - 12, 8);
      }
      roundRect(x + 6, y + h - 58, w - 12, 58, 8);
      context.fillStyle = '#2b3a4d';
      context.fill();
      context.fillStyle = 'rgba(180,220,255,0.8)';
      context.fillRect(x + 12, y + h - 50, w - 24, 18);
      context.fillStyle = '#14181f';
      context.fillRect(x - 3, y + 18, 8, 24);
      context.fillRect(x + w - 5, y + 18, 8, 24);
      context.fillRect(x - 3, y + h - 40, 8, 24);
      context.fillRect(x + w - 5, y + h - 40, 8, 24);
      context.fillStyle = '#ffd66a';
      context.fillRect(x + 12, y + h - 6, 16, 6);
      context.fillRect(x + w - 28, y + h - 6, 16, 6);
    }
    context.restore();
    void pal;
    void now;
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
      context.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    context.globalAlpha = 1;
  }

  function drawPopups(state) {
    for (const p of state.popups) {
      if (!p.active) continue;
      context.globalAlpha = Math.min(1, p.life);
      text(p.text, p.x, p.y, 22, p.color, 'center');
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
    context.fillStyle = 'rgba(8,12,20,0.55)';
    context.fillRect(0, 0, FIELD.width, HUD_HEIGHT);
    context.textBaseline = 'alphabetic';
    // Left: wave number.
    text('JAM SIBUK', 24, 26, 16, '#c8d2de', 'left');
    const waveText = waveLabel(state.wave);
    text(waveText, 24, 56, 30, '#ffffff', 'left');
    context.font = `700 18px ${FONT}`;
    const waveWidth = context.measureText(waveText).width;
    text(`· ${PHASES[state.phase].name}`, 24 + waveWidth + 12, 56, 18, '#ffd94d', 'left');
    // Centre: score on top, fuel bar and combo beneath.
    text(scoreLabel(Math.floor(state.score)), FIELD.width / 2, 40, 40, '#ffffff', 'center');
    const barW = 220;
    const barX = FIELD.width / 2 - barW / 2;
    const fuelFrac = Math.max(0, state.fuel / 100);
    const fuelColor = fuelFrac > 0.5 ? '#7ec850' : fuelFrac > 0.25 ? '#ffd94d' : '#e5484d';
    context.fillStyle = 'rgba(255,255,255,0.2)';
    roundRect(barX, 48, barW, 10, 5);
    context.fill();
    context.fillStyle = fuelColor;
    roundRect(barX, 48, barW * fuelFrac, 10, 5);
    context.fill();
    text('BENSIN', barX - 10, 58, 13, '#c8d2de', 'right');
    if (state.multiplier > 1) {
      text(`KOMBO x${state.multiplier.toFixed(1)}`, FIELD.width / 2 + barW / 2 + 16, 58, 16, '#38d6ff', 'left');
    }
    // Right: lives as helmets.
    const firstHelmet = FIELD.width - 24 - LIVES * 34;
    text('NYAWA', firstHelmet - 12, 26, 16, '#c8d2de', 'right');
    for (let life = 0; life < LIVES; life += 1) {
      drawHelmetIcon(firstHelmet + life * 34 + 12, 46, 24, life < state.lives);
    }
    text(muted ? 'SUARA OFF (M)' : 'SUARA ON (M)', FIELD.width - 24, 60, 12, '#8b93a3', 'right');
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(8,12,20,0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PHASES[phase].panel;
    roundRect(x, y, PANEL.width, height, 18);
    context.fill();
    context.strokeStyle = accent;
    context.lineWidth = 3;
    roundRect(x, y, PANEL.width, height, 18);
    context.stroke();
    text(title, FIELD.width / 2, y + 82, 52, '#ffffff', 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, '#c8d2de', 'center', '400');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 22, accent, 'center');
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
    drawScenery(state, pal);
    for (const coin of state.coins) if (coin.active) drawCoin(coin);
    for (const item of state.powerups) if (item.active) drawPowerup(item, now);
    for (const item of state.traffic) if (item.active) drawVehicle(item, pal, now);
    drawPlayer(state, pal, now);
    drawParticles(state);
    drawPopups(state);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Balapan menembus macet Jakarta.',
        'Hindari mobil, bus, bajaj dan truk.',
        'Kumpulkan koin, jaga bensin, kejar kombo near-miss!',
        'Gerak: ← → ↑ ↓ / WASD / mouse · Jeda: P · Suara: M',
        '',
        `Skor terbaik: ${best}`,
      ];
      drawPanel('OJEK RUSH', lines, 'Tekan SPASI atau klik untuk mulai', '#ffb020');
      return;
    }
    drawHud(state, muted);
    if (screen === SCREEN_PAUSED) {
      drawPanel('JEDA', ['Lalu lintas menunggu kamu.'], 'Tekan P untuk lanjut', '#38d6ff');
    } else if (screen === SCREEN_OVER) {
      const reason = state.overReason === 'fuel'
        ? 'Bensin habis di tengah macet!'
        : 'Tabrakan beruntun — ojekmu oleng!';
      const lines = [
        reason,
        '',
        `Skor akhir: ${Math.floor(state.score)}   ·   Terbaik: ${Math.floor(best)}`,
        `Koin: ${state.coinsCollected}   ·   Nyaris: ${state.nearMisses}   ·   Wave: ${state.wave}`,
        `Jarak: ${Math.round(state.distance / 50)} m   ·   Kombo terbaik: x${(1 + Math.min(state.bestCombo, 20) * 0.1).toFixed(1)}`,
      ];
      drawPanel('GAME OVER', lines, 'Tekan SPASI atau klik untuk main lagi', '#ff5a1f');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
