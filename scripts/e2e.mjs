// Real two-browser end-to-end test.
//
// By default this script starts its own multiplayer server (with the test-only
// tower weakening hook enabled) and Vite dev server on free local ports, then
// drives two isolated browser contexts through a full private match:
//   - invite link -> lobby -> Sudden Death Triple Draft -> synchronized battle
//   - deploy troops -> verify shared units, timer and elixir
//   - finish the match through the real UI -> result screens -> rematch -> new draft
//   - then create a new room, join by code, build Classic decks, and verify
//     shared troops and non-lethal tower damage.
//
// Set E2E_BASE_URL to test an already running site (its server must have
// E2E_TEST_HOOKS=true and the Vite proxy or CORS must allow /api).
//
// Usage: npm run test:e2e

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS = process.env.E2E_ARTIFACTS || path.join(ROOT, 'test-results', 'e2e');
mkdirSync(ARTIFACTS, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (condition, message) => {
  if (!condition) throw new Error(message);
};

function step(title) {
  console.log(`\n▶ ${title}`);
}
function pass(note) {
  console.log(`  ✓ ${note}`);
}

async function waitFor(fn, label, { timeout = 15000, interval = 80 } = {}) {
  const start = Date.now();
  let lastError;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (e) {
      lastError = e;
    }
    if (Date.now() - start > timeout) {
      throw new Error(`Timed out after ${timeout}ms waiting for: ${label}${lastError ? ` (${lastError.message})` : ''}`);
    }
    await sleep(interval);
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitHttp(url, label, timeout = 30000) {
  const start = Date.now();
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label} at ${url}`);
    await sleep(150);
  }
}

const children = [];
function startChild(label, args, env) {
  const child = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.output = '';
  const capture = (chunk) => {
    child.output += chunk.toString();
    if (child.output.length > 8000) child.output = child.output.slice(-8000);
  };
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  child.on('exit', (code) => {
    if (code && code !== 0) console.error(`[${label}] exited with code ${code}`);
  });
  children.push(child);
  return child;
}

function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  try {
    child.kill();
  } catch {
    // already gone
  }
}

async function startStack() {
  if (process.env.E2E_BASE_URL) {
    return { baseURL: process.env.E2E_BASE_URL.replace(/\/$/, ''), external: true };
  }
  const apiPort = Number(process.env.E2E_SERVER_PORT) || (await freePort());
  const uiPort = Number(process.env.E2E_CLIENT_PORT) || (await freePort());
  console.log(`Starting test stack: game server :${apiPort}, web client :${uiPort}`);
  startChild('server', [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), 'server/index.ts'], {
    GAME_SERVER_PORT: String(apiPort),
    E2E_TEST_HOOKS: 'true',
    DISCONNECT_GRACE_MS: '2500',
    NODE_ENV: 'development',
  });
  startChild('client', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1'], {
    VITE_PORT: String(uiPort),
    VITE_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
  });
  await waitHttp(`http://127.0.0.1:${apiPort}/health`, 'multiplayer server');
  const baseURL = `http://127.0.0.1:${uiPort}`;
  await waitHttp(baseURL, 'web client');
  return { baseURL, external: false };
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ];
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) throw new Error('No Chrome or Edge browser found. Set CHROME_PATH to a Chromium executable.');
  return found;
}

// ───────────────────────── Page helpers ─────────────────────────

const SEL = {
  name: '#battle-name',
  createBtn: /Create Private Room/i,
  joinCodeMenuBtn: /Join with Code/i,
  joinBattleBtn: /Join Battle/i,
  roomCode: '[data-testid="room-code"]',
  ready: '[data-testid="ready-button"]',
  draft: '[data-testid="draft-screen"]',
  draftMeta: '[data-testid="draft-meta"]',
  battle: '[data-testid="battle-screen"]',
  timer: '[data-testid="timer"] strong',
  elixir: '[data-testid="elixir-panel"]',
  hand: '[data-testid="hand"]',
  arena: '[data-testid="arena"]',
  result: '[data-testid="result-overlay"]',
  rematch: '[data-testid="rematch-button"]',
  deckDock: '[data-testid="deck-dock"]',
  confirmDeck: '[data-testid="confirm-deck"]',
};

function watchPage(page, label, errors) {
  page.on('pageerror', (err) => errors.push(`[${label}] page error: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[${label}] console error: ${msg.text()}`);
  });
}

async function shot(page, name, fullPage = false) {
  await page.screenshot({ path: path.join(ARTIFACTS, `${name}.png`), fullPage });
}

async function text(page, selector) {
  return (await page.locator(selector).first().innerText()).trim();
}

async function readCode(page) {
  return (await page.locator(SEL.roomCode).first().innerText()).trim();
}

async function openMenu(page, baseURL) {
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await page.locator(SEL.name).waitFor({ state: 'visible' });
  await page.locator('.conn-pill.online').waitFor({ state: 'visible', timeout: 15000 });
}

async function readyUp(pageA, pageB) {
  await pageA.locator(SEL.ready).click();
  await pageB.locator(SEL.ready).click();
}

async function waitLobby(page) {
  await page.locator(SEL.ready).waitFor({ state: 'visible', timeout: 15000 });
}

async function selectMode(page, mode) {
  await page.locator(`[data-testid="mode-${mode}"]`).click();
  const selected = await waitFor(
    async () => (await page.locator(`[data-testid="mode-${mode}"]`).getAttribute('aria-selected')) === 'true',
    `mode ${mode} selected`,
  );
  return selected;
}

async function waitMode(page, mode) {
  await waitFor(
    async () => (await page.locator(`[data-testid="mode-${mode}"]`).getAttribute('aria-selected')) === 'true',
    `mode ${mode} synced`,
  );
}

async function draftMeta(page) {
  return page.locator(SEL.draftMeta).evaluate((el) => ({ ...el.dataset }));
}

async function waitDraftRound(pageA, pageB, round) {
  await waitFor(async () => {
    const [a, b] = [await draftMeta(pageA), await draftMeta(pageB)];
    return a.round === String(round) && b.round === String(round);
  }, `draft round ${round + 1} on both clients`);
}

async function getHand(page) {
  return page.locator(`${SEL.hand} [data-testid^="hand-card-"]`).evaluateAll((els) =>
    els.map((el) => {
      const costText = el.querySelector('.elixir-cost')?.textContent ?? '';
      return {
        index: Number((el.getAttribute('data-testid') ?? '').split('-').pop()),
        id: el.getAttribute('data-card-id') ?? '',
        cost: Number(costText) || 99,
        classes: el.className,
      };
    }),
  );
}

async function handIds(page) {
  await waitFor(async () => (await page.locator(`${SEL.hand} [data-testid^="hand-card-"]`).count()) === 4, 'four hand cards');
  return (await getHand(page)).map((c) => c.id);
}

async function getElixir(page) {
  return Number(await page.locator(SEL.elixir).getAttribute('data-elixir'));
}

async function getTimer(page) {
  const raw = await text(page, SEL.timer);
  const [m, s] = raw.split(':').map(Number);
  return m * 60 + s;
}

async function clickArena(page, x, y) {
  const arena = page.locator(SEL.arena);
  await arena.scrollIntoViewIfNeeded();
  const box = await arena.boundingBox();
  check(box && box.width > 0 && box.height > 0, 'Arena has no size');
  await arena.click({ position: { x: (x / 18) * box.width, y: (y / 32) * box.height } });
}

async function unitIds(page) {
  return page.locator('[data-testid^="unit-"]').evaluateAll((els) =>
    els.map((el) => `${el.getAttribute('data-testid')}:${el.getAttribute('data-card-id')}:${el.getAttribute('data-team')}`).sort(),
  );
}

async function towerHp(page, id) {
  const loc = page.locator(`[data-testid="tower-${id}"]`);
  return Number(await loc.getAttribute('data-hp'));
}

function safePoint(team, n) {
  const xs = [9, 6.2, 11.8, 4.6, 13.4, 7.5, 10.5, 5.4, 12.6, 8.2];
  const ys = team === 0 ? [21.1, 20.2, 22.4, 19.3, 18.9] : [10.9, 11.8, 9.6, 12.7, 13.1];
  return { x: xs[n % xs.length], y: ys[Math.floor(n / xs.length) % ys.length] };
}

async function clearToasts(page) {
  const closeButtons = page.locator('.toast-close');
  const count = await closeButtons.count();
  for (let i = 0; i < count; i++) await closeButtons.nth(i).click({ timeout: 1000 }).catch(() => {});
}

/** Select a hand card, click the arena, and report whether the server accepted it. */
async function playCard(page, index, x, y) {
  if (await page.locator(SEL.result).count()) return { ok: false, ended: true };
  await page.locator(`[data-testid="hand-card-${index}"]`).click();
  const placing = await waitFor(async () => page.locator(`${SEL.arena}.placing`).count(), 'card selected for placement', { timeout: 2500 }).then(
    () => true,
    () => false,
  );
  if (!placing) {
    if (await page.locator(SEL.result).count()) return { ok: false, ended: true };
    return { ok: false, error: 'card did not enter placement mode' };
  }
  await clickArena(page, x, y);
  await sleep(320);
  if (await page.locator(SEL.result).count()) return { ok: true, ended: true };
  const error = page.locator('.toast.error');
  if (await error.count()) {
    const message = (await error.first().innerText()).trim();
    await clearToasts(page);
    return { ok: false, error: message };
  }
  return { ok: true };
}

const NO_DIRECT_TOWER_SPELLS = new Set(['the_log', 'graveyard']);

/**
 * Play affordable cards on both sides to cycle hands until one player holds an
 * affordable spell that can finish a weakened tower.
 */
async function findFinisher(ctx, maxMs = 40000) {
  const start = Date.now();
  let attempts = 0;
  while (Date.now() - start < maxMs) {
    if ((await ctx.A.page.locator(SEL.result).count()) || (await ctx.B.page.locator(SEL.result).count())) {
      return { over: true };
    }
    // Prefer the host's finishing spell first (the opponent's towers are the weakened ones).
    for (const side of [ctx.A, ctx.B]) {
      const hand = await getHand(side.page);
      const elixir = Math.floor((await getElixir(side.page)) + 1e-9);
      const finisher = hand.find((c) => c.classes.includes('type-spell') && !NO_DIRECT_TOWER_SPELLS.has(c.id) && c.cost <= elixir);
      if (finisher) return { over: false, side, card: finisher };
    }
    let acted = false;
    for (const side of [ctx.A, ctx.B]) {
      const hand = await getHand(side.page);
      const elixir = Math.floor((await getElixir(side.page)) + 1e-9);
      const affordable = hand.filter((c) => c.cost <= elixir);
      if (!affordable.length) continue;
      affordable.sort((a, b) => a.cost - b.cost);
      const pick = affordable[0];
      const pt = safePoint(side.team, attempts++);
      const result = await playCard(side.page, pick.index, pt.x, pt.y);
      if (result.ended) return { over: true };
      if (result.ok) {
        acted = true;
        break;
      }
    }
    await sleep(acted ? 180 : 250);
  }
  if ((await ctx.A.page.locator(SEL.result).count()) || (await ctx.B.page.locator(SEL.result).count())) return { over: true };
  throw new Error('Could not draw an affordable finishing spell or finish with troops in time.');
}

async function weakenTowers(baseURL, code, team, hp = 1) {
  const res = await fetch(`${baseURL}/api/test/weaken-team`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, team, hp }),
  });
  const body = await res.json().catch(() => ({}));
  check(res.ok && body.ok, `weaken-team hook failed: HTTP ${res.status} ${JSON.stringify(body)}`);
}

// ───────────────────────── Match 1: Sudden Death Triple Draft ─────────────────────────

async function matchOne(baseURL, ctx) {
  const { A, B } = ctx;
  step('Match 1 — create a private room as host (Alice)');
  await openMenu(A.page, baseURL);
  await shot(A.page, '01-main-menu', true);
  await A.page.locator(SEL.name).fill('Alice');
  await A.page.getByRole('button', { name: SEL.createBtn }).click();
  await A.page.locator(SEL.roomCode).waitFor({ state: 'visible', timeout: 10000 });
  const code = await readCode(A.page);
  check(/^[A-Z2-9]{5}$/.test(code), `Room code has an unexpected format: ${code}`);
  pass(`Room ${code} created and lobby opened`);

  step('Match 1 — guest (Bob) joins through the invite link');
  const joinStart = Date.now();
  await B.page.goto(`${baseURL}/?room=${code}`, { waitUntil: 'domcontentloaded' });
  await B.page.locator(SEL.name).waitFor({ state: 'visible' });
  await waitFor(async () => (await B.page.locator('.join-drawer.invited').count()) === 1, 'invite banner shown');
  await B.page.locator(SEL.name).fill('Bob');
  await shot(B.page, '02-invite-join-drawer');
  await B.page.getByRole('button', { name: SEL.joinBattleBtn }).click();
  await B.page.locator(SEL.roomCode).waitFor({ state: 'visible', timeout: 10000 });
  check((await readCode(B.page)) === code, 'Guest lobby shows a different room code');
  await waitFor(async () => (await A.page.locator('.lobby-player').filter({ hasText: 'Bob' }).count()) > 0, 'host sees Bob in the lobby');
  await waitFor(async () => (await B.page.locator('.lobby-player').filter({ hasText: 'Alice' }).count()) > 0, 'guest sees Alice in the lobby');
  pass(`Invite link joined the same room in ${Date.now() - joinStart}ms`);

  step('Match 1 — host selects Sudden Death Draft, both ready up');
  await selectMode(A.page, 'sudden');
  await A.page.locator('[data-testid="mode-sudden"]').waitFor({ state: 'visible' });
  await waitMode(B.page, 'sudden');
  await shot(A.page, '03-lobby-sudden-death');
  await readyUp(A.page, B.page);
  await Promise.all([
    A.page.locator(SEL.draft).waitFor({ state: 'visible', timeout: 10000 }),
    B.page.locator(SEL.draft).waitFor({ state: 'visible', timeout: 10000 }),
  ]);
  const meta0 = await draftMeta(A.page);
  check(meta0.kind === 'triple' && meta0.mode === 'sudden', `Unexpected draft meta: ${JSON.stringify(meta0)}`);
  pass('Both clients entered the Triple Draft for Sudden Death');

  step('Match 1 — synchronized 8-round Triple Draft');
  const picksA = [];
  const picksB = [];
  let hostHasFinisherSpell = false;
  const readOffers = (page) =>
    page.locator('[data-testid="draft-choice"] [data-testid^="triple-offer-"]').evaluateAll((els) =>
      els.map((el) => ({
        id: el.getAttribute('data-card-id') ?? '',
        classes: el.className,
        cost: Number(el.querySelector('.elixir-cost')?.textContent) || 99,
      })),
    );
  for (let round = 0; round < 8; round++) {
    await waitDraftRound(A.page, B.page, round);
    const offersA = await readOffers(A.page);
    const offersB = await readOffers(B.page);
    const idsA = offersA.map((o) => o.id);
    const idsB = offersB.map((o) => o.id);
    check(offersA.length === 3 && offersB.length === 3 && idsA.every(Boolean) && idsB.every(Boolean), `Round ${round + 1} offers are incomplete`);
    const oppSeenByB = await B.page.locator('.opp-offers [data-card-id]').evaluateAll((els) => els.map((el) => el.getAttribute('data-card-id')));
    const oppSeenByA = await A.page.locator('.opp-offers [data-card-id]').evaluateAll((els) => els.map((el) => el.getAttribute('data-card-id')));
    check(JSON.stringify(oppSeenByB) === JSON.stringify(idsA), `Round ${round + 1}: guest does not see host offers`);
    check(JSON.stringify(oppSeenByA) === JSON.stringify(idsB), `Round ${round + 1}: host does not see guest offers`);

    // Host drafts for a fast, reliable finish: take one direct tower spell when
    // offered, otherwise the cheapest troop. Guest takes a varied offer.
    let chosenA = null;
    if (!hostHasFinisherSpell) {
      chosenA = offersA.find((o) => o.classes.includes('type-spell') && !NO_DIRECT_TOWER_SPELLS.has(o.id));
      if (chosenA) hostHasFinisherSpell = true;
    }
    if (!chosenA) {
      const troops = offersA.filter((o) => o.classes.includes('type-troop')).sort((a, b) => a.cost - b.cost);
      chosenA = troops[0] ?? offersA[round % 3];
    }
    const pickA = chosenA.id;
    const pickB = offersB[(round + 1) % 3].id;
    if (round === 0) await shot(A.page, '04-triple-draft-round-1', true);

    await A.page.locator(`[data-testid="triple-offer-${pickA}"]`).click();
    await waitFor(
      async () =>
        (await A.page.locator('.choice-panel.waiting').count()) === 1 &&
        (await B.page.locator('.hidden-pick-overlay').count()) === 1,
      `round ${round + 1}: host lock-in and hidden pick overlay`,
    );
    check((await B.page.locator('.choice-panel.waiting').count()) === 0, 'Guest should still be able to pick after host locks in');

    await B.page.locator(`[data-testid="triple-offer-${pickB}"]`).click();
    picksA.push(pickA);
    picksB.push(pickB);
    if (round < 7) {
      await waitDraftRound(A.page, B.page, round + 1);
      const handAAtRound = await A.page.locator('[data-testid="draft-deck-you"] [data-card-id]').evaluateAll((els) => els.map((el) => el.getAttribute('data-card-id')));
      const handBAtRound = await B.page.locator('[data-testid="draft-deck-you"] [data-card-id]').evaluateAll((els) => els.map((el) => el.getAttribute('data-card-id')));
      check(JSON.stringify(handAAtRound) === JSON.stringify(picksA), `Host deck tray is out of sync after round ${round + 1}`);
      check(JSON.stringify(handBAtRound) === JSON.stringify(picksB), `Guest deck tray is out of sync after round ${round + 1}`);
    }
  }
  pass(`All 8 rounds synchronized. Host picks: ${picksA.join(', ')}. Guest picks: ${picksB.join(', ')}`);

  await Promise.all([
    A.page.locator(SEL.battle).waitFor({ state: 'visible', timeout: 10000 }),
    B.page.locator(SEL.battle).waitFor({ state: 'visible', timeout: 10000 }),
  ]);
  const handA = await handIds(A.page);
  const handB = await handIds(B.page);
  check(JSON.stringify(handA) === JSON.stringify(picksA.slice(0, 4)), `Host hand ${handA} is not the first four drafted cards`);
  check(JSON.stringify(handB) === JSON.stringify(picksB.slice(0, 4)), `Guest hand ${handB} is not the first four drafted cards`);
  pass('Battle started automatically. Both players received their drafted decks and hands.');

  step('Match 1 — both players see the same timer, elixir, and deployed units');
  await sleep(350);
  await shot(A.page, '05-battle-start', false);
  const tA0 = await getTimer(A.page);
  const tB0 = await getTimer(B.page);
  check(Math.abs(tA0 - tB0) <= 1, `Timers differ at battle start: host ${tA0}s, guest ${tB0}s`);
  await sleep(1600);
  const tA1 = await getTimer(A.page);
  const tB1 = await getTimer(B.page);
  check(tA1 < tA0 && tB1 < tB0, `Timers did not count down: host ${tA0}->${tA1}, guest ${tB0}->${tB1}`);
  check(Math.abs(tA1 - tB1) <= 1, `Timers drifted apart: host ${tA1}s, guest ${tB1}s`);
  const eA = await getElixir(A.page);
  const eB = await getElixir(B.page);
  check(Math.abs(eA - eB) < 0.5, `Elixir differs at start: host ${eA}, guest ${eB}`);

  const deployHost = await findCheapestAffordableNonSpell(A.page);
  check(Boolean(deployHost), 'Could not find an affordable troop in the host hand during the first minute');
  const hostElixirBefore = await getElixir(A.page);
  const hosted = await playCard(A.page, deployHost.index, 9, 21);
  const hostElixirAfter = await getElixir(A.page);
  check(hosted.ok, `Host deployment was rejected: ${hosted.error}`);
  check(
    hostElixirAfter >= hostElixirBefore - deployHost.cost - 0.1 && hostElixirAfter <= hostElixirBefore - deployHost.cost + 0.6,
    `Host elixir did not drop by the card cost ${deployHost.cost}: before ${hostElixirBefore.toFixed(2)}, after ${hostElixirAfter.toFixed(2)}`,
  );
  await waitFor(async () => (await A.page.locator(`[data-testid^="unit-"]`).count()) > 0 && (await B.page.locator('[data-testid^="unit-"]').count()) > 0, 'host unit visible on both clients');
  const hostUnitsOnA = await unitIds(A.page);
  const hostUnitsOnB = await unitIds(B.page);
  check(hostUnitsOnA.length > 0 && JSON.stringify(hostUnitsOnA) === JSON.stringify(hostUnitsOnB), `Host unit not synchronized: ${hostUnitsOnA} vs ${hostUnitsOnB}`);

  const deployGuest = await findCheapestAffordableNonSpell(B.page);
  check(Boolean(deployGuest), 'Could not find an affordable troop in the guest hand');
  const guestElixirBefore = await getElixir(B.page);
  const guestPlayed = await playCard(B.page, deployGuest.index, 9, 11);
  const guestElixirAfter = await getElixir(B.page);
  check(guestPlayed.ok, `Guest deployment was rejected: ${guestPlayed.error}`);
  check(
    guestElixirAfter >= guestElixirBefore - deployGuest.cost - 0.1 && guestElixirAfter <= guestElixirBefore - deployGuest.cost + 0.6,
    `Guest elixir did not drop by the card cost ${deployGuest.cost}: before ${guestElixirBefore.toFixed(2)}, after ${guestElixirAfter.toFixed(2)}`,
  );
  await waitFor(async () => (await B.page.locator('[data-testid^="unit-"][data-team="1"]').count()) > 0 && (await A.page.locator('[data-testid^="unit-"][data-team="1"]').count()) > 0, 'guest unit visible on both clients');
  await sleep(350);
  const allOnA = await unitIds(A.page);
  const allOnB = await unitIds(B.page);
  check(JSON.stringify(allOnA) === JSON.stringify(allOnB), `Unit sets differ between clients:\nA=${allOnA.join('|')}\nB=${allOnB.join('|')}`);
  const eAfterA = await getElixir(A.page);
  const eAfterB = await getElixir(B.page);
  // Each page shows that player's own elixir. Both pools started at 5 and regrow
  // at the same rate, so adding back what each player spent must give equal totals.
  const normA = eAfterA + deployHost.cost;
  const normB = eAfterB + deployGuest.cost;
  check(Math.abs(normA - normB) < 0.75, `Spent elixir is inconsistent: host ${eAfterA.toFixed(2)}+${deployHost.cost}, guest ${eAfterB.toFixed(2)}+${deployGuest.cost}`);
  pass(`Both clients show the same units (${allOnA.length}). Elixir drops matched the card costs and regenerated evenly (${normA.toFixed(2)} / ${normB.toFixed(2)}).`);
  await shot(A.page, '06-battle-troops-deployed');

  step('Match 1 — finish the match through the real UI and verify result screens');
  // The test-only hook makes the guest's towers fragile (1 HP) so the match can
  // end quickly through genuine gameplay: either a spell cast at a tower or a
  // troop that reaches and attacks it. Tower damage and victory still come from
  // the authoritative battle engine on the server.
  await weakenTowers(baseURL, code, 1, 1);
  for (const side of [A, B]) {
    await waitFor(async () => (await towerHp(side.page, 't1-king')) === 1, `${side.name} sees the weakened guest King Tower`);
  }
  const finisher = await findFinisher(ctx);
  let finishNote = 'Host troops reached and destroyed a weakened guest tower';
  if (!finisher.over) {
    const finisherSide = finisher.side;
    const enemyTeam = finisherSide.team === 0 ? 1 : 0;
    if (enemyTeam === 0) {
      // Guest drew the finishing spell: make the host's towers fragile too.
      await weakenTowers(baseURL, code, 0, 1);
      for (const side of [A, B]) {
        await waitFor(async () => (await towerHp(side.page, 't0-king')) === 1, `${side.name} sees the weakened host King Tower`);
      }
    }
    const target = finisherSide.team === 0 ? { x: 9, y: 3.6 } : { x: 9, y: 28.4 };
    const handBeforeCast = await getHand(finisherSide.page);
    check((await getElixir(finisherSide.page)) >= finisher.card.cost - 0.05, 'Elixir dropped before the finisher could be cast');
    await finisherSide.page.locator(`[data-testid="hand-card-${finisher.card.index}"]`).click();
    const placing = await waitFor(async () => finisherSide.page.locator(`${SEL.arena}.placing`).count(), 'finisher card selected', { timeout: 3000 }).then(
      () => true,
      () => false,
    );
    if (placing && !(await finisherSide.page.locator(SEL.result).count())) {
      try {
        await clickArena(finisherSide.page, target.x, target.y);
        finishNote = `${finisherSide.name} cast ${finisher.card.id} (hand before: ${handBeforeCast.map((c) => c.id).join(', ')})`;
      } catch (err) {
        if (!(await finisherSide.page.locator(SEL.result).count())) throw err;
      }
    }
  }
  await Promise.all([
    A.page.locator(SEL.result).waitFor({ state: 'visible', timeout: 30000 }),
    B.page.locator(SEL.result).waitFor({ state: 'visible', timeout: 30000 }),
  ]);
  await waitFor(async () => {
    const ha = await text(A.page, `${SEL.result} h1`);
    const hb = await text(B.page, `${SEL.result} h1`);
    return ha && hb;
  }, 'result headings');
  const titleA = await text(A.page, `${SEL.result} h1`);
  const titleB = await text(B.page, `${SEL.result} h1`);
  let winner;
  if (titleA === 'VICTORY!' && titleB === 'DEFEAT') winner = A;
  else if (titleB === 'VICTORY!' && titleA === 'DEFEAT') winner = B;
  else throw new Error(`Result screens disagree: host "${titleA}", guest "${titleB}"`);
  const loser = winner === A ? B : A;
  check((await winner.page.locator(`${SEL.result}.win`).count()) === 1, 'Winner result overlay lacks the win state');
  check((await loser.page.locator(`${SEL.result}.lose`).count()) === 1, 'Loser result overlay lacks the lose state');
  await shot(A.page, '07-result-host');
  await shot(B.page, '08-result-guest');
  pass(`Match ended in Sudden Death. ${finishNote}. ${winner.name} won; host saw "${titleA}", guest saw "${titleB}".`);

  step('Match 1 — both vote rematch, return to lobby, and start another draft immediately');
  await winner.page.locator(SEL.rematch).click();
  await waitFor(async () => (await winner.page.locator(SEL.rematch).isDisabled()) === true, 'winner rematch vote locked');
  await loser.page.locator(SEL.rematch).click();
  await Promise.all([
    A.page.locator(SEL.ready).waitFor({ state: 'visible', timeout: 10000 }),
    B.page.locator(SEL.ready).waitFor({ state: 'visible', timeout: 10000 }),
  ]);
  check((await readCode(A.page)) === code && (await readCode(B.page)) === code, 'Rematch moved players to a different room');
  await waitMode(A.page, 'sudden');
  await waitMode(B.page, 'sudden');
  await shot(A.page, '09-lobby-after-rematch', true);
  await readyUp(A.page, B.page);
  await Promise.all([
    A.page.locator(SEL.draft).waitFor({ state: 'visible', timeout: 10000 }),
    B.page.locator(SEL.draft).waitFor({ state: 'visible', timeout: 10000 }),
  ]);
  await waitDraftRound(A.page, B.page, 0);
  const metaNew = await draftMeta(A.page);
  check(metaNew.kind === 'triple' && metaNew.mode === 'sudden', 'Second match did not start the same mode');
  pass('Rematch returned both players to the lobby and started a fresh draft instantly.');
  await shot(A.page, '10-rematch-new-draft', true);

  // Leave the second draft so both players return to the main menu for Match 2.
  await A.page.locator('.topbar-leave').click();
  await waitFor(async () => (await B.page.locator('.topbar-leave').count()) > 0, 'guest sees leave control after host leaves');
  await B.page.locator('.topbar-leave').click();
  await Promise.all([
    A.page.locator(SEL.name).waitFor({ state: 'visible', timeout: 10000 }),
    B.page.locator(SEL.name).waitFor({ state: 'visible', timeout: 10000 }),
  ]);
  pass('Both players left the room and returned to the main menu.');
}

async function findCheapestAffordableNonSpell(page) {
  const start = Date.now();
  while (Date.now() - start < 12000) {
    const hand = await getHand(page);
    const elixir = Math.floor((await getElixir(page)) + 1e-9);
    const troops = hand.filter((c) => !c.classes.includes('type-spell') && c.cost <= elixir).sort((a, b) => a.cost - b.cost);
    if (troops.length) return troops[0];
    await sleep(150);
  }
  return null;
}

// ───────────────────────── Match 2: Classic 1v1 deck builder ─────────────────────────

const DECK_A = ['knight', 'archers', 'goblins', 'spear_goblins', 'skeletons', 'cannon', 'arrows', 'zap'];
const DECK_B = ['fireball', 'musketeer', 'mini_pekka', 'valkyrie', 'hog_rider', 'baby_dragon', 'bomber', 'the_log'];

async function buildDeck(page, deck) {
  for (const id of deck) {
    const tile = page.locator(`[data-testid="library-${id}"]`);
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
  }
  await waitFor(async () => (await page.locator(`${SEL.deckDock} [data-testid^="deck-slot-"]`).count()) === 8, 'eight deck slots filled');
  await page.locator(SEL.confirmDeck).click();
}

async function matchTwo(baseURL, ctx) {
  const { A, B } = ctx;
  step('Match 2 — create a new room and join it with the room code');
  await A.page.locator(SEL.name).fill('Alice');
  await A.page.getByRole('button', { name: SEL.createBtn }).click();
  await A.page.locator(SEL.roomCode).waitFor({ state: 'visible', timeout: 10000 });
  const code = await readCode(A.page);
  check(/^[A-Z2-9]{5}$/.test(code), `Room code has an unexpected format: ${code}`);
  await B.page.locator(SEL.name).fill('Bob');
  await B.page.getByRole('button', { name: SEL.joinCodeMenuBtn }).click();
  await B.page.locator('input[aria-label="Room code"]').fill(code);
  await B.page.getByRole('button', { name: SEL.joinBattleBtn }).click();
  await B.page.locator(SEL.roomCode).waitFor({ state: 'visible', timeout: 10000 });
  check((await readCode(B.page)) === code, 'Guest joined a different room code');
  await waitFor(async () => (await A.page.locator('.lobby-player').filter({ hasText: 'Bob' }).count()) > 0, 'host sees Bob');
  pass(`Room ${code} created and joined by code.`);

  step('Match 2 — Classic 1v1: both players build decks from the full library');
  await selectMode(A.page, 'classic');
  await waitMode(B.page, 'classic');
  await readyUp(A.page, B.page);
  await Promise.all([
    A.page.locator(SEL.deckDock).waitFor({ state: 'visible', timeout: 10000 }),
    B.page.locator(SEL.deckDock).waitFor({ state: 'visible', timeout: 10000 }),
  ]);
  await shot(A.page, '11-classic-deck-builder', true);

  await buildDeck(A.page, DECK_A);
  await waitFor(async () => (await A.page.locator('.deckbuild-banner.confirmed').count()) === 1, 'host deck confirmed banner');
  check(await A.page.locator(SEL.confirmDeck).isDisabled(), 'Confirm deck button should lock after confirming');
  check((await A.page.locator(SEL.battle).count()) === 0, 'Battle started before the guest confirmed a deck');
  await buildDeck(B.page, DECK_B);
  await Promise.all([
    A.page.locator(SEL.battle).waitFor({ state: 'visible', timeout: 10000 }),
    B.page.locator(SEL.battle).waitFor({ state: 'visible', timeout: 10000 }),
  ]);
  const handA = await handIds(A.page);
  const handB = await handIds(B.page);
  check(JSON.stringify(handA) === JSON.stringify(DECK_A.slice(0, 4)), `Host hand ${handA} does not match the built deck`);
  check(JSON.stringify(handB) === JSON.stringify(DECK_B.slice(0, 4)), `Guest hand ${handB} does not match the built deck`);
  pass('Both decks were accepted and battle started with the exact chosen hands.');

  step('Match 2 — deploy a troop and cast a damaging spell; both clients stay in sync');
  const hostCost = (await getHand(A.page))[0].cost;
  const hostDeploy = await playCard(A.page, 0, 9, 21); // Knight
  check(hostDeploy.ok, `Host Knight deployment failed: ${hostDeploy.error}`);
  await waitFor(
    async () =>
      (await A.page.locator('[data-testid^="unit-"][data-card-id="knight"][data-team="0"]').count()) > 0 &&
      (await B.page.locator('[data-testid^="unit-"][data-card-id="knight"][data-team="0"]').count()) > 0,
    'Knight visible on both clients',
  );
  const unitsA = await unitIds(A.page);
  const unitsB = await unitIds(B.page);
  check(JSON.stringify(unitsA) === JSON.stringify(unitsB), `Knight unit IDs differ: ${unitsA} vs ${unitsB}`);

  const guestCost = (await getHand(B.page))[0].cost;
  const guestCast = await playCard(B.page, 0, 3.5, 24.2); // Fireball on the blue left Princess Tower
  check(guestCast.ok, `Guest Fireball cast failed: ${guestCast.error}`);
  await waitFor(async () => (await towerHp(A.page, 't0-left')) === 2776 && (await towerHp(B.page, 't0-left')) === 2776, 'Fireball damage (3052 -> 2776) on both clients', { timeout: 8000 });
  const eA = await getElixir(A.page);
  const eB = await getElixir(B.page);
  const spentA = eA + hostCost;
  const spentB = eB + guestCost;
  check(Math.abs(spentA - spentB) < 0.8, `Elixir differs after the spell: host ${eA.toFixed(2)}+${hostCost}, guest ${eB.toFixed(2)}+${guestCost}`);
  const timerA = await getTimer(A.page);
  const timerB = await getTimer(B.page);
  check(Math.abs(timerA - timerB) <= 1, `Timers differ: host ${timerA}s, guest ${timerB}s`);
  await shot(B.page, '12-battle-classic-sync');
  pass(`Knight synchronized and Fireball reduced the same tower to 2776 HP on both clients. Elixir spent back in: ${spentA.toFixed(2)} / ${spentB.toFixed(2)}.`);
}

// ───────────────────────── Main ─────────────────────────

let browser = null;
const stackLogs = [];
try {
  const { baseURL } = await startStack();
  const executablePath = findBrowser();
  console.log(`Using browser: ${executablePath}`);
  browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-dev-shm-usage'] });
  const contextA = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const contextB = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const errors = [];
  watchPage(pageA, 'Alice', errors);
  watchPage(pageB, 'Bob', errors);
  const ctx = {
    A: { page: pageA, team: 0, name: 'Alice' },
    B: { page: pageB, team: 1, name: 'Bob' },
  };

  await matchOne(baseURL, ctx);
  await matchTwo(baseURL, ctx);

  await sleep(300);
  if (errors.length) {
    console.error('\nBrowser errors captured during the test:');
    for (const e of errors) console.error(`  ${e}`);
    throw new Error(`The browser reported ${errors.length} error(s).`);
  }

  console.log(`\n✅ E2E PASSED — both browser sessions completed all multiplayer checks.`);
  console.log(`Screenshots: ${ARTIFACTS}`);
} catch (err) {
  console.error(`\n❌ E2E FAILED: ${err instanceof Error ? err.stack || err.message : String(err)}`);
  for (const child of children) {
    if (child.output) stackLogs.push(child.output);
  }
  if (stackLogs.length) {
    console.error('\n--- server/client logs ---');
    for (const log of stackLogs) console.error(log.slice(-2500));
  }
  process.exitCode = 1;
} finally {
  try {
    if (browser) await browser.close();
  } catch {
    // ignore
  }
  for (const child of children) stopChild(child);
}
