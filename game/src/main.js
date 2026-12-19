// Aurora Courier entry point: input, game loop, screens and screenshot staging.

import { createState, resetFlight, step } from './flight.js';
import { RINGS, RUNWAY } from './world.js';
import { draw } from './render.js';
import { initAudio, playEvent, setEngine, toggleMute } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const endcard = document.getElementById('endcard');
const pausedEl = document.getElementById('paused');

const state = createState();
const keys = new Set();
const input = {
  pitch: 0, roll: 0, yaw: 0,
  throttleUp: false, throttleDown: false, brake: false,
  mouseActive: false, mouseX: 0, mouseY: 0,
};
let endShown = false;

function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

function start() {
  initAudio();
  playEvent('click');
  resetFlight(state);
  endShown = false;
  overlay.style.display = 'none';
  endcard.hidden = true;
}
document.getElementById('start').addEventListener('click', start);
document.getElementById('again').addEventListener('click', start);

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Enter' && state.mode !== 'flying' && state.mode !== 'paused') start();
  if (state.mode === 'flying' || state.mode === 'paused') {
    if (e.code === 'KeyP') {
      state.mode = state.mode === 'paused' ? 'flying' : 'paused';
      pausedEl.hidden = state.mode !== 'paused';
    }
    if (e.code === 'KeyC') state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    if (e.code === 'KeyF') state.flaps = !state.flaps;
    if (e.code === 'KeyG') state.gear = !state.gear;
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'KeyR') start();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('mousemove', (e) => {
  input.mouseActive = true;
  input.mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
  input.mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
  if (Math.abs(input.mouseX) < 0.09) input.mouseX = 0;
  if (Math.abs(input.mouseY) < 0.09) input.mouseY = 0;
});
window.addEventListener('mousedown', () => initAudio());

function readInput() {
  input.pitch = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  input.roll = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  input.yaw = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  input.throttleUp = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal');
  input.throttleDown = keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus');
  input.brake = keys.has('Space');
  if (input.pitch || input.roll) input.mouseActive = false;
}

function showEnd() {
  endShown = true;
  const won = state.mode === 'won';
  document.getElementById('endkicker').textContent = won ? 'MAIL DELIVERED · RUNWAY 36' : 'THE RUN ENDS EARLY';
  document.getElementById('endtitle').textContent = won ? 'Delivered!' : 'Down in the bay';
  document.getElementById('endtext').textContent = won
    ? `You threaded ${state.ringsHit} of ${RINGS.length} rings and put her down at ${Math.round(state.landed.speed * 1.944)} knots, sinking ${Math.abs(Math.round(state.landed.vspeed * 197))} feet a minute. The harbour lights are on and the mail is home.`
    : `${state.crashReason || ''} The courier is fished out, the mail is soggy, and Kestrel Bay offers a rematch.`;
  const mins = Math.floor(state.time / 60), secs = String(Math.floor(state.time % 60)).padStart(2, '0');
  document.getElementById('endstats').innerHTML =
    `<div><b>${state.score}</b><span>SCORE</span></div>` +
    `<div><b>${state.ringsHit}/${RINGS.length}</b><span>RINGS</span></div>` +
    `<div><b>${mins}:${secs}</b><span>TIME</span></div>` +
    `<div><b>${won ? `+${state.landed.timeBonus + state.landed.smooth}` : '—'}</b><span>LANDING BONUS</span></div>`;
  endcard.hidden = false;
}

// --- screenshot staging: real game state, rendered by the real renderer ---
function stageShot(name) {
  overlay.style.display = 'none';
  state.mode = 'flying';
  const before = (ring, dist, yOff = 0) => {
    state.x = ring.x - ring.nx * dist;
    state.z = ring.z - ring.nz * dist;
    state.y = ring.y + yOff;
    state.heading = ring.heading;
  };
  if (name === 'cover') {
    before(RINGS[0], 720, -22);
    state.roll = -0.16; state.pitch = 0.03; state.speed = 74; state.throttle = 0.8;
    state.ring = 0; state.score = 0; state.time = 14;
    state.message = 'Thread the gold ring — dead centre scores most';
  } else if (name === 'ring') {
    before(RINGS[2], 430, 10);
    state.roll = 0.44; state.pitch = 0.05; state.speed = 82; state.throttle = 0.86;
    state.ring = 2; state.ringsHit = 2; state.score = 1780; state.time = 97;
    state.message = 'Ring 2 clear  +920';
  } else if (name === 'runway') {
    state.x = RUNWAY.x + 330; state.z = RUNWAY.z + 1420; state.y = 168;
    state.heading = -0.1; state.roll = -0.34; state.pitch = -0.03;
    state.speed = 47; state.throttle = 0.34; state.flaps = true; state.gear = true;
    state.ring = RINGS.length; state.ringsHit = 7; state.score = 7240; state.time = 264;
    state.message = 'Turning final for runway 36 — flaps and gear down';
  } else if (name === 'cockpit') {
    before(RINGS[5], 500, 4);
    state.camera = 'cockpit';
    state.roll = -0.24; state.pitch = 0.02; state.speed = 78; state.throttle = 0.82;
    state.ring = 5; state.ringsHit = 5; state.score = 4630; state.time = 176;
    state.message = 'Dead centre! +940';
  }
  state.messageT = 99;
  state.vspeed = state.pitch * state.speed;
  // a short wingtip trail behind the plane
  state.trail = [];
  for (let i = 26; i >= 0; i--) {
    state.trail.push({
      x: state.x - Math.sin(state.heading) * i * 9,
      y: state.y - i * 0.35,
      z: state.z + Math.cos(state.heading) * i * 9,
      a: 0.5,
    });
  }
  draw(ctx, canvas.width, canvas.height, state);
  window.__shotReady = true;
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  stageShot(shot);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    readInput();
    const sub = 2;
    for (let i = 0; i < sub; i++) step(state, input, dt / sub);
    if (state.event) { playEvent(state.event); state.event = null; }
    setEngine(state.throttle, state.mode === 'flying');
    ctx.save();
    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * state.shake * 7, (Math.random() - 0.5) * state.shake * 7);
    }
    draw(ctx, canvas.width, canvas.height, state);
    ctx.restore();
    if ((state.mode === 'won' || state.mode === 'crashed') && !endShown) showEnd();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
