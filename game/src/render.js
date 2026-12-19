// Renderer: a software 3D chase/cockpit view on a 2D canvas. Terrain is a
// projected height-field mesh, the island, runway, rings, village, lighthouse
// and clouds are all drawn from the same world data the physics uses.

import { CLOUDS, HOUSES, LIGHTHOUSE, POINTS, RINGS, RUNWAY, TREES, compass, terrainHeight } from './world.js';
import { nextTarget } from './flight.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function mix(c1, c2, t) {
  return [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
}
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const HORIZON = [255, 183, 128];

function terrainColor(h, slope, x, z, dist, shade = 1) {
  let c;
  if (h < -14) c = [18, 74, 116];
  else if (h < -3) c = mix([18, 74, 116], [31, 122, 158], (h + 14) / 11);
  else if (h < 2) c = mix([31, 122, 158], [86, 178, 178], (h + 3) / 5);
  else if (h < 9) c = [232, 205, 150]; // sand
  else if (h < 70) {
    // patchwork fields on the lowland
    const cell = Math.abs(Math.floor(x / 175) * 7 + Math.floor(z / 175) * 13) % 4;
    c = [[104, 168, 82], [126, 184, 88], [178, 166, 98], [88, 152, 84]][cell];
    c = mix(c, [74, 140, 78], clamp((h - 9) / 61, 0, 1) * 0.6);
  } else if (h < 232) c = mix([62, 128, 74], [48, 106, 70], (h - 70) / 162);
  else if (h < 288) c = mix([88, 110, 86], [128, 124, 118], (h - 232) / 56);
  else c = mix([154, 152, 154], [248, 246, 244], clamp((h - 288) / 55, 0, 1));
  c = c.map((v) => clamp(Math.round(v * shade), 0, 255));
  if (slope > 1.05 && h > 20) c = mix(c, [116, 108, 102], clamp((slope - 1.05) * 0.9, 0, 0.7));
  const fog = clamp((dist - 2600) / 9000, 0, 0.62);
  return css(mix(c, HORIZON, fog * 0.55));
}

export function draw(ctx, W, H, s) {
  const cockpit = s.camera === 'cockpit' && s.mode !== 'title';
  const camHeading = s.heading;
  const camPitch = cockpit ? s.pitch : s.pitch * 0.68 - 0.055;
  const camRoll = cockpit ? s.roll * 0.85 : s.roll * 0.55;
  const f = {
    x: Math.sin(camHeading) * Math.cos(camPitch),
    y: Math.sin(camPitch),
    z: -Math.cos(camHeading) * Math.cos(camPitch),
  };
  let r = { x: -f.z, y: 0, z: f.x };
  const rl = Math.hypot(r.x, r.z) || 1; r = { x: r.x / rl, y: 0, z: r.z / rl };
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const cr = Math.cos(camRoll), sr = Math.sin(camRoll);
  const r2 = { x: r.x * cr - u.x * sr, y: r.y * cr - u.y * sr, z: r.z * cr - u.z * sr };
  const u2 = { x: r.x * sr + u.x * cr, y: r.y * sr + u.y * cr, z: r.z * sr + u.z * cr };
  const fh = { x: Math.sin(camHeading), z: -Math.cos(camHeading) }; // horizontal forward
  const rh = { x: -fh.z, z: fh.x };
  const cam = cockpit
    ? { x: s.x + fh.x * 3, y: s.y + 3.4, z: s.z + fh.z * 3 }
    : { x: s.x - fh.x * 52, y: s.y + 15 - s.pitch * 18, z: s.z - fh.z * 52 };
  const focal = H * 0.98;
  const horizonY = H * 0.465;

  function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * f.x + dy * f.y + dz * f.z;
    if (cz < 5) return null;
    const cx = dx * r2.x + dy * r2.y + dz * r2.z;
    const cy = dx * u2.x + dy * u2.y + dz * u2.z;
    return { x: W / 2 + (cx / cz) * focal, y: horizonY - (cy / cz) * focal, z: cz, scale: focal / cz };
  }
  function poly(pts, fill) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  drawSky(ctx, W, H, s, camHeading, camPitch, focal, horizonY);
  drawTerrain(ctx, W, H, cam, fh, rh, project, poly);
  drawRunway(ctx, cam, project, poly, s);
  drawVillage(ctx, cam, project, poly);
  drawTrees(ctx, W, H, cam, project);
  drawLighthouse(ctx, cam, project, s);
  drawTrail(ctx, project, s);
  drawRings(ctx, cam, project, s);
  drawClouds(ctx, W, H, cam, project, s);

  if (cockpit) drawCockpit(ctx, W, H, s);
  else {
    const px = W / 2, py = H * 0.585 - s.pitch * H * 0.1;
    drawPlane(ctx, px, py, (H / 720) * 0.8, s.roll - camRoll, s);
  }
  if (s.mode !== 'title') drawHUD(ctx, W, H, s, project);
  // vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(10,10,30,0)');
  vg.addColorStop(1, 'rgba(10,10,30,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

function drawSky(ctx, W, H, s, heading, pitch, focal, horizonY) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#17335f');
  g.addColorStop(0.34, '#3d6aa8');
  g.addColorStop(0.4, '#e8907c');
  g.addColorStop(0.465, '#ffb780');
  g.addColorStop(0.5, '#2e6b8f');
  g.addColorStop(1, '#174a6e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // faint early stars up top
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 70; i++) {
    const x = ((i * 173.3) % W), y = ((i * 97.7) % (H * 0.3));
    ctx.globalAlpha = 0.12 + ((i * 37) % 10) / 28;
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;
  // sun, low in the west-north-west
  let diff = (292 * Math.PI) / 180 - heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) < 1.25) {
    const sx = W / 2 + Math.tan(diff) * focal;
    const sy = horizonY - Math.tan(0.055 - pitch) * focal;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.55);
    glow.addColorStop(0, 'rgba(255,236,190,0.95)');
    glow.addColorStop(0.12, 'rgba(255,190,110,0.55)');
    glow.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(sx, sy, H * 0.032, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3d0'; ctx.fill();
  }
}

function drawTerrain(ctx, W, H, cam, fh, rh, project, poly) {
  const rows = [];
  const NROW = 44, NCOL = 64;
  for (let i = 0; i < NROW; i++) {
    const dist = 14 * Math.pow(1.17, i); // 14 m .. ~12 km
    const row = [];
    for (let j = 0; j <= NCOL; j++) {
      const lat = (j / NCOL - 0.5) * 2 * dist * 2.1;
      const x = cam.x + fh.x * dist + rh.x * lat;
      const z = cam.z + fh.z * dist + rh.z * lat;
      const h = Math.max(0, terrainHeight(x, z));
      row.push({ x, z, h, dist, p: project(x, h, z) });
    }
    rows.push(row);
  }
  for (let i = NROW - 2; i >= 0; i--) {
    for (let j = 0; j < NCOL; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j];
      if (!a.p || !b.p || !c.p || !d.p) continue;
      if (Math.max(a.p.y, b.p.y, c.p.y, d.p.y) < -80) continue;
      const hAvg = (a.h + b.h + c.h + d.h) / 4;
      const slope = Math.abs(b.h - a.h) / Math.max(30, a.dist * 0.07) + Math.abs(d.h - a.h) / Math.max(30, a.dist * 0.19);
      const dhdx = (b.h - a.h) / Math.max(24, a.dist * 0.1);
      const shade = 1 + clamp(dhdx, -0.7, 0.7) * 0.34;
      poly([a.p, b.p, c.p, d.p], terrainColor(hAvg, slope, (a.x + c.x) / 2, (a.z + c.z) / 2, a.dist, shade));
    }
  }
}

function quadWorld(project, poly, pts, fill) {
  const ps = pts.map(([x, y, z]) => project(x, y, z));
  if (ps.some((p) => !p)) return;
  poly(ps, fill);
}

function drawRunway(ctx, cam, project, poly, s) {
  const distC = Math.hypot(RUNWAY.x - cam.x, RUNWAY.z - cam.z);
  if (distC > 9500) return;
  const { x: cx, z: cz, length: L, width: Wd, elev } = RUNWAY;
  const y = elev + 0.6;
  // apron + taxiway
  quadWorld(project, poly, [[cx + Wd / 2, y - 0.2, cz - 260], [cx + 300, y - 0.2, cz - 260], [cx + 300, y - 0.2, cz + 180], [cx + Wd / 2, y - 0.2, cz + 180]], '#4a5058');
  // asphalt in slices so perspective and fog read well
  const slices = 16;
  for (let i = 0; i < slices; i++) {
    const z0 = cz - L / 2 + (L * i) / slices, z1 = cz - L / 2 + (L * (i + 1)) / slices;
    quadWorld(project, poly, [[cx - Wd / 2, y, z0], [cx + Wd / 2, y, z0], [cx + Wd / 2, y, z1], [cx - Wd / 2, y, z1]], i % 2 ? '#363d46' : '#3b434e');
  }
  // edge lines
  for (const side of [-1, 1]) {
    quadWorld(project, poly, [[cx + side * (Wd / 2 - 2.4), y + 0.15, cz - L / 2], [cx + side * (Wd / 2 - 0.6), y + 0.15, cz - L / 2], [cx + side * (Wd / 2 - 0.6), y + 0.15, cz + L / 2], [cx + side * (Wd / 2 - 2.4), y + 0.15, cz + L / 2]], '#e8ecf0');
  }
  // centreline dashes
  for (let z = cz - L / 2 + 70; z < cz + L / 2 - 60; z += 84) {
    quadWorld(project, poly, [[cx - 1.1, y + 0.15, z], [cx + 1.1, y + 0.15, z], [cx + 1.1, y + 0.15, z + 42], [cx - 1.1, y + 0.15, z + 42]], '#f4f6f8');
  }
  // threshold piano keys (south end, the landing threshold for runway 36)
  for (let i = 0; i < 6; i++) {
    const x0 = cx - Wd / 2 + 6 + i * ((Wd - 12) / 6);
    quadWorld(project, poly, [[x0, y + 0.15, cz + L / 2 - 58], [x0 + 4.6, y + 0.15, cz + L / 2 - 58], [x0 + 4.6, y + 0.15, cz + L / 2 - 12], [x0, y + 0.15, cz + L / 2 - 12]], '#f4f6f8');
  }
  // edge lights + PAPI
  const blink = Math.sin(s.time * 4) > 0;
  for (let z = cz - L / 2; z <= cz + L / 2; z += 98) {
    for (const side of [-1, 1]) {
      const p = project(cx + side * (Wd / 2 + 4), y + 1.6, z);
      if (!p) continue;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2.6 * p.scale * 0.12, 1.2, 4.5), 0, Math.PI * 2);
      ctx.fillStyle = blink ? '#bfe9ff' : '#7fc4e8'; ctx.fill();
    }
  }
  for (let i = 0; i < 4; i++) {
    const p = project(cx - Wd / 2 - 14 - i * 7, y + 2, cz + L / 2 - 150);
    if (!p) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(3 * p.scale * 0.12, 1.4, 5), 0, Math.PI * 2);
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff5040'; ctx.fill();
  }
  // sequenced approach flashers running south from the threshold + windsock
  for (let i = 0; i < 7; i++) {
    const z = cz + L / 2 + 60 + i * 72;
    const gy = Math.max(0, terrainHeight(cx, z)) + 3;
    const p = project(cx, gy, z);
    if (!p) continue;
    const on = Math.floor(s.time * 3.2) % 7 === i;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp((on ? 5 : 3) * p.scale * 0.12, 1.4, 6), 0, Math.PI * 2);
    ctx.fillStyle = on ? '#ffffff' : 'rgba(200,225,245,0.75)'; ctx.fill();
  }
  const sockBase = project(cx - 92, elev, cz + 210);
  const sockTop = project(cx - 92, elev + 26, cz + 210);
  if (sockBase && sockTop) {
    ctx.strokeStyle = '#d8dee6'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const wave = Math.sin(s.time * 5) * 3;
    ctx.beginPath();
    ctx.moveTo(sockTop.x, sockTop.y);
    ctx.lineTo(sockTop.x + 30 * sockTop.scale * 0.12, sockTop.y + 4 + wave);
    ctx.lineTo(sockTop.x, sockTop.y + 9 * sockTop.scale * 0.12);
    ctx.closePath(); ctx.fillStyle = '#ff7a3c'; ctx.fill();
  }
  // hangars + tower
  drawBox(ctx, project, poly, cx + 190, cz - 140, 120, 70, 30, ['#7d8894', '#5d6773', '#98a4b0']);
  drawBox(ctx, project, poly, cx + 185, cz + 40, 100, 60, 24, ['#8a7f72', '#6b6156', '#a3988a']);
  drawBox(ctx, project, poly, cx + 150, cz - 300, 26, 26, 62, ['#cfd6dd', '#9aa6b2', '#e8eef4']);
  const cab = project(cx + 150, elev + 66, cz - 300);
  if (cab) {
    ctx.beginPath(); ctx.arc(cab.x, cab.y, clamp(7 * cab.scale * 0.12, 2, 9), 0, Math.PI * 2);
    ctx.fillStyle = blink ? '#ffd76a' : '#c9a23a'; ctx.fill();
  }
}

function drawBox(ctx, project, poly, cx, cz, w, d, hgt, colors, rot = 0) {
  const base = Math.max(0, terrainHeight(cx, cz));
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const corner = (lx, lz, y) => [cx + lx * cos - lz * sin, y, cz + lx * sin + lz * cos];
  const b = [corner(-w / 2, -d / 2, base), corner(w / 2, -d / 2, base), corner(w / 2, d / 2, base), corner(-w / 2, d / 2, base)];
  const t = b.map(([x, , z]) => [x, base + hgt, z]);
  const faces = [
    { pts: [b[0], b[1], t[1], t[0]], c: colors[1] },
    { pts: [b[1], b[2], t[2], t[1]], c: colors[0] },
    { pts: [b[2], b[3], t[3], t[2]], c: colors[1] },
    { pts: [b[3], b[0], t[0], t[3]], c: colors[0] },
    { pts: [t[0], t[1], t[2], t[3]], c: colors[2] },
  ];
  const drawn = faces
    .map((fc) => ({ ...fc, ps: fc.pts.map(([x, y, z]) => project(x, y, z)) }))
    .filter((fc) => fc.ps.every(Boolean))
    .sort((a, b2) => Math.max(...b2.ps.map((p) => p.z)) - Math.max(...a.ps.map((p) => p.z)));
  for (const fc of drawn) poly(fc.ps, fc.c);
  return base;
}

function drawVillage(ctx, cam, project, poly) {
  const roofs = ['#b0563f', '#8a5a44', '#5d6d7d', '#a06848'];
  const walls = ['#e6dbc8', '#d9c9ae', '#cfd4d8', '#e2d2bc'];
  for (const h of HOUSES) {
    const dist = Math.hypot(h.x - cam.x, h.z - cam.z);
    if (dist > 5200) continue;
    drawBox(ctx, project, poly, h.x, h.z, h.w, h.d, h.hgt, [walls[Math.floor(h.tone * 4) % 4], '#b8a98e', roofs[Math.floor(h.tone * 7) % 4]], h.rot);
    // lit window at dusk
    const p = project(h.x, h.y + h.hgt * 0.55, h.z);
    if (p && dist < 2600) {
      ctx.fillStyle = 'rgba(255,196,96,0.95)';
      const sz = clamp(2.4 * p.scale * 0.12, 1, 4);
      ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
  }
}

function drawTrees(ctx, W, H, cam, project) {
  const near = [];
  for (const t of TREES) {
    const dx = t.x - cam.x, dz = t.z - cam.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 170 && dist < 2700) near.push({ t, dist });
  }
  near.sort((a, b) => b.dist - a.dist);
  for (const { t } of near.slice(0, 650)) {
    const base = project(t.x, t.y, t.z);
    const top = project(t.x, t.y + t.s, t.z);
    if (!base || !top) continue;
    if (base.x < -30 || base.x > W + 30 || base.y < -40 || base.y > H + 30) continue;
    const wdt = Math.max(1.2, (base.y - top.y) * 0.34);
    ctx.fillStyle = t.tone > 0.6 ? '#2c5f3e' : '#35704a';
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x + wdt, base.y);
    ctx.lineTo(base.x - wdt, base.y);
    ctx.closePath(); ctx.fill();
  }
}

function drawLighthouse(ctx, cam, project, s) {
  const { x, z } = LIGHTHOUSE;
  const baseH = Math.max(4, terrainHeight(x, z));
  const base = project(x, baseH, z);
  const top = project(x, baseH + 74, z);
  if (!base || !top) return;
  const wdt = clamp(9 * base.scale * 0.12, 2, 26);
  const bands = ['#e8452c', '#f6f1e7', '#e8452c', '#f6f1e7', '#e8452c'];
  for (let i = 0; i < 5; i++) {
    const y0 = lerp(base.y, top.y, i / 5), y1 = lerp(base.y, top.y, (i + 1) / 5);
    const w0 = wdt * (1 - i * 0.09), w1 = wdt * (1 - (i + 1) * 0.09);
    ctx.beginPath();
    ctx.moveTo(base.x - w0, y0); ctx.lineTo(base.x + w0, y0);
    ctx.lineTo(top.x + w1, y1); ctx.lineTo(top.x - w1, y1);
    ctx.closePath(); ctx.fillStyle = bands[i]; ctx.fill();
  }
  // rotating beam
  const ang = s.time * 0.7;
  const bx = top.x + Math.cos(ang) * wdt * 16, by = top.y + Math.sin(ang) * wdt * 2.2;
  const beam = ctx.createLinearGradient(top.x, top.y, bx, by);
  beam.addColorStop(0, 'rgba(255,240,190,0.5)');
  beam.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - wdt * 0.35); ctx.lineTo(bx, by - wdt * 1.5); ctx.lineTo(bx, by + wdt * 1.5); ctx.lineTo(top.x, top.y + wdt * 0.35);
  ctx.closePath(); ctx.fillStyle = beam; ctx.fill();
  ctx.beginPath(); ctx.arc(top.x, top.y, clamp(wdt * 0.42, 2, 9), 0, Math.PI * 2);
  ctx.fillStyle = '#fff2c0'; ctx.fill();
}

function drawTrail(ctx, project, s) {
  if (s.trail.length < 3) return;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    let started = false;
    for (const pt of s.trail) {
      const p = project(pt.x, pt.y, pt.z);
      if (!p) continue;
      const ox = side * 14 * p.scale * 0.12;
      if (!started) { ctx.moveTo(p.x + ox, p.y); started = true; }
      else ctx.lineTo(p.x + ox, p.y);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
}

function drawRings(ctx, cam, project, s) {
  for (let i = RINGS.length - 1; i >= 0; i--) {
    if (i < s.ring) continue;
    const r = RINGS[i];
    const dist = Math.hypot(r.x - cam.x, r.y - cam.y, r.z - cam.z);
    if (dist > 9000) continue;
    const isNext = i === s.ring;
    const ax = { x: -r.nz, z: r.nx }; // horizontal axis across the ring
    if (isNext) {
      // light pillar to the ground so the target reads from far away
      const ground = Math.max(0, terrainHeight(r.x, r.z));
      const top = project(r.x, r.y, r.z), bot = project(r.x, ground, r.z);
      if (top && bot) {
        const wdt = clamp(10 * top.scale * 0.12, 2, 30);
        const g = ctx.createLinearGradient(0, top.y, 0, bot.y);
        g.addColorStop(0, 'rgba(255,205,80,0.34)');
        g.addColorStop(1, 'rgba(255,205,80,0)');
        ctx.fillStyle = g;
        ctx.fillRect(top.x - wdt / 2, top.y, wdt, bot.y - top.y);
      }
    }
    const pts = [];
    for (let k = 0; k <= 44; k++) {
      const a = (k / 44) * Math.PI * 2;
      pts.push(project(
        r.x + ax.x * Math.cos(a) * r.r,
        r.y + Math.sin(a) * r.r,
        r.z + ax.z * Math.cos(a) * r.r,
      ));
    }
    if (pts.some((p) => !p)) continue;
    const width = clamp(4.2 * pts[0].scale * 0.12, 2.4, 16);
    const pulse = isNext ? 0.82 + Math.sin(s.time * 5) * 0.18 : 0.5;
    for (const [mult, alpha] of [[3.1, 0.16], [1.8, 0.3], [1, 1]]) {
      ctx.lineWidth = width * mult;
      for (let k = 0; k < 44; k++) {
        ctx.beginPath();
        ctx.moveTo(pts[k].x, pts[k].y);
        ctx.lineTo(pts[k + 1].x, pts[k + 1].y);
        const seg = Math.floor(k / 5.5) % 2 === 0;
        ctx.strokeStyle = isNext
          ? (seg ? `rgba(255,196,48,${alpha * pulse})` : `rgba(255,248,230,${alpha * pulse})`)
          : `rgba(64,224,208,${alpha * 0.62})`;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
    // marker drones on the ring
    for (let k = 0; k < 4; k++) {
      const p = pts[k * 11];
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(width * 0.55, 1.6, 6), 0, Math.PI * 2);
      ctx.fillStyle = isNext ? '#fff3cf' : '#b8fff4'; ctx.fill();
    }
  }
}

function drawClouds(ctx, W, H, cam, project, s) {
  const sorted = CLOUDS
    .map((c) => ({ c, dist: Math.hypot(c.x - cam.x, c.z - cam.z) }))
    .sort((a, b) => b.dist - a.dist);
  for (const { c, dist } of sorted) {
    if (dist < 1100) continue;
    const drift = ((s.time * 6) % 12000);
    const p = project(c.x + drift * 0.2, c.y, c.z);
    if (!p) continue;
    const wdt = c.s * p.scale * 0.62;
    if (wdt < 8 || p.x < -wdt || p.x > W + wdt || p.y < -80 || p.y > H * 0.75) continue;
    ctx.fillStyle = c.tone > 0.5 ? 'rgba(255,220,204,0.42)' : 'rgba(252,244,240,0.4)';
    for (const [ox, oy, sc] of [[0, 0, 1], [-0.4, 0.14, 0.62], [0.42, 0.12, 0.68], [-0.14, -0.3, 0.58], [0.2, -0.26, 0.52], [0, 0.22, 0.8]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * wdt, p.y + oy * wdt * 0.3, wdt * 0.5 * sc, wdt * 0.3 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// The courier plane from behind: cream fuselage, teal-and-coral wings,
// spinning prop blur, lit nav lights, gear when down.
function drawPlane(ctx, cx, cy, u, rollRel, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rollRel);
  ctx.scale(u, u);
  const blink = Math.sin(s.time * 6) > 0.2;
  // prop blur disc
  ctx.beginPath(); ctx.ellipse(0, -16, 96, 96, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,34,44,0.08)'; ctx.fill();
  ctx.strokeStyle = 'rgba(240,240,240,0.2)'; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const a = s.prop + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(Math.cos(a) * 92, -16 + Math.sin(a) * 92);
    ctx.strokeStyle = 'rgba(40,42,52,0.22)'; ctx.lineWidth = 7; ctx.stroke();
  }
  // wings
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, 0, side * 235, 0);
    grad.addColorStop(0, '#f3ead8');
    grad.addColorStop(0.72, '#f3ead8');
    grad.addColorStop(0.73, '#159a8c');
    grad.addColorStop(1, '#0f7d72');
    ctx.beginPath();
    ctx.moveTo(side * 18, 6);
    ctx.lineTo(side * 232, -34);
    ctx.lineTo(side * 240, -18);
    ctx.lineTo(side * 150, 26);
    ctx.lineTo(side * 20, 34);
    ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = 'rgba(60,50,40,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
    // coral stripe + aileron line
    ctx.beginPath();
    ctx.moveTo(side * 120, -6); ctx.lineTo(side * 196, -24); ctx.lineTo(side * 200, -13); ctx.lineTo(side * 128, 8);
    ctx.closePath(); ctx.fillStyle = '#ff6b4a'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(side * 150, 26); ctx.lineTo(side * 226, -14);
    ctx.strokeStyle = 'rgba(60,50,40,0.4)'; ctx.stroke();
    // nav light
    ctx.beginPath(); ctx.arc(side * 238, -22, blink ? 6 : 3.6, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? '#ff3b30' : '#2ee66b'; ctx.fill();
    if (s.gear) {
      ctx.strokeStyle = '#39424e'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(side * 62, 30); ctx.lineTo(side * 70, 66); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(side * 72, 74, 11, 15, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#22262e'; ctx.fill();
      ctx.beginPath(); ctx.arc(side * 72, 74, 5, 0, Math.PI * 2); ctx.fillStyle = '#c8cfd8'; ctx.fill();
    }
  }
  // tailplane
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 8, 62); ctx.lineTo(side * 92, 46); ctx.lineTo(side * 96, 58); ctx.lineTo(side * 10, 78);
    ctx.closePath(); ctx.fillStyle = '#159a8c'; ctx.fill();
  }
  // fuselage
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, '#d9cdb4'); body.addColorStop(0.5, '#fdf6e3'); body.addColorStop(1, '#cbbd9e');
  ctx.beginPath();
  ctx.moveTo(0, -88);
  ctx.bezierCurveTo(27, -80, 33, -30, 27, 26);
  ctx.bezierCurveTo(22, 66, 12, 88, 0, 92);
  ctx.bezierCurveTo(-12, 88, -22, 66, -27, 26);
  ctx.bezierCurveTo(-33, -30, -27, -80, 0, -88);
  ctx.closePath(); ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(90,76,56,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
  // cheatline stripes
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 24, -34); ctx.lineTo(side * 27, 30); ctx.lineTo(side * 20, 62); ctx.lineTo(side * 16, 30); ctx.lineTo(side * 15, -30);
    ctx.closePath(); ctx.fillStyle = side < 0 ? '#ff6b4a' : '#159a8c'; ctx.fill();
  }
  // canopy with sky reflection
  const canopy = ctx.createLinearGradient(0, -78, 0, -18);
  canopy.addColorStop(0, '#bfe6ff'); canopy.addColorStop(0.45, '#3d7ea8'); canopy.addColorStop(1, '#173c5c');
  ctx.beginPath(); ctx.ellipse(0, -48, 19, 32, 0, 0, Math.PI * 2);
  ctx.fillStyle = canopy; ctx.fill();
  ctx.beginPath(); ctx.ellipse(-6, -62, 7, 14, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
  // fin
  ctx.beginPath();
  ctx.moveTo(0, 34); ctx.lineTo(7, 92); ctx.lineTo(-7, 92);
  ctx.closePath(); ctx.fillStyle = '#ff6b4a'; ctx.fill();
  ctx.fillStyle = '#fff7e8';
  ctx.font = 'bold 15px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('KB-7', 0, 86);
  // spinner + exhaust glow
  ctx.beginPath(); ctx.arc(0, -16, 10, 0, Math.PI * 2); ctx.fillStyle = '#39424e'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 94, blink ? 5 : 3, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.restore();
}

function drawCockpit(ctx, W, H, s) {
  // nose + prop blur
  ctx.save();
  ctx.translate(W / 2, H * 0.82);
  ctx.beginPath(); ctx.ellipse(0, -H * 0.16, H * 0.21, H * 0.21, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,34,44,0.12)'; ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = s.prop + (i * Math.PI * 2) / 3;
    ctx.beginPath(); ctx.moveTo(0, -H * 0.16);
    ctx.lineTo(Math.cos(a) * H * 0.2, -H * 0.16 + Math.sin(a) * H * 0.2);
    ctx.strokeStyle = 'rgba(40,42,52,0.32)'; ctx.lineWidth = 10; ctx.stroke();
  }
  const nose = ctx.createLinearGradient(-90, 0, 90, 0);
  nose.addColorStop(0, '#cbbd9e'); nose.addColorStop(0.5, '#fdf6e3'); nose.addColorStop(1, '#b7a888');
  ctx.beginPath();
  ctx.moveTo(-110, 110); ctx.quadraticCurveTo(-58, -H * 0.2, 0, -H * 0.215);
  ctx.quadraticCurveTo(58, -H * 0.2, 110, 110);
  ctx.closePath(); ctx.fillStyle = nose; ctx.fill();
  ctx.fillStyle = '#ff6b4a'; ctx.fillRect(-104, 40, 208, 13);
  ctx.restore();
  // glareshield + pillars
  ctx.fillStyle = '#141a24';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H * 0.78);
  ctx.quadraticCurveTo(W / 2, H * 0.735, W, H * 0.8);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1d2634';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + side * W * 0.5, 0);
    ctx.lineTo(W / 2 + side * W * 0.4, 0);
    ctx.lineTo(W / 2 + side * W * 0.465, H * 0.8);
    ctx.lineTo(W / 2 + side * W * 0.5, H * 0.82);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillRect(0, 0, W, H * 0.035);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function gauge(ctx, cx, cy, r, label, frac, text, color = '#ffc44d') {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(cx, cy - r * 0.3, r * 0.2, cx, cy, r);
  g.addColorStop(0, '#22364e'); g.addColorStop(1, '#0c1626');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,235,0.75)'; ctx.lineWidth = 2; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.strokeStyle = i > 8 ? '#ff6b4a' : '#cfe6f5'; ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2; ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * r * 0.78, cy + Math.sin(na) * r * 0.78);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fillStyle = '#e8f2fa'; ctx.fill();
  ctx.fillStyle = '#9fd8f0';
  ctx.font = `bold ${Math.max(9, r * 0.24)}px Arial`;
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r * 0.4);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(11, r * 0.34)}px Arial`;
  ctx.fillText(text, cx, cy + r * 0.8);
}

function drawHUD(ctx, W, H, s, project) {
  const u = H / 720;
  const knots = Math.round(s.speed * 1.944);
  const feet = Math.round(s.y * 3.281);
  const hdg = compass(s.heading);
  ctx.textBaseline = 'middle';

  // mission panel, top-left
  roundRect(ctx, 18 * u, 16 * u, 252 * u, 104 * u, 12 * u);
  ctx.fillStyle = 'rgba(10,20,36,0.62)'; ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,240,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd76a';
  ctx.font = `bold ${19 * u}px Arial`;
  ctx.fillText('AURORA COURIER', 34 * u, 40 * u);
  ctx.fillStyle = '#dceef8';
  ctx.font = `${15 * u}px Arial`;
  const target = nextTarget(s);
  ctx.fillText(s.ring < RINGS.length ? `Ring ${s.ring + 1} of ${RINGS.length}` : 'Land on runway 36', 34 * u, 66 * u);
  ctx.fillText(`Score ${s.score}    ${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`, 34 * u, 90 * u);
  for (let i = 0; i < RINGS.length; i++) {
    ctx.beginPath(); ctx.arc((34 + i * 24) * u, 110 * u, 7 * u, 0, Math.PI * 2);
    ctx.fillStyle = i < s.ring ? '#2ee66b' : i === s.ring ? '#ffc44d' : 'rgba(180,210,230,0.35)';
    ctx.fill();
  }

  // throttle + config lamps, top-right
  roundRect(ctx, W - 232 * u, 16 * u, 214 * u, 104 * u, 12 * u);
  ctx.fillStyle = 'rgba(10,20,36,0.62)'; ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,240,0.45)'; ctx.stroke();
  ctx.fillStyle = '#dceef8';
  ctx.font = `${14 * u}px Arial`;
  ctx.fillText('THROTTLE', W - 216 * u, 38 * u);
  roundRect(ctx, W - 216 * u, 50 * u, 150 * u, 13 * u, 6 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  roundRect(ctx, W - 216 * u, 50 * u, 150 * u * s.throttle, 13 * u, 6 * u);
  ctx.fillStyle = s.throttle > 0.9 ? '#ff6b4a' : '#ffc44d'; ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${15 * u}px Arial`;
  ctx.fillText(`${Math.round(s.throttle * 100)}%`, W - 58 * u, 57 * u);
  const lamp = (x, label, on, color) => {
    roundRect(ctx, x, 76 * u, 62 * u, 28 * u, 7 * u);
    ctx.fillStyle = on ? color : 'rgba(255,255,255,0.1)'; ctx.fill();
    ctx.fillStyle = on ? '#10202e' : 'rgba(220,238,248,0.55)';
    ctx.font = `bold ${13 * u}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 31 * u, 91 * u);
    ctx.textAlign = 'left';
  };
  lamp(W - 216 * u, 'FLAPS', s.flaps, '#7fe3c8');
  lamp(W - 146 * u, 'GEAR', s.gear, '#7fe3c8');
  lamp(W - 76 * u, s.camera === 'chase' ? 'CHASE' : 'COCKPIT', true, '#ffd76a');

  // compass tape, top centre
  const tapeW = 430 * u, tapeX = W / 2 - tapeW / 2, tapeY = 16 * u;
  roundRect(ctx, tapeX, tapeY, tapeW, 46 * u, 10 * u);
  ctx.fillStyle = 'rgba(10,20,36,0.62)'; ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,240,0.45)'; ctx.stroke();
  ctx.save();
  roundRect(ctx, tapeX, tapeY, tapeW, 46 * u, 10 * u); ctx.clip();
  ctx.textAlign = 'center';
  for (let raw = Math.ceil((hdg - 62) / 5) * 5; raw <= hdg + 62; raw += 5) {
    const d = raw - hdg;
    const deg = ((raw % 360) + 360) % 360;
    const x = W / 2 + d * 3.4 * u;
    const major = deg % 30 === 0;
    ctx.strokeStyle = '#cfe6f5'; ctx.lineWidth = major ? 2.2 : 1.1;
    ctx.beginPath(); ctx.moveTo(x, tapeY + 30 * u); ctx.lineTo(x, tapeY + (major ? 18 : 24) * u); ctx.stroke();
    if (major) {
      ctx.fillStyle = deg % 90 === 0 ? '#ffd76a' : '#dceef8';
      ctx.font = `bold ${15 * u}px Arial`;
      ctx.fillText(deg % 90 === 0 ? POINTS[deg / 45] : String(deg / 10).padStart(2, '0'), x, tapeY + 11 * u);
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8 * u, tapeY + 46 * u); ctx.lineTo(W / 2 + 8 * u, tapeY + 46 * u); ctx.lineTo(W / 2, tapeY + 34 * u);
  ctx.closePath(); ctx.fillStyle = '#ffc44d'; ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${17 * u}px Arial`;
  ctx.textAlign = 'center';
  ctx.fillText(`${String(hdg).padStart(3, '0')}°`, W / 2, tapeY + 62 * u);

  // speed + altitude tapes
  const tape = (x, value, step, fmt, label) => {
    const ty = H * 0.3, th = H * 0.34;
    roundRect(ctx, x, ty, 74 * u, th, 10 * u);
    ctx.fillStyle = 'rgba(10,20,36,0.55)'; ctx.fill();
    ctx.strokeStyle = 'rgba(140,210,240,0.4)'; ctx.stroke();
    ctx.save(); roundRect(ctx, x, ty, 74 * u, th, 10 * u); ctx.clip();
    ctx.font = `${13 * u}px Arial`; ctx.fillStyle = '#cfe6f5'; ctx.textAlign = 'center';
    const base = Math.round(value / step) * step;
    for (let k = -4; k <= 4; k++) {
      const v = base + k * step;
      if (v < 0) continue;
      const y = ty + th / 2 - (v - value) * (th / (step * 7));
      ctx.fillText(fmt(v), x + 37 * u, y);
      ctx.strokeStyle = 'rgba(207,230,245,0.6)';
      ctx.beginPath(); ctx.moveTo(x + 6 * u, y); ctx.lineTo(x + 16 * u, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 58 * u, y); ctx.lineTo(x + 68 * u, y); ctx.stroke();
    }
    ctx.restore();
    roundRect(ctx, x - 4 * u, ty + th / 2 - 17 * u, 82 * u, 34 * u, 8 * u);
    ctx.fillStyle = '#ffc44d'; ctx.fill();
    ctx.fillStyle = '#10202e';
    ctx.font = `bold ${19 * u}px Arial`; ctx.textAlign = 'center';
    ctx.fillText(fmt(value), x + 37 * u, ty + th / 2);
    ctx.fillStyle = '#9fd8f0';
    ctx.font = `bold ${12 * u}px Arial`;
    ctx.fillText(label, x + 37 * u, ty - 14 * u);
  };
  tape(20 * u, knots, 20, (v) => String(v), 'KNOTS');
  tape(W - 94 * u, feet, 200, (v) => v.toLocaleString('en-US'), 'FEET');

  // pitch ladder + flight-path marker
  ctx.save();
  ctx.translate(W / 2, H * 0.465);
  ctx.rotate(-(s.roll * 0.45));
  ctx.strokeStyle = 'rgba(190,235,255,0.75)';
  ctx.lineWidth = 2;
  for (const deg of [-20, -10, 10, 20]) {
    const y = (deg * Math.PI / 180 - s.pitch) * H * 0.98;
    if (Math.abs(y) > H * 0.3) continue;
    const wdt = (deg % 20 === 0 ? 90 : 60) * u;
    ctx.beginPath();
    ctx.moveTo(-wdt, y); ctx.lineTo(-26 * u, y);
    ctx.moveTo(26 * u, y); ctx.lineTo(wdt, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(190,235,255,0.85)';
    ctx.font = `${12 * u}px Arial`; ctx.textAlign = 'left';
    ctx.fillText(String(Math.abs(deg)), wdt + 6 * u, y);
  }
  ctx.restore();
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(W / 2, H * 0.465, 13 * u, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 34 * u, H * 0.465); ctx.lineTo(W / 2 - 15 * u, H * 0.465);
  ctx.moveTo(W / 2 + 15 * u, H * 0.465); ctx.lineTo(W / 2 + 34 * u, H * 0.465);
  ctx.moveTo(W / 2, H * 0.465 - 15 * u); ctx.lineTo(W / 2, H * 0.465 - 26 * u);
  ctx.stroke();

  // target marker
  const tp = project(target.x, target.y, target.z);
  if (tp) {
    const mx = clamp(tp.x, 70 * u, W - 70 * u);
    const my = clamp(tp.y, 110 * u, H - 150 * u);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ffc44d'; ctx.lineWidth = 3;
    ctx.strokeRect(-13 * u, -13 * u, 26 * u, 26 * u);
    ctx.restore();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = `bold ${14 * u}px Arial`; ctx.textAlign = 'center';
    ctx.fillText(`${target.label}  ${(target.dist / 1000).toFixed(1)} km`, mx, my - 30 * u);
  }

  // instrument panel
  const panelW = 470 * u, panelH = 118 * u, panelX = W / 2 - panelW / 2, panelY = H - panelH - 12 * u;
  roundRect(ctx, panelX, panelY, panelW, panelH, 16 * u);
  const pg = ctx.createLinearGradient(0, panelY, 0, panelY + panelH);
  pg.addColorStop(0, 'rgba(18,30,48,0.88)');
  pg.addColorStop(1, 'rgba(8,14,26,0.92)');
  ctx.fillStyle = pg; ctx.fill();
  ctx.strokeStyle = 'rgba(150,205,240,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  const gy = panelY + panelH / 2 - 6 * u, gr = 42 * u;
  // artificial horizon
  const hx = panelX + 66 * u;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, gy, gr, 0, Math.PI * 2); ctx.clip();
  ctx.translate(hx, gy);
  ctx.rotate(-s.roll);
  ctx.fillStyle = '#3d8fc4'; ctx.fillRect(-gr, -gr * 2 + s.pitch * gr * 2.2, gr * 2, gr * 2);
  ctx.fillStyle = '#8a6a48'; ctx.fillRect(-gr, s.pitch * gr * 2.2, gr * 2, gr * 2);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-gr, s.pitch * gr * 2.2); ctx.lineTo(gr, s.pitch * gr * 2.2); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(hx, gy, gr, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(160,200,235,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(hx - 24 * u, gy); ctx.lineTo(hx - 8 * u, gy); ctx.lineTo(hx, gy + 7 * u); ctx.lineTo(hx + 8 * u, gy); ctx.lineTo(hx + 24 * u, gy);
  ctx.stroke();
  ctx.fillStyle = '#9fd8f0'; ctx.font = `bold ${11 * u}px Arial`; ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', hx, gy + gr + 13 * u);
  gauge(ctx, panelX + 178 * u, gy, gr, 'AIRSPEED KT', knots / 240, String(knots));
  gauge(ctx, panelX + 290 * u, gy, gr, 'ALTITUDE FT', (feet % 10000) / 10000, feet.toLocaleString('en-US'), '#7fe3c8');
  gauge(ctx, panelX + 402 * u, gy, gr, 'HEADING', hdg / 360, `${String(hdg).padStart(3, '0')}°`, '#ff9d7a');

  // vertical speed readout, right of panel
  roundRect(ctx, panelX + panelW + 8 * u, panelY + 12 * u, 132 * u, 62 * u, 10 * u);
  ctx.fillStyle = 'rgba(10,20,36,0.62)'; ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fd8f0';
  ctx.font = `bold ${12 * u}px Arial`;
  ctx.fillText('VERT SPEED', panelX + panelW + 16 * u, panelY + 30 * u);
  ctx.fillStyle = s.vspeed < -8 ? '#ff6b4a' : '#ffffff';
  ctx.font = `bold ${20 * u}px Arial`;
  const fpm = Math.round(s.vspeed * 196.85 / 50) * 50;
  ctx.fillText(`${fpm > 0 ? '+' : ''}${fpm} fpm`, panelX + panelW + 16 * u, panelY + 56 * u);

  // message + warning
  if (s.messageT > 0 && s.message) {
    ctx.textAlign = 'center';
    ctx.font = `bold ${24 * u}px Arial`;
    ctx.fillStyle = 'rgba(8,16,28,0.55)';
    const wdt = ctx.measureText(s.message).width + 44 * u;
    roundRect(ctx, W / 2 - wdt / 2, 104 * u, wdt, 42 * u, 12 * u); ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(s.message, W / 2, 126 * u);
  }
  if (s.warning && Math.sin(s.time * 9) > -0.2) {
    ctx.textAlign = 'center';
    roundRect(ctx, W / 2 - 110 * u, H * 0.3, 220 * u, 44 * u, 10 * u);
    ctx.fillStyle = 'rgba(180,30,20,0.85)'; ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${26 * u}px Arial`;
    ctx.fillText(`⚠ ${s.warning}`, W / 2, H * 0.3 + 23 * u);
  }
}
