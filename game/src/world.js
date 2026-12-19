// Kestrel Bay: a hand-shaped island world, all procedural, no assets.
// Coordinates: x east, z south, y up (metres). Heading 0 = north (-z), 90 = east (+x).

export const RUNWAY = { x: 720, z: -1500, length: 980, width: 78, elev: 22, heading: 0 };
export const LIGHTHOUSE = { x: -1750, z: -2350 };

// Eight sky rings form a circuit of the island, then the runway is home.
export const RINGS = [
  { x: -420, y: 300, z: 1750, r: 95 },
  { x: -1650, y: 360, z: 650, r: 90 },
  { x: -1950, y: 300, z: -950, r: 90 },
  { x: -1050, y: 430, z: -2350, r: 85 },
  { x: 250, y: 380, z: -2750, r: 85 },
  { x: 1500, y: 320, z: -1900, r: 90 },
  { x: 1850, y: 280, z: -350, r: 90 },
  { x: 1240, y: 255, z: 760, r: 95 },
];
// Each ring faces the incoming leg of the course (normal = direction of
// travel through it, from the previous ring or the start point).
for (let i = 0; i < RINGS.length; i++) {
  const a = RINGS[i];
  const b = i > 0 ? RINGS[i - 1] : { x: 250, y: 330, z: 2950 };
  const dx = a.x - b.x, dz = a.z - b.z, len = Math.hypot(dx, dz) || 1;
  a.nx = dx / len; a.nz = dz / len;
  a.heading = Math.atan2(dx, -dz);
}

function gauss(x, z, cx, cz, rx, rz, h) {
  const dx = (x - cx) / rx, dz = (z - cz) / rz;
  return h * Math.exp(-(dx * dx + dz * dz));
}

function rawHeight(x, z) {
  let h = -26;
  h += gauss(x, z, -250, 150, 2350, 3300, 205);   // main island massif
  h += gauss(x, z, -850, -1150, 1050, 1250, 185); // northern peak
  h += gauss(x, z, 350, 1250, 1150, 1050, 125);   // southern hills
  h += gauss(x, z, 3100, -2600, 1200, 900, 115);  // sister isle, north-east
  h += gauss(x, z, -3400, 1900, 900, 800, 78);   // islet, south-west
  h += 26 * Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6);
  h += 13 * Math.sin(x * 0.0042) * Math.sin(z * 0.0037 + 2.1);
  h += 5 * Math.sin(x * 0.013 + z * 0.009);
  return h;
}

// Terrain height, flattened around the airfield so the runway sits on a plateau.
export function terrainHeight(x, z) {
  let h = rawHeight(x, z);
  const dx = Math.abs(x - RUNWAY.x) / 430;
  const dz = Math.abs(z - RUNWAY.z) / 900;
  const d = Math.max(dx, dz);
  if (d < 1.6) {
    const t = Math.min(1, Math.max(0, (d - 0.55) / 1.05));
    const s = t * t * (3 - 2 * t);
    h = RUNWAY.elev * (1 - s) + h * s;
  }
  // Carve a gentle approach/departure corridor along the extended centreline
  // so final approach to runway 36 is a glide, not a wall of hills.
  const lat = Math.abs(x - RUNWAY.x);
  if (lat < 520 && z > RUNWAY.z - 1750 && z < RUNWAY.z + 2600) {
    const beyond = z - (RUNWAY.z + RUNWAY.length / 2); // metres south of threshold
    const profile = RUNWAY.elev + Math.max(0, beyond) * 0.042 + Math.max(0, -beyond - RUNWAY.length) * 0.05;
    const latT = Math.min(1, Math.max(0, (lat - 150) / 370));
    const s2 = latT * latT * (3 - 2 * latT);
    h = Math.min(h, profile * (1 - s2) + h * s2);
  }
  return h;
}

export const seaLevel = 0;

// Deterministic scatter: pine trees on the green slopes, a harbour village by
// the airfield, hangars and a tower. Seeded hash so every run is identical.
function hash(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export const TREES = [];
for (let i = 0; i < 2600; i++) {
  const x = -3600 + hash(i * 3 + 1) * 7200;
  const z = -4200 + hash(i * 3 + 2) * 8400;
  const h = terrainHeight(x, z);
  if (h < 14 || h > 175) continue;
  if (Math.abs(x - RUNWAY.x) < 260 && Math.abs(z - RUNWAY.z) < 700) continue;
  TREES.push({ x, z, y: h, s: 13 + hash(i * 7) * 15, tone: hash(i * 11) });
}

export const HOUSES = [];
for (let i = 0; i < 90; i++) {
  const x = RUNWAY.x + 240 + hash(i * 5 + 40) * 620;
  const z = RUNWAY.z - 620 + hash(i * 5 + 41) * 1240;
  const h = terrainHeight(x, z);
  if (h < 6) continue;
  HOUSES.push({ x, z, y: h, w: 26 + hash(i) * 22, d: 22 + hash(i + 9) * 18, hgt: 13 + hash(i + 3) * 15, tone: hash(i + 20), rot: (hash(i + 31) - 0.5) * 0.7 });
}

export const CLOUDS = [];
for (let i = 0; i < 46; i++) {
  CLOUDS.push({
    x: -5200 + hash(i * 13 + 5) * 10400,
    y: 640 + hash(i * 13 + 6) * 420,
    z: -5600 + hash(i * 13 + 7) * 11200,
    s: 260 + hash(i * 13 + 8) * 520,
    tone: hash(i * 13 + 9),
  });
}

export function compass(headingRad) {
  let deg = Math.round(((headingRad * 180) / Math.PI) % 360);
  if (deg < 0) deg += 360;
  return deg;
}
export const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
