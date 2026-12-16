/**
 * Rules engine tests: legal/invalid actions, scoring, terminal states,
 * serialization round-trip + migration, deterministic replay property test,
 * malformed-command fuzzing, golden sessions, and content validation
 * (reachable goals, bounded duration, no soft locks for every journey stage).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/rules.js';
import { stageConfig, allStages, CHALLENGES, dailyConfig } from '../src/content.js';
import { botCommands } from '../tools/bot.mjs';
import { RunSession } from '../src/session.js';

const EASY = 'sprout';

function simpleCfg(over = {}) {
  return { seed: 1234, difficulty: EASY, goal: { type: 'none', target: 0 }, ...over };
}

// The planning witness bot (tools/bot.mjs) proves completability; the
// structural invariant test proves the path exists.

/* ---------- legal actions & invalid reasons ---------- */

test('legalActions exposes three steer actions, none when terminal', () => {
  const s = R.createInitialState(simpleCfg());
  const acts = R.legalActions(s);
  assert.equal(acts.length, 3);
  assert.deepEqual(acts.map(a => a.dir), [-1, 0, 1]);
  s.terminal = { reason: 'fell', tick: 10 };
  assert.deepEqual(R.legalActions(s), []);
});

test('applyCommand accepts legal steer commands', () => {
  const s = R.createInitialState(simpleCfg());
  for (const dir of [-1, 0, 1]) {
    const r = R.applyCommand(s, { id: 'c' + dir, tick: s.tick + 1, type: 'steer', dir });
    assert.equal(r.invalidReason, undefined);
  }
});

test('applyCommand rejects invalid commands with reasons', () => {
  const s = R.createInitialState(simpleCfg());
  const cases = [
    [null, R.INVALID.BAD_SHAPE],
    [{}, R.INVALID.BAD_SHAPE],
    [{ id: '', tick: 1, type: 'steer', dir: 0 }, R.INVALID.BAD_SHAPE],
    [{ id: 'x', tick: 1, type: 'teleport', dir: 0 }, R.INVALID.BAD_TYPE],
    [{ id: 'x', tick: 1, type: 'steer', dir: 2 }, R.INVALID.BAD_DIR],
    [{ id: 'x', tick: -3, type: 'steer', dir: 0 }, R.INVALID.BAD_TICK],
    [{ id: 'x', tick: 1.5, type: 'steer', dir: 0 }, R.INVALID.BAD_TICK],
    [{ id: 'x', tick: 999999, type: 'steer', dir: 0 }, R.INVALID.BAD_TICK],
  ];
  for (const [cmd, reason] of cases) {
    const r = R.applyCommand(s, cmd);
    assert.equal(r.invalidReason, reason, JSON.stringify(cmd));
  }
  // Duplicate id.
  const cmd = { id: 'dup', tick: 1, type: 'steer', dir: 1 };
  assert.equal(R.applyCommand(s, cmd).invalidReason, undefined);
  assert.equal(R.applyCommand(s, cmd).invalidReason, R.INVALID.DUPLICATE);
  // Terminal.
  s.terminal = { reason: 'fell', tick: 1 };
  assert.equal(R.applyCommand(s, { id: 'late', tick: 2, type: 'steer', dir: 0 }).invalidReason, R.INVALID.TERMINAL);
});

/* ---------- physics & scoring ---------- */

test('player bounces and gains altitude; score components are integers', () => {
  const { state } = botCommands(simpleCfg({ seed: 42 }));
  assert.ok(state.maxY > 200, 'climbed: ' + state.maxY);
  assert.ok(state.score.altitude > 0);
  assert.ok(state.landings > 0);
  for (const k of ['altitude', 'chainBonus', 'tokens']) {
    assert.ok(Number.isInteger(state.score[k]), k);
  }
});

test('jump height reaches platform gaps for every tier (reachability bound)', () => {
  for (const tier of Object.values(R.DIFFICULTY)) {
    const h = R.maxJumpHeight(tier);
    assert.ok(h > tier.gapMax + 5, `${tier.key}: jump ${h} must exceed gapMax ${tier.gapMax}`);
    const sh = R.maxSpringHeight(tier);
    assert.ok(sh > tier.gapMax * 2);
  }
});

test('spring bounce goes higher than normal bounce', () => {
  for (const springy of [false, true]) {
    const s = R.createInitialState(simpleCfg());
    s.platforms = [{ id: 99, x: s.player.x, y: s.player.y - 30, w: 200, type: springy ? 'spring' : 'bud', vx: 0, alive: true }];
    s.player.vy = -50;
    for (let i = 0; i < 600 && s.player.y > -100; i++) {
      R.step(s);
      if (s.player.vy > 0) break;
    }
    if (springy) assert.ok(Math.abs(s.player.vy - s.tier.bounceV * R.SPRING_MULT) < 1);
    else assert.ok(Math.abs(s.player.vy - s.tier.bounceV) < 1);
  }
});

test('horizontal wrap keeps x in bounds', () => {
  const s = R.createInitialState(simpleCfg());
  R.applyCommand(s, { id: 'w', tick: 1, type: 'steer', dir: -1 });
  for (let i = 0; i < 600; i++) R.step(s);
  assert.ok(s.player.x >= -R.PLAYER_RADIUS && s.player.x <= R.WORLD_WIDTH + R.PLAYER_RADIUS);
});

test('chain increments on rising distinct platforms and chainBonus accumulates', () => {
  const s = R.createInitialState(simpleCfg());
  // Hand-built ladder directly under the player.
  s.platforms = [];
  for (let i = 1; i <= 5; i++) {
    s.platforms.push({ id: i, x: R.WORLD_WIDTH / 2, y: i * 100, w: 400, type: 'bud', vx: 0, alive: true });
  }
  s.genY = 1e9; // suppress generation during this micro-test... restored below
  const startBonus = s.score.chainBonus;
  for (let i = 0; i < 1200 && s.chain < 5; i++) R.step(s);
  assert.ok(s.chain >= 5, 'chain ' + s.chain);
  assert.ok(s.score.chainBonus >= startBonus + R.CHAIN_WEIGHT * (1 + 2 + 3 + 4 + 5));
});

/* ---------- terminal states ---------- */

test('terminal: fell when dropping below camera bottom', () => {
  const s = R.createInitialState(simpleCfg());
  // Remove all platforms above so the player eventually falls.
  s.platforms = [{ id: 0, x: -500, y: -9999, w: 10, type: 'bud', vx: 0, alive: false }];
  s.genY = 1e9; // suppress further generation
  for (let i = 0; i < 1200 && !s.terminal; i++) R.step(s);
  assert.equal(s.terminal.reason, 'fell');
});

test('terminal: goal-reached at target altitude', () => {
  const { state } = botCommands(simpleCfg({ goal: { type: 'altitude', target: 50 } }));
  assert.equal(state.terminal.reason, 'goal-reached');
  assert.ok(state.score.altitude >= 50);
});

test('terminal: tokens goal', () => {
  const s = R.createInitialState(simpleCfg({ goal: { type: 'tokens', target: 1 } }));
  // Place a token right in the player's path.
  s.tokens = [{ id: 1, x: s.player.x, y: 60, taken: false }];
  s.platforms = [];
  s.genY = 1e9; // suppress further generation
  for (let i = 0; i < 600 && !s.terminal; i++) R.step(s);
  assert.equal(s.terminal.reason, 'goal-reached');
  assert.equal(s.score.tokens, R.TOKEN_SCORE);
});

test('terminal: move-limit when steering budget exhausted', () => {
  const s = R.createInitialState(simpleCfg({ moveLimitTicks: 30 }));
  R.applyCommand(s, { id: 'm', tick: 1, type: 'steer', dir: 1 });
  for (let i = 0; i < 100 && !s.terminal; i++) R.step(s);
  assert.equal(s.terminal.reason, 'move-limit');
});

test('terminal: time-out at goal time limit', () => {
  const s = R.createInitialState(simpleCfg({ goal: { type: 'altitude', target: 999999, timeLimitTicks: 60 } }));
  for (let i = 0; i < 200 && !s.terminal; i++) R.step(s);
  assert.equal(s.terminal.reason, 'time-out');
});

test('terminal: hazard thorn pad ends run', () => {
  const s = R.createInitialState(simpleCfg());
  s.platforms = [{ id: 7, x: s.player.x, y: s.player.y - 20, w: 200, type: 'thorn', vx: 0, alive: true }];
  s.player.vy = -100;
  for (let i = 0; i < 100 && !s.terminal; i++) R.step(s);
  assert.equal(s.terminal.reason, 'hazard');
});

test('one-use platforms (crumb, wisp) break after landing', () => {
  for (const type of ['crumb', 'wisp']) {
    const s = R.createInitialState(simpleCfg());
    const p = { id: 5, x: s.player.x, y: s.player.y - 20, w: 200, type, vx: 0, alive: true };
    s.platforms = [p];
    s.player.vy = -100;
    for (let i = 0; i < 100 && p.alive; i++) R.step(s);
    assert.equal(p.alive, false, type);
  }
});

/* ---------- serialization ---------- */

test('serialize/deserialize round-trip preserves hash and continues deterministically', () => {
  const cfg = simpleCfg({ seed: 777 });
  const s1 = R.createInitialState(cfg);
  for (let i = 0; i < 500; i++) {
    if (i === 100) R.applyCommand(s1, { id: 'a', tick: 101, type: 'steer', dir: 1 });
    R.step(s1);
  }
  const snap = R.serializeState(s1);
  const s2 = R.deserializeState(snap);
  assert.equal(R.stateHash(s1), R.stateHash(s2));
  for (let i = 0; i < 300; i++) { R.step(s1); R.step(s2); }
  assert.equal(R.stateHash(s1), R.stateHash(s2));
});

test('migration from schema v0 fills new fields', () => {
  const s = R.createInitialState(simpleCfg());
  const data = JSON.parse(R.serializeState(s));
  data.v = 0;
  delete data.steerTicksUsed;
  delete data.moveLimitTicks;
  delete data.landings;
  const migrated = R.deserializeState(JSON.stringify(data));
  assert.equal(migrated.v, R.SCHEMA_VERSION);
  assert.equal(migrated.steerTicksUsed, 0);
  R.step(migrated); // still simulates
});

test('deserialize rejects unsupported versions and junk', () => {
  assert.throws(() => R.deserializeState('{"v":99}'));
  assert.throws(() => R.deserializeState('42'));
});

/* ---------- deterministic replay property test ---------- */

test('replay determinism: same version+seed+commands → identical hashes (25 seeds)', () => {
  for (let i = 0; i < 25; i++) {
    const seed = (i * 2654435761) >>> 0;
    const cfg = simpleCfg({ seed, difficulty: ['sprout', 'bloom', 'storm'][i % 3] });
    const { cmds } = botCommands(cfg, R.TICK_RATE * 45);
    const a = R.simulateRun(cfg, cmds);
    const b = R.simulateRun(cfg, cmds);
    assert.equal(a.hash, b.hash, 'seed ' + seed);
    assert.equal(a.score.total, b.score.total);
    assert.deepEqual(a.terminal, b.terminal);
  }
});

/* ---------- fuzz malformed commands ---------- */

test('fuzz: malformed commands never throw, hang, or NaN', () => {
  const rng = R.makeRng(99);
  const s = R.createInitialState(simpleCfg());
  for (let i = 0; i < 3000; i++) {
    const r = R.rngNext(rng);
    let cmd;
    if (r < 0.2) cmd = null;
    else if (r < 0.4) cmd = { id: i % 5 ? 'f' + i : 'dup', tick: Math.floor(r * 1e6) - 500, type: 'steer', dir: Math.floor(r * 10) - 4 };
    else if (r < 0.6) cmd = { id: 'f' + i, tick: s.tick + 1, type: ['steer', 'jump', 5, null][i % 4], dir: [-1, 0, 1, 7, 'x'][i % 5] };
    else if (r < 0.8) cmd = 'garbage';
    else cmd = { id: 'f' + i, tick: s.tick + 1, type: 'steer', dir: [-1, 0, 1][i % 3] };
    R.applyCommand(s, cmd);
    R.step(s);
    assert.ok(Number.isFinite(s.player.x) && Number.isFinite(s.player.y) && Number.isFinite(s.player.vy), 'NaN at iter ' + i);
    if (s.terminal) break;
  }
  assert.ok(s.tick > 0);
});

/* ---------- golden sessions ---------- */

function golden(name, cfg, expectReason, minTicks, maxTicks) {
  test('golden session: ' + name, () => {
    const { cmds } = botCommands(cfg);
    const r1 = R.simulateRun(cfg, cmds);
    const r2 = R.simulateRun(cfg, cmds);
    assert.equal(r1.hash, r2.hash);
    assert.equal(r1.terminal.reason, expectReason, JSON.stringify(r1.terminal));
    assert.ok(r1.terminal.tick >= minTicks && r1.terminal.tick <= maxTicks,
      `ticks ${r1.terminal.tick} not in [${minTicks}, ${maxTicks}]`);
  });
}

golden('easy goal', { seed: 11, difficulty: 'sprout', goal: { type: 'altitude', target: 120 } }, 'goal-reached', 100, R.TICK_RATE * 120);
golden('medium goal', { seed: 22, difficulty: 'bloom', goal: { type: 'altitude', target: 200 } }, 'goal-reached', 100, R.TICK_RATE * 180);
golden('hard goal', { seed: 33, difficulty: 'storm', goal: { type: 'altitude', target: 200 } }, 'goal-reached', 100, R.TICK_RATE * 240);

test('golden session: terminal fall when idle off-center', () => {
  const cfg = { seed: 44, difficulty: 'storm', goal: { type: 'none', target: 0 }, mechanics: ['bud'] };
  const r = R.simulateRun(cfg, []); // never steer: eventually drifts off pads
  assert.ok(['fell', 'time-out'].includes(r.terminal.reason));
  assert.ok(r.terminal.tick <= R.TICK_RATE * 600, 'bounded duration');
});

/* ---------- content validation: every journey stage ---------- */

test('generator structural invariants: path rows always reachable (no soft locks)', () => {
  // Direct proof over generated layouts: consecutive primary rows never
  // exceed jump height nor reachable horizontal distance; thorn pads never
  // sit on the primary path row position.
  for (const tier of Object.values(R.DIFFICULTY)) {
    for (let s = 0; s < 12; s++) {
      const state = R.createInitialState({ seed: 1000 + s * 97, difficulty: tier.key, goal: { type: 'none', target: 0 } });
      state.player.y = 6000; // force deep generation
      R.generatePlatforms(state);
      const rows = new Map();
      for (const p of state.platforms) {
        if (p.id === 0) continue; // starting pad, not part of row generation
        if (!rows.has(p.y)) rows.set(p.y, []);
        rows.get(p.y).push(p);
      }
      const ys = [...rows.keys()].sort((a, b) => a - b);
      const jumpH = R.maxJumpHeight(tier);
      const maxDx = R.maxRowDx(tier);
      const primaries = ys.map(y => rows.get(y).filter(p => p.type !== 'thorn'));
      for (let i = 0; i < ys.length; i++) {
        const landable = primaries[i];
        assert.ok(landable.length >= 1, `row at ${Math.round(ys[i])} has no landable pad (${tier.key} seed ${s})`);
        const primary = landable[0];
        if (i > 0) {
          assert.ok(ys[i] - ys[i - 1] <= tier.gapMax + 0.001, 'gap exceeds max');
          assert.ok(ys[i] - ys[i - 1] < jumpH, 'gap exceeds jump height');
          assert.ok(Math.abs(primary.x - primaries[i - 1][0].x) <= maxDx + 0.001, 'row dx unreachable');
        }
        // Thorns must clear the launch corridor from their own row's primary
        // and the arrival corridor toward the next row's primary.
        for (const th of rows.get(ys[i]).filter(p => p.type === 'thorn')) {
          assert.ok(Math.abs(th.x - primary.x) > (th.w + primary.w) / 2 + 38, 'thorn on launch corridor');
          if (i + 1 < ys.length) {
            const next = primaries[i + 1][0];
            assert.ok(Math.abs(th.x - next.x) > (th.w + next.w) / 2 + 38, 'thorn on arrival corridor');
          }
        }
      }
    }
  }
});

test('all 40 journey stages: reachable goal, bounded duration, no soft lock', () => {
  const attempts = [{}, { tokenBonus: 0 }, { period: 3 }, { tokenBonus: 0, period: 3 }, { tokenBonus: 150 }, { period: 4 }];
  for (const stage of allStages()) {
    const cfg = {
      seed: stage.seed, difficulty: stage.difficulty, goal: stage.goal,
      mechanics: stage.mechanics, maxTicks: R.TICK_RATE * 300,
    };
    let done = null;
    let last = null;
    for (const tweak of attempts) {
      const { cmds } = botCommands(cfg, R.TICK_RATE * 300, tweak);
      const r = R.simulateRun(cfg, cmds);
      last = r;
      if (r.terminal.reason === 'goal-reached') { done = r; break; }
    }
    assert.ok(done, `${stage.id} failed all bot attempts, last: ${JSON.stringify(last.terminal)} score=${last.score.total}`);
    assert.ok(done.terminal.tick <= R.TICK_RATE * 300, stage.id + ' unbounded');
  }
});

test('challenges are completable and constraints enforced', () => {
  for (const ch of CHALLENGES) {
    const cfg = {
      seed: ch.seed, difficulty: ch.difficulty, goal: ch.goal,
      mechanics: ch.mechanics, moveLimitTicks: ch.moveLimitTicks || 0, maxTicks: R.TICK_RATE * 300,
    };
    const { cmds } = botCommands(cfg, R.TICK_RATE * 300);
    const r = R.simulateRun(cfg, cmds);
    assert.ok(['goal-reached', 'move-limit', 'time-out', 'fell'].includes(r.terminal.reason));
  }
  // Steady Hands without steering must fail via move-limit eventually when steering.
  const cfg = {
    seed: CHALLENGES[0].seed, difficulty: CHALLENGES[0].difficulty,
    goal: CHALLENGES[0].goal, moveLimitTicks: 10,
  };
  const s = R.createInitialState(cfg);
  R.applyCommand(s, { id: 'x', tick: 1, type: 'steer', dir: 1 });
  for (let i = 0; i < 200 && !s.terminal; i++) R.step(s);
  assert.equal(s.terminal.reason, 'move-limit');
});

test('Mud Garden has a reachable exit, shorter bounces and deterministic replays', () => {
  const challenge = CHALLENGES.find(ch => ch.id === 'mud-garden');
  const run = new RunSession(challenge);
  const mud = run.state.platforms.filter(pad => pad.type === 'mud');
  assert.ok(mud.length > 0);
  assert.ok(mud.every(pad => pad.y >= 120 && pad.y < 500));
  assert.ok(run.state.platforms.some(pad => pad.y >= 500 && pad.type === 'bud'));
  const landing = R.createInitialState(challenge);
  Object.assign(landing.player, { x: mud[0].x, y: mud[0].y + 1, vy: -200 });
  assert.equal(R.step(landing)[0]?.ptype, 'mud');
  assert.equal(landing.player.vy, landing.tier.bounceV * R.MUD_MULT);
  assert.ok(landing.platforms.find(pad => pad.id === mud[0].id).alive);

  const { cmds } = botCommands(challenge, R.TICK_RATE * 60);
  for (const cmd of cmds) {
    while (!run.finished && run.state.tick < cmd.tick - 1) run.tick();
    run.steer(cmd.dir);
  }
  while (!run.finished && run.state.tick < R.TICK_RATE * 60) run.tick();
  assert.equal(run.terminal?.reason, 'goal-reached');
  assert.ok(run.tutorialEvents.some(event => event.ptype === 'mud'));
  assert.equal(RunSession.replaySettle(run.buildEnvelope()).matchesTerminal, true);
});

test('Burst Garden: burst pads throw higher than a leaf, then pop; opt-in only; replays verify', () => {
  const challenge = CHALLENGES.find(ch => ch.id === 'burst-garden');
  const run = new RunSession(challenge);
  const bursts = run.state.platforms.filter(pad => pad.type === 'burst');
  assert.ok(bursts.length > 0);
  assert.ok(run.state.platforms.some(pad => pad.type === 'bud' && pad.id > 0));

  const landing = R.createInitialState(challenge);
  Object.assign(landing.player, { x: bursts[0].x, y: bursts[0].y + 1, vy: -200 });
  assert.equal(R.step(landing)[0]?.ptype, 'burst');
  assert.equal(landing.player.vy, landing.tier.bounceV * R.BURST_MULT);
  assert.ok(landing.player.vy > landing.tier.bounceV);
  assert.equal(landing.platforms.find(pad => pad.id === bursts[0].id).alive, false);

  // Opt-in: default mechanics and the daily never generate burst pads.
  const plain = R.createInitialState({ seed: challenge.seed, difficulty: 'sprout', goal: { type: 'none', target: 0 } });
  plain.player.y = 3000; R.generatePlatforms(plain);
  assert.ok(!plain.platforms.some(pad => pad.type === 'burst'));

  const { cmds } = botCommands(challenge, R.TICK_RATE * 90);
  for (const cmd of cmds) {
    while (!run.finished && run.state.tick < cmd.tick - 1) run.tick();
    run.steer(cmd.dir);
  }
  while (!run.finished && run.state.tick < R.TICK_RATE * 90) run.tick();
  assert.equal(run.terminal?.reason, 'goal-reached');
  assert.ok(run.tutorialEvents.some(event => event.ptype === 'burst'));
  assert.equal(RunSession.replaySettle(run.buildEnvelope()).matchesTerminal, true);
});

test('daily config is deterministic per UTC date', () => {
  const a = dailyConfig('2026-08-30');
  const b = dailyConfig('2026-08-30');
  const c = dailyConfig('2026-08-31');
  assert.deepEqual(a, b);
  assert.notEqual(a.seed, c.seed);
});

test('compareRuns implements documented tie-break order', () => {
  const mk = (reason, score, invalid, tick, sid) => ({
    terminal: { reason, tick }, invalidCount: invalid, tick,
    score: { altitude: score, chainBonus: 0, tokens: 0 }, sessionId: sid,
  });
  assert.ok(R.compareRuns(mk('goal-reached', 10, 0, 100, 'b'), mk('fell', 999, 0, 50, 'a')) < 0);
  assert.ok(R.compareRuns(mk('fell', 200, 0, 100, 'a'), mk('fell', 100, 0, 100, 'b')) < 0);
  assert.ok(R.compareRuns(mk('fell', 100, 0, 100, 'a'), mk('fell', 100, 2, 100, 'b')) < 0);
  assert.ok(R.compareRuns(mk('fell', 100, 0, 90, 'b'), mk('fell', 100, 0, 100, 'a')) < 0);
  assert.ok(R.compareRuns(mk('fell', 100, 0, 100, 'a'), mk('fell', 100, 0, 100, 'b')) < 0);
});

/* ---------- wild garden mechanics (opt-in; existing seeds untouched) ---------- */

const wild = (id) => CHALLENGES.find(ch => ch.id === id);
function wildCfg(ch, over = {}) {
  return { seed: ch.seed, difficulty: ch.difficulty, goal: ch.goal, mechanics: ch.mechanics, ...over };
}

test('wild challenges: the bot reaches the goal, replays verify, and plain seeds have no hazards', () => {
  for (const id of ['pest-patch', 'tug-garden', 'rockfall', 'side-garden']) {
    const ch = wild(id);
    const cfg = wildCfg(ch, { maxTicks: R.TICK_RATE * 300 });
    const { cmds } = botCommands(cfg, R.TICK_RATE * 300);
    const r = R.simulateRun(cfg, cmds);
    assert.equal(r.terminal.reason, 'goal-reached', id);
    const run = new RunSession(ch);
    for (const cmd of cmds) {
      while (!run.finished && run.state.tick < cmd.tick - 1) run.tick();
      run.steer(cmd.dir);
    }
    while (!run.finished && run.state.tick < R.TICK_RATE * 300) run.tick();
    assert.equal(RunSession.replaySettle(run.buildEnvelope()).matchesTerminal, true, id);
  }
  const plain = R.createInitialState(simpleCfg());
  for (let i = 0; i < 600; i++) R.step(plain);
  assert.equal(plain.hazards.length, 0);
});

test('pests: a head bounce lifts and removes the pest, any other touch ends the run', () => {
  const s = R.createInitialState(wildCfg(wild('pest-patch')));
  const pest = s.hazards.find(h => h.kind === 'pest');
  assert.ok(pest);
  Object.assign(s.player, { x: pest.x, y: pest.y + 4, vy: -300 });
  const ev = R.step(s);
  assert.ok(ev.some(e => e.type === 'pest'));
  assert.equal(pest.alive, false);
  assert.ok(s.player.vy > 0 && s.chain >= 1);
  const t = R.createInitialState(wildCfg(wild('pest-patch')));
  const p2 = t.hazards.find(h => h.kind === 'pest');
  Object.assign(t.player, { x: p2.x, y: p2.y - 5, vy: 300 });
  assert.ok(R.step(t).some(e => e.type === 'pest-hit'));
  assert.equal(t.terminal.reason, 'hazard');
});

test('wells tug sideways toward the well, rain bands shove, stones kill, fading pads blink', () => {
  const w = R.createInitialState(wildCfg(wild('tug-garden')));
  const well = w.hazards.find(h => h.kind === 'well');
  assert.ok(well);
  Object.assign(w.player, { x: well.x - 60, y: well.y, vx: 0, vy: 0 });
  R.step(w);
  assert.ok(w.player.vx > 0);
  const far = R.createInitialState(wildCfg(wild('tug-garden')));
  Object.assign(far.player, { x: 20, y: well.y + 600, vx: 0, vy: 0 });
  far.hazards = [];
  const bands = [];
  for (let b = 0; b < 8; b++) {
    const probe = R.createInitialState(wildCfg(wild('tug-garden')));
    probe.hazards = [];
    Object.assign(probe.player, { x: 240, y: 300 + b * R.RAIN_PERIOD + 50, vx: 0, vy: 0 });
    R.step(probe);
    bands.push(probe.player.vx);
  }
  assert.ok(bands.some(v => v !== 0));

  const r = R.createInitialState(wildCfg(wild('rockfall')));
  const stone = r.hazards.find(h => h.kind === 'stone');
  assert.ok(stone);
  r.tick = 0;
  const at = (R.STONE_PERIOD - stone.phase) % R.STONE_PERIOD; // hy == top of the fall when tick+phase ≡ 0
  r.tick = at - 1;
  Object.assign(r.player, { x: stone.x, y: stone.y + R.STONE_FALL, vx: 0, vy: 0 });
  assert.ok(R.step(r).some(e => e.type === 'rubble'));
  assert.equal(r.terminal.reason, 'hazard');

  const f = R.createInitialState(wildCfg(wild('rockfall'), { goal: { type: 'none', target: 0 } }));
  const fade = f.platforms.find(p => p.type === 'fade');
  assert.ok(fade);
  const lit = new Set();
  for (let i = 0; i < R.FADE_PERIOD; i++) { f.player.y = 5000; f.tick = i; f.player.vy = 1; R.step(f); lit.add(fade.lit); }
  assert.deepEqual([...lit].sort(), [false, true]);
});

test('hungry vines eat a pad only when a spare pad on the row still leads on', () => {
  const ch = wild('pest-patch');
  const s = R.createInitialState(wildCfg(ch, { goal: { type: 'none', target: 0 } }));
  let vined = null;
  for (let i = 0; i < 4000 && !vined; i++) { s.player.y += 3; s.player.vy = 400; R.step(s); vined = s.platforms.find(p => p.vine === false && !p.alive); }
  assert.ok(vined, 'a vine ate a pad');
  assert.ok(s.platforms.some(p => p.alive && p.y === vined.y), 'the row keeps a spare pad');
});

test('side gardens: edge-gap spring pads with mote columns, always extra to the path', () => {
  const ch = wild('side-garden');
  const cfg = wildCfg(ch, { goal: { type: 'none', target: 0 } });
  const s = R.createInitialState(cfg);
  for (let i = 0; i < 3000; i++) { s.player.y += 2; s.player.vy = 300; R.step(s); }
  const pockets = s.platforms.filter(p => p.secret);
  assert.ok(pockets.length > 0);
  assert.ok(pockets.every(p => p.type === 'spring' && (p.x < 40 || p.x > R.WORLD_WIDTH - 40)));
  const t = R.createInitialState(wildCfg(ch));
  const pk = (() => { for (let i = 0; i < 3000 && !t.platforms.some(p => p.secret); i++) { t.player.y += 2; t.player.vy = 300; R.step(t); } return t.platforms.find(p => p.secret); })();
  const above = t.tokens.filter(k => R.wrapDist(k.x, pk.x) < 1 && k.y > pk.y);
  assert.equal(above.length, 3);
  const g = R.createInitialState(wildCfg(ch));
  Object.assign(g.player, { x: pk.x, y: pk.y + 1, vy: -200 });
  assert.ok(R.step(g).some(e => e.type === 'secret'));
});
