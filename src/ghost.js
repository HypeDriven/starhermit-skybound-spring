// Ghost climbs and friend codes. A ghost is a finished run's steering, replayed on the same garden
// beside the live climb; a friend code carries one (SB1~tier~seed~altitude~steering) so another player's
// hopper can climb beside yours in Practice. Pure: shared by native/main.ts and the node tests.
import { DIFFICULTY } from './rules.js';

export const CODE_PREFIX = 'SB1';
export const MAX_GHOST_COMMANDS = 700;
const CH = { '-1': 'l', 0: 's', 1: 'r' };
const DIR = { l: -1, s: 0, r: 1 };

/** [{tick, dir}] -> "1a.3fr.…" (tick in base 36 then l / s / r), steering changes only. */
export function packCommands(commands) {
  return commands.slice(0, MAX_GHOST_COMMANDS).map((c) => c.tick.toString(36) + CH[c.dir]).join('.');
}

/** The inverse; anything malformed -> null. */
export function unpackCommands(text) {
  if (typeof text !== 'string') return null;
  if (text === '') return [];
  const out = [];
  let last = 0;
  for (const part of text.split('.')) {
    const m = /^([0-9a-z]{1,6})([lsr])$/.exec(part);
    if (!m) return null;
    const tick = parseInt(m[1], 36);
    if (!(tick >= last) || tick > 120 * 3600) return null;
    last = tick;
    out.push({ tick, dir: DIR[m[2]] });
  }
  return out.length <= MAX_GHOST_COMMANDS ? out : null;
}

export function encodeCode({ tier, seed, alt, commands }) {
  return [CODE_PREFIX, tier, seed >>> 0, Math.max(0, Math.round(alt)), packCommands(commands)].join('~');
}

/** A pasted friend code -> { tier, seed, alt, commands }, or null when it is not one. */
export function decodeCode(text) {
  if (typeof text !== 'string') return null;
  const parts = text.trim().split('~');
  if (parts.length !== 5 || parts[0] !== CODE_PREFIX || !DIFFICULTY[parts[1]] || !/^\d{1,10}$/.test(parts[2]) || !/^\d{1,6}$/.test(parts[3])) return null;
  const commands = unpackCommands(parts[4]);
  if (!commands) return null;
  return { tier: parts[1], seed: Number(parts[2]) >>> 0, alt: Number(parts[3]), commands };
}
