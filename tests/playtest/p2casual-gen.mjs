import { writeFileSync } from 'node:fs';
import * as R from '../../src/rules.js';
import { stageConfig } from '../../src/content.js';
import { plan, keyLines } from '../../tools/gen-plays.mjs';
const st = stageConfig(0);
const cfg = { seed: st.seed, difficulty: st.difficulty, goal: st.goal, mechanics: st.mechanics, moveLimitTicks: st.moveLimitTicks || 0 };
const p = plan(cfg, { maxSteps: 60*90, force: (s,k)=> k < 60*9 ? null : 1 });
console.error(p.terminal, p.dirs.length, p.total);
const lines = keyLines(p.dirs);
const out = ['# viewport 844x390@2','until 300 Skybound Spring','frames 10','save p2casual-01-title','touch ▶ Play','frames 15','save p2casual-02-hint','until 300 Go!','save p2casual-03-go'];
// saves after given counts of key lines
const marks = {6:'p2casual-04-mid',12:'p2casual-05-mid',18:'p2casual-06-mid'};
let n=0;
for (const l of lines){ out.push(l); if(/^(hold|release)/.test(l)){ n++; if(marks[n]) out.push('save '+marks[n]); } }
out.push('until 900 Run over','frames 20','save p2casual-07-results','touch =Retry','until 300 Go!','frames 80','save p2casual-08-retry-hud','touch =⏸ Pause','until 60 Leave run','save p2casual-09-pause','touch Leave run','frames 30','save p2casual-10-menu');
writeFileSync('tests/playtest/p2casual.play', out.join('\n')+'\n');
