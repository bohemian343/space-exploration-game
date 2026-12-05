// render.js — everything Far Chart draws: the star map (nebulae, sensor and
// jump-range rings, charted and merely-detected systems, the ship herself)
// and the procedural planet portraits used in the survey panel. Pure canvas,
// no images: every world is painted from its own seed, so a planet looks the
// same on every visit.

import { CONFIG } from './config.js';
import { makeRng } from './random.js';
import { distance } from './world.js';
import { currentSystem, isDetected, jumpRange, sensorRange } from './game.js';

// A fixed field of background stars in world space, so the sky does not swim
// when the camera moves.
const SKY = (() => {
  const rng = makeRng(20261204);
  const stars = [];
  for (let i = 0; i < 900; i++) {
    stars.push({ x: rng.range(-300, CONFIG.sector.width + 300), y: rng.range(-300, CONFIG.sector.height + 300), r: rng.range(0.5, 1.7), tw: rng.range(0, Math.PI * 2) });
  }
  return stars;
})();

export function worldToScreen(view, x, y) {
  return { x: (x - view.camX) * view.scale + view.w / 2, y: (y - view.camY) * view.scale + view.h / 2 };
}

export function screenToWorld(view, x, y) {
  return { x: (x - view.w / 2) / view.scale + view.camX, y: (y - view.h / 2) / view.scale + view.camY };
}

export function drawMap(ctx, state, view, ui) {
  const { w, h } = view;
  const time = ui.time ?? 0;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070b1d');
  bg.addColorStop(0.55, '#0a1030');
  bg.addColorStop(1, '#05070f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Background stars.
  for (const s of SKY) {
    const p = worldToScreen(view, s.x, s.y);
    if (p.x < -4 || p.y < -4 || p.x > w + 4 || p.y > h + 4) continue;
    const twinkle = 0.55 + 0.45 * Math.sin(time / 900 + s.tw);
    ctx.globalAlpha = 0.75 * twinkle;
    ctx.fillStyle = '#dfe8ff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Nebulae.
  for (const n of state.sector.nebulae) {
    const p = worldToScreen(view, n.x, n.y);
    const rx = n.rx * view.scale, ry = n.ry * view.scale;
    if (p.x + rx < 0 || p.y + ry < 0 || p.x - rx > w || p.y - ry > h) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, n.hue + '55');
    g.addColorStop(0.6, n.hue + '26');
    g.addColorStop(1, n.hue + '00');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const here = currentSystem(state);
  const hp = worldToScreen(view, here.x, here.y);

  // Sensor and jump-range rings around the ship.
  ring(ctx, hp, sensorRange(state) * view.scale, 'rgba(120,180,255,0.20)', [6, 8]);
  ring(ctx, hp, jumpRange(state) * view.scale, 'rgba(110,240,200,0.30)', []);

  // Jump lanes from the ship to everything in range.
  for (const s of state.sector.systems) {
    if (s.id === here.id) continue;
    const d = distance(here, s);
    if (d > jumpRange(state)) continue;
    const p = worldToScreen(view, s.x, s.y);
    ctx.strokeStyle = ui.selectedId === s.id ? 'rgba(110,240,200,0.85)' : 'rgba(110,240,200,0.16)';
    ctx.lineWidth = ui.selectedId === s.id ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(hp.x, hp.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  // Systems.
  ctx.textAlign = 'center';
  for (const s of state.sector.systems) {
    if (!isDetected(state, s)) continue;
    const p = worldToScreen(view, s.x, s.y);
    if (p.x < -60 || p.y < -60 || p.x > w + 60 || p.y > h + 60) continue;
    const known = s.visited || state.hinted.has(s.id);
    const r = s.isHome ? 9 : 6.5;
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
    glow.addColorStop(0, s.star.colour + 'aa');
    glow.addColorStop(1, s.star.colour + '00');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = known ? s.star.colour : '#9fb4d8';
    ctx.beginPath(); ctx.arc(p.x, p.y, known ? r : 3.5, 0, Math.PI * 2); ctx.fill();
    if (state.hinted.has(s.id) && !s.visited) {
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 6 + Math.sin(time / 300) * 1.5, 0, Math.PI * 2); ctx.stroke();
    }
    if (s.hasPort && known) {
      ctx.fillStyle = '#7ee2ff';
      ctx.fillRect(p.x + r + 3, p.y - r - 7, 5, 5);
    }
    if (ui.selectedId === s.id) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 9, 0, Math.PI * 2); ctx.stroke();
    }
    if (known) {
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(6,10,24,0.65)';
      const label = s.name + (s.hasPort ? ' ⚓' : '');
      const tw = ctx.measureText(label).width;
      ctx.fillRect(p.x - tw / 2 - 4, p.y + r + 5, tw + 8, 15);
      ctx.fillStyle = s.isHome ? '#ffd76a' : '#cfe0ff';
      ctx.fillText(label, p.x, p.y + r + 16);
    } else {
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(160,180,220,0.75)';
      ctx.fillText('· contact ·', p.x, p.y + 16);
    }
  }

  drawShip(ctx, hp.x, hp.y, time);
}

function ring(ctx, p, r, style, dash) {
  if (r <= 0) return;
  ctx.strokeStyle = style;
  ctx.lineWidth = 1.2;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

// The Second Lantern: a slim survey ship, nose up, with a breathing engine
// glow and a slow pulse on her position ring.
export function drawShip(ctx, x, y, time) {
  const pulse = 14 + Math.sin(time / 420) * 3;
  ctx.strokeStyle = 'rgba(255,215,106,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(x, y, pulse, 0, Math.PI * 2); ctx.stroke();
  const flame = 6 + Math.sin(time / 90) * 2.2;
  const grad = ctx.createRadialGradient(x, y + 10, 0, x, y + 10, 12 + flame);
  grad.addColorStop(0, 'rgba(140,220,255,0.9)');
  grad.addColorStop(1, 'rgba(140,220,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(x, y + 10, 12 + flame, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4f7ff';
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, y - 13);
  ctx.lineTo(x + 7, y + 8);
  ctx.lineTo(x + 2.5, y + 5);
  ctx.lineTo(x - 2.5, y + 5);
  ctx.lineTo(x - 7, y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2b6cb0';
  ctx.beginPath(); ctx.arc(x, y - 3, 2.4, 0, Math.PI * 2); ctx.fill();
}

// --- planet portraits -------------------------------------------------------

const PALETTES = {
  ocean: { base: '#1d5fa8', bands: ['#2b7ac4', '#174a82', '#3f96d8'], cap: '#eaf6ff', spot: '#0d3a66' },
  jungle: { base: '#2e7d46', bands: ['#3f9e57', '#226636', '#57b06b'], cap: '#d8f3dc', spot: '#1b4d2a' },
  desert: { base: '#c98d4b', bands: ['#dda95e', '#b3773a', '#e8bc77'], cap: '#f7e3bb', spot: '#9c6527' },
  ice: { base: '#a8cdea', bands: ['#c3def5', '#8fbde4', '#dceefc'], cap: '#ffffff', spot: '#6f9fd0' },
  volcanic: { base: '#5a3a34', bands: ['#6e453c', '#472c27', '#7d5245'], cap: '#3a2422', spot: '#ff7a33' },
  crystal: { base: '#5b4b9e', bands: ['#6f5cb8', '#4a3d85', '#8674cc'], cap: '#d9ccff', spot: '#b79cff' },
  barren: { base: '#8d8578', bands: ['#9d968a', '#7a7264', '#aaa294'], cap: '#cfc9bc', spot: '#5f594f' },
  shattered: { base: '#7a6a58', bands: ['#8a7a66', '#66584a', '#97836c'], cap: '#c9bba6', spot: '#3f362c' },
  gasgiant: { base: '#b08850', bands: ['#c9a061', '#9c7743', '#d9b878', '#a9854f'], cap: '#e8d3a0', spot: '#d96f32' },
};

export function drawPlanet(canvas, planet, size = 92) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = size + 'px';
  canvas.style.height = size + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const rng = makeRng(planet.seed);
  const pal = PALETTES[planet.type] ?? PALETTES.barren;
  const cx = size / 2, cy = size / 2, r = size / 2 - 3;

  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, size, size);
  // Latitude bands.
  const bandCount = planet.type === 'gasgiant' ? 9 : 6;
  for (let i = 0; i < bandCount; i++) {
    ctx.fillStyle = pal.bands[i % pal.bands.length];
    ctx.globalAlpha = 0.5;
    const by = (i / bandCount) * size + rng.range(-3, 3);
    ctx.fillRect(0, by, size, size / bandCount * rng.range(0.5, 1.1));
  }
  ctx.globalAlpha = 1;
  // Blotches and features.
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = pal.spot;
    ctx.globalAlpha = rng.range(0.12, 0.3);
    ctx.beginPath();
    ctx.ellipse(rng.range(cx - r, cx + r), rng.range(cy - r * 0.7, cy + r * 0.7), rng.range(3, r * 0.36), rng.range(2, r * 0.16), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (planet.type === 'ice' || planet.type === 'ocean') {
    ctx.fillStyle = pal.cap;
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.ellipse(cx, cy - r + 2, r * 0.62, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (planet.type === 'volcanic') {
    ctx.strokeStyle = '#ffb03a';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      let x = rng.range(cx - r * 0.7, cx + r * 0.7), y = cy - r * 0.5;
      ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += rng.range(-6, 6); y += r * 0.24; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }
  if (planet.type === 'crystal') {
    ctx.fillStyle = 'rgba(220,205,255,0.75)';
    for (let i = 0; i < 6; i++) {
      const x = rng.range(cx - r * 0.75, cx + r * 0.75), y = rng.range(cy - r * 0.4, cy + r * 0.7);
      const hgt = rng.range(6, 15);
      ctx.beginPath();
      ctx.moveTo(x - 3, y); ctx.lineTo(x, y - hgt); ctx.lineTo(x + 3, y); ctx.closePath(); ctx.fill();
    }
  }
  if (planet.type === 'gasgiant') {
    ctx.fillStyle = pal.spot;
    ctx.globalAlpha = 0.75;
    ctx.beginPath(); ctx.ellipse(cx + r * 0.25, cy + r * 0.18, r * 0.24, r * 0.13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Light and shade: a terminator sweeping in from the lower right.
  const shade = ctx.createRadialGradient(cx - r * 0.45, cy - r * 0.5, r * 0.2, cx, cy, r * 1.45);
  shade.addColorStop(0, 'rgba(255,255,255,0.20)');
  shade.addColorStop(0.55, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(2,4,12,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
  // Rim.
  ctx.strokeStyle = 'rgba(190,215,255,0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  if (planet.surveyed) {
    ctx.fillStyle = '#6ef0c8';
    ctx.beginPath(); ctx.arc(cx + r * 0.72, cy - r * 0.72, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#06281d';
    ctx.font = 'bold 6px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('✓', cx + r * 0.72, cy - r * 0.72 + 2);
  }
}
