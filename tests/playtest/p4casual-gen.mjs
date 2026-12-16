import { writeFileSync } from 'node:fs';
import { stageConfig } from '../../src/content.js';
import { plan, keyLines } from '../../tools/gen-plays.mjs';
const st = stageConfig(0);
const p = plan({ seed: st.seed, difficulty: st.difficulty, goal: st.goal, mechanics: st.mechanics, moveLimitTicks: st.moveLimitTicks||0 }, { maxSteps: 60*90, force: (s,k)=> k < 60*9 ? null : 1 });
const pr = plan({ seed: 'casualpractice', difficulty:'sprout', goal:{type:'none',target:0}, mechanics:[] }, { maxSteps:60*40, force:()=>null });
console.error(p.terminal, p.total, pr.terminal, pr.total);
const out = ['# viewport 844x390@2','until 300 Skybound Spring','frames 10','save p4casual-01-title','touch ▶ Play','frames 15','save p4casual-02-hint','until 300 Go!','save p4casual-03-go','frames 60','save p4casual-04-after-go'];
const marks = {10:'p4casual-05-mid',24:'p4casual-06-mid'};
let n=0;
for (const l of keyLines(p.dirs)){ out.push(l); if(/^(hold|release)/.test(l)){ n++; if(marks[n]) out.push('save '+marks[n]); } }
out.push('until 900 Run over','frames 20','save p4casual-07-results','touch =Retry','until 300 Go!','frames 80','save p4casual-08-retry-hud','touch =⏸ Pause','until 60 Leave run','touch Leave run','frames 30','save p4casual-09-menu','touch Practice','frames 20','touch Sprout','frames 5','save p4casual-10-practice-menu','touch Start practice run','until 300 Go!');
n=0; const m2={10:'p4casual-11-practice',30:'p4casual-12-practice'};
for (const l of keyLines(pr.dirs)){ out.push(l); if(/^(hold|release)/.test(l)){ n++; if(m2[n]) out.push('save '+m2[n]); if(n>80) break; } }
out.push('frames 10','save p4casual-13-end');
writeFileSync('tests/playtest/p4casual.play', out.join('\n')+'\n');
