// Capture the four entry screenshots as real browser renders of the game.
// This environment's Chromium has no network and is launched through a sandbox
// wrapper, so we drive it over the DevTools protocol pipe (--remote-debugging-pipe,
// fds 3/4) and load the game from file:// with file access allowed for its modules.
// Each shot stages a real position through the engine via ?shot= (see game/src/main.js),
// waits for window.__shotReady, then Page.captureScreenshot at 1280x720 as JPEG.
//
// Usage: node tools/capture-shots.mjs

import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const profile = join(root, '.chrome-profile');
mkdirSync(profile, { recursive: true });
// The sandbox only exposes the profile directory to Chromium, so stage an exact
// copy of game/ inside it and load that; the rendered code is byte-identical.
const stagedGame = join(profile, 'game-shot');
rmSync(stagedGame, { recursive: true, force: true });
cpSync(join(root, 'game'), stagedGame, { recursive: true });
mkdirSync(join(root, 'screenshots'), { recursive: true });

const SHOTS = [
  ['1-cover.jpg', 'cover'],
  ['2-ring.jpg', 'ring'],
  ['3-runway.jpg', 'runway'],
  ['4-cockpit.jpg', 'cockpit'],
];

const chrome = spawn('/opt/hatch/bin/hatch-chromium-sandbox', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--allow-file-access-from-files',
  `--user-data-dir=${profile}`,
  '--remote-debugging-pipe',
  '--window-size=1280,720',
  'about:blank',
], {
  env: { ...process.env, PATH: `/opt/meta-chromium:${process.env.PATH}` },
  stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'],
});
chrome.stderr.on('data', () => {}); // dbus/fontconfig noise

let nextId = 1;
const pending = new Map();
let buffer = '';
chrome.stdio[4].setEncoding('utf8');
chrome.stdio[4].on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\0')) !== -1) {
    const raw = buffer.slice(0, idx);
    buffer = buffer.slice(idx + 1);
    if (!raw.trim()) continue;
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  }
});

function send(method, params = {}, sessionId) {
  const id = nextId++;
  const msg = { id, method, params };
  if (sessionId) msg.sessionId = sessionId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    chrome.stdio[3].write(`${JSON.stringify(msg)}\0`);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  }, sessionId);

  for (const [file, shot] of SHOTS) {
    const url = `file://${join(stagedGame, 'index.html')}?shot=${shot}&seed=7`;
    await send('Page.navigate', { url }, sessionId);
    let ready = false;
    for (let i = 0; i < 60 && !ready; i += 1) {
      await sleep(200);
      const res = await send('Runtime.evaluate', {
        expression: 'window.__shotReady === true', returnByValue: true,
      }, sessionId);
      ready = res?.result?.value === true;
    }
    if (!ready) {
      const diag = await send('Runtime.evaluate', {
        expression: 'JSON.stringify({href: location.href, ready: document.readyState, title: document.title, text: document.body ? document.body.innerText.slice(0, 300) : null})',
        returnByValue: true,
      }, sessionId).catch((e) => ({ result: { value: String(e) } }));
      throw new Error(`shot ${shot} never became ready: ${diag?.result?.value}`);
    }
    await sleep(250);
    const { data } = await send('Page.captureScreenshot', {
      format: 'jpeg', quality: 86, captureBeyondViewport: false,
    }, sessionId);
    const bytes = Buffer.from(data, 'base64');
    writeFileSync(join(root, 'screenshots', file), bytes);
    console.log(`${file}: ${bytes.length} bytes`);
  }
  await send('Browser.close').catch(() => {});
}

main()
  .then(() => { chrome.kill(); process.exit(0); })
  .catch((err) => { console.error(err); chrome.kill(); process.exit(1); });
