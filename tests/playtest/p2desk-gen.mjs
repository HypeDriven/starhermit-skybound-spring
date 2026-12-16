import { plan, keyLines } from '../../tools/gen-plays.mjs';
import { CHALLENGES } from '../../src/content.js';
const c = (id)=>CHALLENGES.find(x=>x.id===id);
const cf=(st)=>({ seed: st.seed, difficulty: st.difficulty, goal: st.goal, mechanics: st.mechanics, moveLimitTicks: st.moveLimitTicks||0 });
const pp=plan(cf(c('pest-patch')));
console.error(pp.terminal, pp.total, pp.dirs.length);
const L=['# viewport 1440x900@1','until 300 Skybound Spring','frames 10','click Challenges','until 100 Pest Patch','frames 10','click =Attempt — Pest Patch','until 300 Go!',...keyLines(pp.dirs),
`until 600 ${pp.terminal.reason==='goal-reached'?'Goal reached!':'Run over'}`,'frames 10','save p2desk-02'];
// lose: Rockfall, steer off
const rk=c('rockfall'); 
L.push('click Challenges','until 100 Rockfall','frames 10','click =Attempt — Rockfall','until 300 Go!','frames 120','save p2desk-03','hold ArrowRight','until 900 Run over','release ArrowRight','frames 10','save p2desk-04','click =Retry','until 300 Go!','frames 40','until 60 Your best','save p2desk-05','click =⏸ Pause','until 60 Leave run','click =Leave run','until 60 Profile','click =Profile','until 60 Hoppers','save p2desk-06','click Back','frames 10','click Practice','until 100 Seed (shareable):','save p2desk-07');
console.log(L.join('\n'));
