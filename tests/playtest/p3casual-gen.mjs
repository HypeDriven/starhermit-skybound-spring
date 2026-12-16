import { writeFileSync } from 'node:fs';
import { stageConfig, dailyConfig } from '../../src/content.js';
import { plan, keyLines } from '../../tools/gen-plays.mjs';
const st = stageConfig(0);
const p = plan({ seed: st.seed, difficulty: st.difficulty, goal: st.goal, mechanics: st.mechanics, moveLimitTicks: st.moveLimitTicks||0 }, { maxSteps: 60*90, force: (s,k)=> k < 60*9 ? null : 1 });
const d = dailyConfig(new Date().toISOString().slice(0,10));
const dp = plan({ seed:d.seed, difficulty:d.difficulty, goal:{type:'none',target:0}, mechanics:d.mechanics }, { maxSteps:60*40, force:(s,k)=>k<60*20?null:1 });
console.error(p.terminal, p.total, dp.terminal, dp.total);
const out = ['# viewport 844x390@2','until 300 Skybound Spring','frames 10','save p3casual-01-title','touch ▶ Play','frames 15','save p3casual-02-hint','until 300 Go!','save p3casual-03-go'];
const marks = {6:'p3casual-04-mid',14:'p3casual-05-mid',24:'p3casual-06-mid',34:'p3casual-07-mid'};
let n=0;
for (const l of keyLines(p.dirs)){ out.push(l); if(/^(hold|release)/.test(l)){ n++; if(marks[n]) out.push('save '+marks[n]); } }
out.push('until 900 Run over','frames 20','save p3casual-08-results','touch =Retry','until 300 Go!','frames 80','save p3casual-09-retry-hud','touch =⏸ Pause','until 60 Leave run','save p3casual-10-pause','touch Leave run','frames 30','save p3casual-11-menu','touch Daily','until 300 Go!','save p3casual-12-daily-go');
n=0; const m2={8:'p3casual-13-daily',30:'p3casual-14-daily'};
for (const l of keyLines(dp.dirs)){ out.push(l); if(/^(hold|release)/.test(l)){ n++; if(m2[n]) out.push('save '+m2[n]); } }
out.push('until 900 Run over','frames 20','save p3casual-15-daily-results');
writeFileSync('tests/playtest/p3casual.play', out.join('\n')+'\n');
