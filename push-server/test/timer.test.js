import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const htmlSrc = readFileSync(join(repoRoot, 'timer_mvp_mini_ro_yggdrasil_4.html'), 'utf8').replace(/\r\n/g, '\n');
const serverSrc = readFileSync(join(repoRoot, 'push-server', 'server.js'), 'utf8').replace(/\r\n/g, '\n');

function extractBlock(src, startRegex, name) {
  const match = src.match(startRegex);
  assert.ok(match, `Could not find ${name}`);
  return match[0];
}

function loadHtmlHelpers() {
  const graceLine = extractBlock(htmlSrc, /const GRACE_PERIOD_MS\s*=[^;]+;/, 'HTML GRACE_PERIOD_MS');
  const bossesBlock = extractBlock(htmlSrc, /const INITIAL_BOSSES\s*=\s*\[[\s\S]*?\n\s*\];/, 'HTML INITIAL_BOSSES');
  const respawnFn = extractBlock(htmlSrc, /function getBossRespawnMs\(boss\)\s*\{[\s\S]*?\n\s*\}/, 'HTML getBossRespawnMs');
  const advanceFn = extractBlock(
    htmlSrc,
    /function advanceBossIfExpired\(boss,\s*now\)\s*\{[\s\S]*?\n\s*return \{ changed: true, cycled: true \};\n\s*\}/,
    'HTML advanceBossIfExpired'
  );

  const sandbox = {
    notified5MinIds: new Set(),
    notifiedSpawnIds: new Set(),
    result: null
  };
  vm.runInNewContext(
    `${graceLine}\n${bossesBlock}\n${respawnFn}\n${advanceFn}\nresult = { GRACE_PERIOD_MS, INITIAL_BOSSES, getBossRespawnMs, advanceBossIfExpired };`,
    sandbox
  );
  return sandbox;
}

function loadServerHelpers() {
  const graceLine = extractBlock(serverSrc, /const GRACE_PERIOD_MS\s*=[^;]+;/, 'Server GRACE_PERIOD_MS');
  const metaBlock = extractBlock(serverSrc, /const BOSS_META\s*=\s*\{[\s\S]*?\n\};/, 'Server BOSS_META');
  const respawnFn = extractBlock(serverSrc, /function getRespawnMs\(type\)\s*\{[\s\S]*?\n\}/, 'Server getRespawnMs');
  const advanceFn = extractBlock(
    serverSrc,
    /function advanceScheduleBoss\(boss,\s*now\)\s*\{[\s\S]*?\n\s*return true;\n\}/,
    'Server advanceScheduleBoss'
  );
  const windowsBlock = extractBlock(serverSrc, /const NOTIFICATION_WINDOWS\s*=\s*\[[\s\S]*?\n\];/, 'Server NOTIFICATION_WINDOWS');
  const netlifyPattern = extractBlock(serverSrc, /const NETLIFY_ORIGIN_PATTERN\s*=[^;]+;/, 'Server NETLIFY_ORIGIN_PATTERN');
  const stripPrefixFn = extractBlock(serverSrc, /function stripDataUrlPrefix\(input\)\s*\{[\s\S]*?\n\}/, 'Server stripDataUrlPrefix');
  const normalizeTimeFn = extractBlock(serverSrc, /function normalizeScanTime\(rawTime\)\s*\{[\s\S]*?\n\}/, 'Server normalizeScanTime');
  const parseJsonArrayFn = extractBlock(serverSrc, /function parseJsonArrayFromModelText\(text\)\s*\{[\s\S]*?\n\}/, 'Server parseJsonArrayFromModelText');
  const sanitizeFn = extractBlock(serverSrc, /function sanitizeScanResults\(rawItems,\s*bossNames\)\s*\{[\s\S]*?\n\}/, 'Server sanitizeScanResults');

  const sandbox = { result: null };
  vm.runInNewContext(
    `${graceLine}\n${metaBlock}\n${respawnFn}\n${advanceFn}\n${windowsBlock}\n${netlifyPattern}\n${stripPrefixFn}\n${normalizeTimeFn}\n${parseJsonArrayFn}\n${sanitizeFn}\nresult = { GRACE_PERIOD_MS, BOSS_META, getRespawnMs, advanceScheduleBoss, NOTIFICATION_WINDOWS, NETLIFY_ORIGIN_PATTERN, stripDataUrlPrefix, normalizeScanTime, parseJsonArrayFromModelText, sanitizeScanResults };`,
    sandbox
  );
  return sandbox.result;
}

const html = loadHtmlHelpers().result;
const server = loadServerHelpers();

function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}

test('BOSS_META (server) matches INITIAL_BOSSES (HTML)', () => {
  const serverIds = Object.keys(server.BOSS_META).sort();
  const htmlIds = html.INITIAL_BOSSES.map(b => b.id).sort();
  assert.deepEqual(normalize(serverIds), normalize(htmlIds));

  for (const boss of html.INITIAL_BOSSES) {
    const meta = server.BOSS_META[boss.id];
    assert.deepEqual(
      normalize({ name: meta.name, type: meta.type, element: meta.element, map: meta.map }),
      normalize({ name: boss.name, type: boss.type, element: boss.element, map: boss.map }),
      `Mismatch for boss ${boss.id}`
    );
  }
});

test('GRACE_PERIOD_MS matches between HTML and server (1 minute)', () => {
  assert.equal(html.GRACE_PERIOD_MS, 60 * 1000);
  assert.equal(server.GRACE_PERIOD_MS, html.GRACE_PERIOD_MS);
});

test('advanceBossIfExpired (HTML) and advanceScheduleBoss (server) roll over identically', () => {
  const MVP_MS = 4 * 3600 * 1000;
  const MINI_MS = 3 * 3600 * 1000;
  const GRACE = html.GRACE_PERIOD_MS;
  const baseTs = 1_700_000_000_000;

  const cases = [
    { name: 'MVP before spawn', type: 'MVP', now: baseTs - 1, expectedTs: baseTs, cycled: false, countDelta: 0 },
    { name: 'MVP exact spawn (in grace)', type: 'MVP', now: baseTs, expectedTs: baseTs, cycled: false, countDelta: 0 },
    { name: 'MVP mid grace (+30s)', type: 'MVP', now: baseTs + 30_000, expectedTs: baseTs, cycled: false, countDelta: 0 },
    { name: 'MVP exact grace end (+60s)', type: 'MVP', now: baseTs + GRACE, expectedTs: baseTs + MVP_MS + GRACE, cycled: true, countDelta: 1 },
    { name: 'MINI 2 missed cycles', type: 'MINI', now: baseTs + (MINI_MS + GRACE) * 2 + 5_000, expectedTs: baseTs + (MINI_MS + GRACE) * 2, cycled: true, countDelta: 2 }
  ];

  for (const c of cases) {
    const id = c.type === 'MVP' ? 'eddga' : 'dragonfly';
    const htmlBoss = { id, type: c.type, targetTimestamp: baseTs, count: 0, gracePeriodStart: null };
    const serverBoss = { id, type: c.type, targetTimestamp: baseTs };

    const htmlRes = html.advanceBossIfExpired(htmlBoss, c.now);
    const serverCycled = server.advanceScheduleBoss(serverBoss, c.now);

    assert.equal(htmlRes.cycled, c.cycled, `${c.name}: HTML cycled`);
    assert.equal(serverCycled, c.cycled, `${c.name}: Server cycled`);
    assert.equal(htmlBoss.targetTimestamp, c.expectedTs, `${c.name}: HTML targetTimestamp`);
    assert.equal(serverBoss.targetTimestamp, c.expectedTs, `${c.name}: Server targetTimestamp`);
    assert.equal(htmlBoss.count, c.countDelta, `${c.name}: HTML count`);
  }
});

test('NOTIFICATION_WINDOWS only triggers 5m and spawn (no 2m alert)', () => {
  const stages = normalize(server.NOTIFICATION_WINDOWS.map(w => w.stage));
  assert.deepEqual(stages, ['5m', 'spawn']);

  const matchingStages = (diffSec) =>
    normalize(server.NOTIFICATION_WINDOWS.filter(w => w.matches(diffSec)).map(w => w.stage));

  assert.deepEqual(matchingStages(306), []);
  assert.deepEqual(matchingStages(305), ['5m']);
  assert.deepEqual(matchingStages(271), ['5m']);
  assert.deepEqual(matchingStages(270), []);
  assert.deepEqual(matchingStages(125), []);
  assert.deepEqual(matchingStages(120), []);
  assert.deepEqual(matchingStages(95), []);
  assert.deepEqual(matchingStages(11), []);
  assert.deepEqual(matchingStages(10), ['spawn']);
  assert.deepEqual(matchingStages(0), ['spawn']);
  assert.deepEqual(matchingStages(-15), ['spawn']);
  assert.deepEqual(matchingStages(-16), []);
});

test('NETLIFY_ORIGIN_PATTERN matches production and deploy preview Netlify domains only', () => {
  assert.equal(server.NETLIFY_ORIGIN_PATTERN.test('https://roy-timer.netlify.app'), true);
  assert.equal(server.NETLIFY_ORIGIN_PATTERN.test('https://deploy-preview-42--roy-timer.netlify.app'), true);
  assert.equal(server.NETLIFY_ORIGIN_PATTERN.test('http://roy-timer.netlify.app'), false);
  assert.equal(server.NETLIFY_ORIGIN_PATTERN.test('https://evil.netlify.app.attacker.com'), false);
  assert.equal(server.NETLIFY_ORIGIN_PATTERN.test('https://evil.com'), false);
});

test('stripDataUrlPrefix strips data URL header and whitespace', () => {
  assert.equal(server.stripDataUrlPrefix('data:image/jpeg;base64,abc123==\n '), 'abc123==');
  assert.equal(server.stripDataUrlPrefix('  xyz789==  '), 'xyz789==');
  assert.equal(server.stripDataUrlPrefix(''), '');
});

test('normalizeScanTime normalizes valid timer formats and rejects invalid values', () => {
  assert.equal(server.normalizeScanTime('2:5:9'), '02:05:09');
  assert.equal(server.normalizeScanTime('03:18:02'), '03:18:02');
  assert.equal(server.normalizeScanTime('12:34'), '00:12:34');
  assert.equal(server.normalizeScanTime('SPAWN'), '00:00:00');
  assert.equal(server.normalizeScanTime('Alive'), '00:00:00');
  assert.equal(server.normalizeScanTime('01:75:00'), null);
  assert.equal(server.normalizeScanTime('invalid'), null);
});

test('parseJsonArrayFromModelText strips markdown fences and extracts JSON array', () => {
  const fenced = '```json\n[{"name":"Eddga","time":"01:02:03"}]\n```';
  assert.deepEqual(normalize(server.parseJsonArrayFromModelText(fenced)), [{ name: 'Eddga', time: '01:02:03' }]);
  assert.deepEqual(normalize(server.parseJsonArrayFromModelText('[]')), []);
  assert.equal(server.parseJsonArrayFromModelText('not json'), null);
});

test('sanitizeScanResults matches canonical boss names, normalizes time, and deduplicates', () => {
  const bossNames = ['Eddga', 'Dragon Fly', 'Maya'];
  const raw = [
    { name: 'eddga', time: '1:5:9' },
    { name: 'EDDGA', time: '02:00:00' },
    { name: 'dragon  fly', time: '45:10' },
    { name: 'Unknown Boss', time: '01:00:00' },
    { name: 'Maya', time: 'bad-time' }
  ];
  assert.deepEqual(normalize(server.sanitizeScanResults(raw, bossNames)), [
    { name: 'Eddga', time: '01:05:09' },
    { name: 'Dragon Fly', time: '00:45:10' }
  ]);
});
