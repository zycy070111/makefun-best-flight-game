// Flight model: a forgiving little courier plane. Arcade physics with real
// ingredients — throttle/speed energy trade, banked turns, stall, flaps,
// gear drag, ground effect and a landing judgement.

import { RINGS, RUNWAY, terrainHeight } from './world.js';

export function createState() {
  return {
    mode: 'title', // title | flying | paused | won | crashed
    camera: 'chase', // chase | cockpit
    x: 250, y: 330, z: 2950,
    heading: Math.atan2(RINGS[0].x - 250, -(RINGS[0].z - 2950)),
    pitch: 0.02, roll: 0,
    speed: 68, throttle: 0.72, vspeed: 0,
    flaps: false, gear: false,
    ring: 0, ringsHit: 0, ringsMissed: 0, score: 0,
    time: 0, message: '', messageT: 0, warning: '',
    shake: 0, prop: 0, landed: null, prevRingSide: null,
    trail: [],
  };
}

export function resetFlight(s) {
  const fresh = createState();
  Object.assign(s, fresh, { mode: 'flying' });
  s.message = 'Fly through the gold ring!';
  s.messageT = 4;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function step(s, input, dt) {
  s.prop += dt * (14 + s.throttle * 46);
  if (s.messageT > 0) s.messageT -= dt;
  if (s.mode === 'title') {
    // Gentle autopilot circuit behind the title screen.
    s.heading += dt * 0.055;
    s.roll += ((-0.32) - s.roll) * dt * 1.5;
    s.pitch += (0.015 - s.pitch) * dt;
    s.x += Math.sin(s.heading) * s.speed * dt;
    s.z += -Math.cos(s.heading) * s.speed * dt;
    s.y += Math.sin(s.time * 0.25) * dt * 4;
    s.time += dt;
    return;
  }
  if (s.mode !== 'flying') return;
  s.time += dt;

  // --- controls -----------------------------------------------------------
  if (input.throttleUp) s.throttle = clamp(s.throttle + dt * 0.55, 0, 1);
  if (input.throttleDown) s.throttle = clamp(s.throttle - dt * 0.55, 0, 1);

  const authority = clamp(s.speed / 55, 0.25, 1.15);
  let pitchIn = input.pitch; // -1 nose down .. +1 nose up
  let rollIn = input.roll;
  if (input.mouseActive) {
    pitchIn = clamp(-input.mouseY * 1.5, -1, 1);
    rollIn = clamp(input.mouseX * 1.7, -1, 1);
  }
  s.pitch = clamp(s.pitch + pitchIn * dt * 0.85 * authority, -0.62, 0.58);
  if (!input.pitch && !input.mouseActive) s.pitch += (0.01 - s.pitch) * dt * 0.55;
  const targetRoll = rollIn * 1.05;
  s.roll += (targetRoll - s.roll) * Math.min(1, dt * 3.2);

  // Banked turn + rudder.
  s.heading += (Math.tan(s.roll) * 9.81 / Math.max(28, s.speed)) * dt * 2.1;
  s.heading += input.yaw * dt * 0.35 * authority;

  // --- energy -------------------------------------------------------------
  const stallSpeed = s.flaps ? 30 : 40;
  const drag = 0.16 + (s.gear ? 0.05 : 0) + (s.flaps ? 0.045 : 0) + Math.abs(s.roll) * 0.03;
  const thrust = s.throttle * 26;
  s.speed += (thrust - drag * s.speed - Math.sin(s.pitch) * 21) * dt;
  if (input.brake) s.speed -= dt * 14;
  s.speed = clamp(s.speed, 16, 118);

  const stalled = s.speed < stallSpeed;
  const liftPitch = stalled ? -0.34 : s.pitch;
  if (stalled) s.pitch += (-0.3 - s.pitch) * dt * 1.6;

  const ground = Math.max(0, terrainHeight(s.x, s.z));
  const agl = s.y - ground;
  const groundEffect = agl < 26 ? (26 - agl) / 26 : 0;

  const prevX = s.x, prevY = s.y, prevZ = s.z;
  s.vspeed = Math.sin(liftPitch) * s.speed + groundEffect * 1.6 - (stalled ? 4.5 : 0);
  s.x += Math.sin(s.heading) * Math.cos(s.pitch) * s.speed * dt;
  s.z += -Math.cos(s.heading) * Math.cos(s.pitch) * s.speed * dt;
  s.y += s.vspeed * dt;
  s.y = Math.min(s.y, 1450);
  s.shake = stalled ? Math.min(1, s.shake + dt * 3) : Math.max(0, s.shake - dt * 2.5);

  // Wingtip trails at high bank / low altitude.
  s.trail.push({ x: s.x, y: s.y, z: s.z, a: Math.abs(s.roll) > 0.45 || agl < 45 ? 0.55 : 0 });
  if (s.trail.length > 90) s.trail.shift();

  // --- warnings -----------------------------------------------------------
  s.warning = '';
  if (stalled) s.warning = 'STALL';
  else if (agl < 70 && s.vspeed < -9) s.warning = 'SINK RATE';
  else if (agl < 55 && s.ring < RINGS.length) s.warning = 'TERRAIN';
  else if (s.ring >= RINGS.length && !s.gear && Math.hypot(RUNWAY.x - s.x, RUNWAY.z - s.z) < 1700) s.warning = 'GEAR';

  // --- rings --------------------------------------------------------------
  if (s.ring < RINGS.length) {
    const r = RINGS[s.ring];
    const side = (s.x - r.x) * r.nx + (s.z - r.z) * r.nz;
    if (s.prevRingSide !== null && s.prevRingSide < 0 && side >= 0) {
      const t = -s.prevRingSide / (side - s.prevRingSide || 1);
      const cx = prevX + (s.x - prevX) * t, cy = prevY + (s.y - prevY) * t, cz = prevZ + (s.z - prevZ) * t;
      const off = Math.hypot(cx - r.x, cy - r.y, cz - r.z);
      if (off < r.r) {
        const centre = 1 - off / r.r;
        const gained = 400 + Math.round(600 * centre);
        s.ringsHit += 1;
        s.score += gained;
        s.message = centre > 0.72 ? `Dead centre! +${gained}` : `Ring ${s.ring + 1} clear  +${gained}`;
        s.event = 'ring';
      } else {
        s.ringsMissed += 1;
        s.message = `Missed ring ${s.ring + 1} — on to the next`;
        s.event = 'miss';
      }
      s.messageT = 3.2;
      s.ring += 1;
      s.prevRingSide = null;
      if (s.ring >= RINGS.length) {
        s.message = 'All rings done — final gate, then runway 36 at ~90 kt, flaps + gear';
        s.messageT = 5;
      }
    } else {
      s.prevRingSide = side;
    }
  }

  // --- ground contact -----------------------------------------------------
  const g2 = Math.max(0, terrainHeight(s.x, s.z));
  if (s.y <= g2 + 3.2) {
    const onRunway =
      Math.abs(s.x - RUNWAY.x) < RUNWAY.width / 2 &&
      Math.abs(s.z - RUNWAY.z) < RUNWAY.length / 2;
    let hdgErr = Math.abs(((s.heading * 180) / Math.PI) % 360);
    if (hdgErr > 180) hdgErr = 360 - hdgErr;
    const gentle = s.vspeed > -7.5 && Math.abs(s.roll) < 0.22;
    if (onRunway && s.ring >= RINGS.length && gentle && hdgErr < 22 && s.speed < 78) {
      const timeBonus = Math.max(0, Math.round(2400 - s.time * 9));
      const smooth = Math.round(500 * clamp(1 + s.vspeed / 7.5, 0, 1));
      s.score += 1000 + timeBonus + smooth;
      s.landed = { timeBonus, smooth, speed: s.speed, vspeed: s.vspeed };
      s.mode = 'won';
      s.event = 'win';
    } else if (onRunway && s.ring < RINGS.length && gentle && s.speed < 78) {
      // Touch-and-go before finishing the course: bounce back into the air.
      s.y = g2 + 4; s.pitch = Math.max(s.pitch, 0.1); s.speed = Math.max(s.speed, 52);
      s.message = 'Touch-and-go! Finish the rings first';
      s.messageT = 3;
    } else {
      s.mode = 'crashed';
      s.event = 'crash';
      s.crashReason =
        g2 <= 0.5 ? 'You ditched in Kestrel Bay.' :
        onRunway && s.speed >= 78 ? 'Too fast — you ran out of runway.' :
        onRunway && hdgErr >= 22 ? 'You landed across the runway, not along it.' :
        !gentle ? 'You came down too hard and the gear folded.' :
        'You flew into the island.';
    }
  }
}

export function nextTarget(s) {
  if (s.ring < RINGS.length) {
    const r = RINGS[s.ring];
    return { x: r.x, y: r.y, z: r.z, label: `RING ${s.ring + 1}`, dist: Math.hypot(r.x - s.x, r.y - s.y, r.z - s.z) };
  }
  // Guide the player around to a final-approach gate south of the field
  // first; once lined up in the corridor, point at the threshold itself.
  const thresholdZ = RUNWAY.z + RUNWAY.length / 2;
  const linedUp = s.z > thresholdZ - 60 && Math.abs(s.x - RUNWAY.x) < 210;
  if (!linedUp) {
    const gate = { x: RUNWAY.x, y: 150, z: RUNWAY.z + 1980 };
    return { ...gate, label: 'FINAL GATE', dist: Math.hypot(gate.x - s.x, gate.y - s.y, gate.z - s.z) };
  }
  return {
    x: RUNWAY.x, y: RUNWAY.elev + 30, z: thresholdZ,
    label: 'RUNWAY 36',
    dist: Math.hypot(RUNWAY.x - s.x, thresholdZ - s.z),
  };
}
