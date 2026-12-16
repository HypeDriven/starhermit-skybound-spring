// The save model (src/progress.js): normalizing old and broken documents, the
// two-device merge (as the browser build's cloud conflicts merged), results and
// achievements, the browser build's cloud slot read as a foreign save, and the
// old settings KV keys carried over or removed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/progress.js';

test('normalize keeps the old progress fields and drops junk', () => {
  const p = P.normalize({ stagesCompleted: { 'stage-01': 320, bad: 'x' }, bests: { daily: '410' }, achievements: { 'first-ascent': 1700000000000 }, daysPlayed: ['2026-10-02', '2026-10-01', '2026-10-01', 4], tutorialsDone: ['steer-basics'], extra: 1 });
  assert.deepEqual(p, { stagesCompleted: { 'stage-01': 320 }, bests: { daily: 410 }, achievements: { 'first-ascent': 1700000000000 }, daysPlayed: ['2026-10-01', '2026-10-02'], tutorialsDone: ['steer-basics'], motes: 0, hopper: 'sprout', moon: false, ghosts: {} });
  assert.deepEqual(P.normalize(null), P.blank());
  assert.deepEqual(P.normalize([1, 2]), P.blank());
});

test('two devices merge: higher scores, earliest unlocks, union of days and lessons', () => {
  const a = { stagesCompleted: { 'stage-01': 300, 'stage-02': 500 }, bests: { journey: 500, daily: 100 }, achievements: { 'first-ascent': 200 }, daysPlayed: ['2026-10-01'], tutorialsDone: ['springs'] };
  const b = { stagesCompleted: { 'stage-01': 350 }, bests: { daily: 900, practice: 40 }, achievements: { 'first-ascent': 100, evergreen: 300 }, daysPlayed: ['2026-10-02'], tutorialsDone: ['springs', 'drifters'] };
  const m = P.merge(a, b);
  assert.deepEqual(m.stagesCompleted, { 'stage-01': 350, 'stage-02': 500 });
  assert.deepEqual(m.bests, { journey: 500, daily: 900, practice: 40 });
  assert.deepEqual(m.achievements, { 'first-ascent': 100, evergreen: 300 });
  assert.deepEqual(m.daysPlayed, ['2026-10-01', '2026-10-02']);
  assert.deepEqual(m.tutorialsDone.sort(), ['drifters', 'springs']);
  assert.ok(P.same(P.merge(m, a), m), 'merging again changes nothing');
  assert.ok(P.same({ bests: { a: 1, b: 2 } }, { bests: { b: 2, a: 1 } }), 'key order ignored');
});

test('recordResult and evaluateAchievements follow session.js', () => {
  const p = P.blank();
  let r = P.recordResult(p, 'journey', 'stage-01', 320, { reason: 'goal-reached', tick: 9 }, '2026-10-28');
  assert.deepEqual(r, { completed: true, isBest: true, prevBest: 0, best: 320 });
  assert.equal(p.stagesCompleted['stage-01'], 320);
  r = P.recordResult(p, 'journey', 'stage-02', 100, { reason: 'fell', tick: 9 }, '2026-10-28');
  assert.equal(p.stagesCompleted['stage-02'], undefined);
  assert.deepEqual(r, { completed: false, isBest: false, prevBest: 320, best: 320 });
  assert.deepEqual(p.daysPlayed, ['2026-10-28']);
  const fresh = P.evaluateAchievements(p, { completed: true, altitude: 50, springs: 25, maxChain: 30, difficulty: 'storm' }, 1234);
  assert.deepEqual(fresh.sort(), ['first-ascent', 'spring-master', 'storm-summit', 'streak-tender']);
  assert.equal(p.achievements['spring-master'], 1234);
  assert.deepEqual(P.evaluateAchievements(p, { completed: true, altitude: 900, springs: 30, maxChain: 40, difficulty: 'storm' }, 5), []);
  for (let d = 1; d <= 7; d++) P.recordResult(p, 'daily', 'daily', 1, null, `2026-11-0${d}`);
  assert.deepEqual(P.evaluateAchievements(p, { completed: false, altitude: 0, springs: 0, maxChain: 0, difficulty: 'sprout' }, 9), ['evergreen']);
});

test("the browser build's cloud slot reads as progress", () => {
  const text = JSON.stringify({ v: 1, savedAt: 1700000000000, progress: { stagesCompleted: { 'stage-03': 700 }, bests: { journey: 700 }, achievements: {}, daysPlayed: ['2026-09-30'], tutorialsDone: [] } });
  assert.deepEqual(P.readForeign(text), { stagesCompleted: { 'stage-03': 700 }, bests: { journey: 700 }, achievements: {}, daysPlayed: ['2026-09-30'], tutorialsDone: [], motes: 0, hopper: 'sprout', moon: false, ghosts: {} });
  assert.equal(P.readForeign('not json'), null);
  assert.equal(P.readForeign(''), null);
  assert.equal(P.readForeign(null), null);
});

test('options: only well-typed values; the old settings keys are legacy', () => {
  assert.deepEqual(P.pickOptions({ leftHanded: true, toggleSteer: 'yes', cvdPalette: 'tritanopia', timingAssist: false, captions: true, muted: true }),
    { leftHanded: true, cvdPalette: 'tritanopia', timingAssist: false, captions: true });
  assert.deepEqual(P.pickOptions({ cvdPalette: 'sepia' }), {});
  for (const k of ['music', 'graphics', 'leftHanded', 'analyticsConsent', 'ui.language', 'audio.options', 'graphics.gpu.x']) assert.ok(P.isLegacyKey(k), k);
  assert.ok(!P.isLegacyKey('something-else'));
});

import { encodeCode, decodeCode, packCommands, unpackCommands } from '../src/ghost.js';
import { HOPPERS } from '../src/content.js';

test('friend codes round-trip and reject anything else', () => {
  const commands = [{ tick: 3, dir: -1 }, { tick: 400, dir: 0 }, { tick: 1200, dir: 1 }];
  assert.deepEqual(unpackCommands(packCommands(commands)), commands);
  const code = encodeCode({ tier: 'bloom', seed: 77, alt: 412.4, commands });
  assert.deepEqual(decodeCode(code), { tier: 'bloom', seed: 77, alt: 412, commands });
  for (const bad of ['', 'hello', 'SB1~nope~1~2~', 'SB1~bloom~1~2~zz', 'SB1~bloom~1~2~5l.3r', 'SB2~bloom~1~2~']) assert.equal(decodeCode(bad), null, bad);
});

test('ghosts keep the higher climb per garden, merge by height, and motes unlock hoppers', () => {
  const p = P.blank();
  assert.equal(P.recordGhost(p, 'practice:bloom:1', 100, '3r'), true);
  assert.equal(P.recordGhost(p, 'practice:bloom:1', 90, '4l'), false);
  assert.equal(p.ghosts['practice:bloom:1'].commands, '3r');
  const q = P.blank();
  P.recordGhost(q, 'practice:bloom:1', 150, '5l');
  q.motes = 40; q.moon = true;
  const m = P.merge(p, q);
  assert.equal(m.ghosts['practice:bloom:1'].alt, 150);
  assert.equal(m.motes, 40);
  assert.equal(m.moon, true);
  assert.deepEqual(P.addMotes(p, 35, HOPPERS), ['ladybug']);
  assert.deepEqual(P.addMotes(p, 70, HOPPERS), ['sunbeam']);
  for (let i = 0; i < 40; i++) P.recordGhost(p, 'g' + i, i, '');
  assert.ok(Object.keys(p.ghosts).length <= P.MAX_GHOSTS);
  assert.equal(P.same(P.normalize(JSON.parse(JSON.stringify(p))), p), true);
});
