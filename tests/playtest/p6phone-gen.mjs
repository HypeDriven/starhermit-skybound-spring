import { writeFileSync } from 'node:fs';
import { plan, keyLines } from '../../tools/gen-plays.mjs';
import { stageConfig, CHALLENGES } from '../../src/content.js';
const cfgOf = (st) => ({ seed: st.seed, difficulty: st.difficulty, goal: st.goal, mechanics: st.mechanics, moveLimitTicks: st.moveLimitTicks || 0 });
const L = ['# viewport 390x844@2','until 300 Skybound Spring','frames 10','save p6phone-01-title',
'touch Play','until 300 Go!','frames 5','save p6phone-02-countdown','frames 30','save p6phone-03-hint','frames 60',
'swipe 50% 70% 60% 70% 8','frames 40','save p6phone-04-mid','touch =⏸ Pause','frames 10','save p6phone-05-pause','touch =▶ Resume',
'swipe 50% 70% 5% 70% 300','until 900 Run over','frames 20','save p6phone-06-loss','touch =Retry','until 300 Go!','frames 60','save p6phone-07-retry',
'swipe 50% 70% 5% 70% 300','until 900 Run over','frames 10','touch Continue'];
const st = stageConfig(0); const p = plan(cfgOf(st));
L.length -= 0;
L.push('frames 30','save p6phone-08-menu','touch Play','until 300 Go!',...(()=>{const k=keyLines(p.dirs);const n=k.length;return [...k.slice(0,Math.floor(n*.4)),"save p6phone-20-chain-a",...k.slice(Math.floor(n*.4),Math.floor(n*.7)),"save p6phone-21-chain-b",...k.slice(Math.floor(n*.7))]})(),`until 400 ${p.terminal.reason==='goal-reached'?'Goal reached!':'Run over'}`,'frames 20','save p6phone-09-win','frames 60','save p6phone-10-results');
const ch = CHALLENGES[4]; const q = plan(cfgOf(ch)); const qk=keyLines(q.dirs); const qn=qk.length;
L.push('touch Continue','frames 40','touch Challenges','until 100 Pest Patch','frames 10','save p6phone-11-list','touch =Attempt — Pest Patch','until 300 Go!','frames 37',...qk.slice(0,Math.floor(qn*.5)),'save p6phone-13-pest-mid',...qk.slice(Math.floor(qn*.5)),'until 900 '+(q.terminal.reason==='goal-reached'?'Goal reached!':'Run over'),'frames 10','save p6phone-14-pest-end',
 'touch Continue','frames 40','touch Challenges','frames 20','save p6phone-15-list-after');
writeFileSync(new URL('./p6phone.play', import.meta.url), L.join('\n')+'\n');
