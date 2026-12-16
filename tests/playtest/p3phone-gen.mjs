import { writeFileSync } from 'node:fs';
import { plan, keyLines } from '../../tools/gen-plays.mjs';
import { stageConfig, CHALLENGES } from '../../src/content.js';
const cfgOf = (st) => ({ seed: st.seed, difficulty: st.difficulty, goal: st.goal, mechanics: st.mechanics, moveLimitTicks: st.moveLimitTicks || 0 });
const L = ['# viewport 390x844@2','until 300 Skybound Spring','frames 10','save p3phone-01-title','touch Profile','frames 20','save p3phone-02-profile','touch =Back','frames 10'];
// first play: loss by idle-ish swipes
L.push('touch Play','until 300 Go!','frames 5','save p3phone-03-countdown','frames 60','save p3phone-04-start',
 'swipe 50% 70% 60% 70% 8','frames 40','save p3phone-05-mid','touch =⏸ Pause','frames 10','save p3phone-06-pause','touch =▶ Resume',
 'swipe 50% 70% 5% 70% 300','until 900 Run over','frames 20','save p3phone-07-loss','touch =Retry','until 300 Go!','frames 60','save p3phone-08-retry');
L.push('swipe 50% 70% 5% 70% 300','until 900 Run over','frames 10','touch Continue','frames 10');
const st = stageConfig(0); const p = plan(cfgOf(st));
L.push('# win','touch Play','until 300 Go!',...keyLines(p.dirs),`until 400 ${p.terminal.reason==='goal-reached'?'Goal reached!':'Run over'}`,'frames 20','save p3phone-09-win');
for (const [i,id] of [[4,'Pest Patch'],[5,'Tug Garden'],[6,'Rockfall'],[7,'Side Garden']]) {
  const ch = CHALLENGES[i]; const q = plan(cfgOf(ch));
  console.error(id, q.terminal.reason, q.total);
  L.push('touch Continue','frames 10','touch Challenges','until 100 '+id,'frames 10','save p3phone-'+(10+(i-4)*3)+'-list-'+i,`touch =Attempt — ${id}`,'until 300 Go!','frames 40','save p3phone-'+(11+(i-4)*3)+'-start',
   'swipe 50% 70% 40% 70% 6','frames 60','save p3phone-'+(12+(i-4)*3)+'-mid','swipe 50% 70% 5% 70% 400','until 900 Run over','frames 10','save p3phone-'+(12+(i-4)*3)+'e-end');
}
console.error('stage1', p.terminal.reason, p.total);
writeFileSync(new URL('./p3phone.play', import.meta.url), L.join('\n')+'\n');
