/**
 * Builds a page that plays the game's sounds next to recorded candidates, for a person to choose from.
 * `node tools/listen.ts`, then open http://localhost:5190/assets-raw/sounds/listen/index.html. Needs ffmpeg and the packs in assets-raw/sounds.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { RATE, buildBank } from '../src/audio/synth.ts';
import { GROUPS, ROOT, mix, peak, punch, read, soften } from './sound-cuts.ts';

const OUT = `${ROOT}listen/`;
const save = (name: string, s: Float32Array): string => {
  const b = Buffer.alloc(44 + s.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + s.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(s.length * 2, 40);
  for (let i = 0; i < s.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s[i])) * 32767), 44 + i * 2);
  writeFileSync(OUT + name, b); return name;
};

rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const bank = buildBank(), page = GROUPS.filter(([, rows]) => rows.length).map(([title, rows]) => ({ title, rows: rows.map((row) => {
  const id = row.key.replace(':', '-'), dry = bank.get(row.key)!, now = row.echo ? dry.map((t) => mix(t, bank.get(row.echo!)![0], row.dull ? 0.6 : 1)) : dry; let level = Math.max(...now.map(punch)), top = Math.max(...now.map(peak));
  const sets = Object.entries(row.options).map(([o, cuts]) => ({ o, takes: cuts.map(read).map((t) => (row.dull ? soften(t, row.dull) : t)) }));
  // Bring everything to one level that no version has to clip for.
  const ratio = (t: Float32Array[]): number => Math.max(...t.map(peak)) / Math.max(...t.map(punch)); level = Math.min(level, 0.97 / Math.max(top / level, ...sets.map((s) => ratio(s.takes))));
  const out = (o: string, takes: Float32Array[]): object => { const k = level / Math.max(...takes.map(punch)); return { o, files: takes.map((t, i) => save(`${id}-${o}-${i}.wav`, t.map((v) => v * k))) }; };
  return { key: row.key, name: row.name, loop: !!row.loop, burst: row.burst ?? 0, options: [out('Now', now), ...sets.map((s) => out(s.o, s.takes))] };
}) }));

writeFileSync(`${OUT}index.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Compare sounds</title><link rel="icon" href="data:,"><style>
:root{color-scheme:dark;--ash:#dcd6c6;--dim:#a8a395;--rust:#d0563a;--line:#3a3d3e}*{box-sizing:border-box}body{margin:0 auto;max-width:62rem;padding:2rem 1.2rem 7rem;background:#0c0f11;color:var(--ash);font:1.05rem/1.5 Bahnschrift,'DIN Alternate',system-ui,sans-serif}
h1{font-size:2.2rem;margin:0}h2{margin:2.4rem 0 .4rem;font-size:1.4rem}p{max-width:42rem;color:var(--dim)}.row{display:grid;grid-template-columns:13rem 1fr;gap:.6rem 1rem;align-items:center;padding:.7rem 0;border-top:1px solid var(--line)}.opts{display:flex;flex-wrap:wrap;gap:.6rem}
.opt{display:flex;border:1px solid var(--line)}.opt.on{border-color:var(--rust);box-shadow:inset 0 0 0 1px var(--rust)}button{font:inherit;color:inherit;background:none;border:0;padding:.5rem .9rem;cursor:pointer;min-height:2.75rem}button:hover{background:#ffffff18}button:focus-visible{outline:2px solid var(--ash);outline-offset:2px}.play{min-width:6.5rem;text-align:left}.play.live{background:#ffffff26}.pick{border-left:1px solid var(--line);color:var(--dim)}.on .pick{color:var(--ash);background:#d0563a44}
footer{position:fixed;left:0;right:0;bottom:0;background:#0c0f11f2;border-top:1px solid var(--line);padding:.8rem 1.2rem;display:flex;flex-wrap:wrap;gap:1rem;align-items:center;justify-content:center}footer button{background:var(--ash);color:#0c0f11}footer button:hover{background:#fff}textarea{width:100%;height:9rem;font:inherit;display:none}@media(max-width:40rem){.row{grid-template-columns:1fr}}
</style><h1>Compare sounds</h1><p>Play the sound the game has now, then the recorded ones. Press Choose on the one you like best. All versions of a sound are set to about the same loudness. The rifle and SMG play two single shots, then automatic fire. Your choices stay in this browser.</p><div id="list"></div><textarea id="text" readonly aria-label="Your choices"></textarea><footer><span id="count" aria-live="polite"></span><button id="copy">Copy my choices</button></footer><script>
const page=${JSON.stringify(page)},KEY='bdz-sounds',picks=JSON.parse(localStorage.getItem(KEY)||'{}'),list=document.getElementById('list'),all=page.flatMap(g=>g.rows);let live=[],timers=[],btn=null;
const make=(t,c,p,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x)e.textContent=x;p.append(e);return e};
const stop=()=>{timers.forEach(clearTimeout);timers=[];live.forEach(a=>a.pause());live=[];if(btn)btn.classList.remove('live');btn=null};
const play=(row,o,b)=>{const same=btn===b;stop();if(same)return;btn=b;b.classList.add('live');const step=row.key.startsWith('step:'),n=row.loop?1:step?8:Math.max(2,Math.min(4,o.files.length)),gap=step?430:row.key.startsWith('shot')||row.key.startsWith('far')?1500:900;const at=Array.from({length:n},(_,i)=>i*gap);if(row.burst){at.length=2;for(let i=0;i<8;i++)at.push(2*gap+i*row.burst)}at.forEach((t,i)=>timers.push(setTimeout(()=>{const a=new Audio(o.files[i%o.files.length]);a.loop=row.loop;live.push(a);a.play()},t)));if(!row.loop)timers.push(setTimeout(stop,at[at.length-1]+1700))};
const count=()=>{document.getElementById('count').textContent=all.filter(r=>picks[r.key]).length+' of '+all.length+' chosen'};
for(const g of page){make('h2','',list,g.title);for(const r of g.rows){const d=make('div','row',list);make('div','',d,r.name);const w=make('div','opts',d);for(const o of r.options){const c=make('div','opt'+(picks[r.key]===o.o?' on':''),w),p=make('button','play',c,o.o==='Now'?'Now':'New '+o.o);p.setAttribute('aria-label','Play '+r.name+', '+p.textContent);p.onclick=()=>play(r,o,p);const k=make('button','pick',c,'Choose');k.setAttribute('aria-label','Choose '+p.textContent+' for '+r.name);k.setAttribute('aria-pressed',picks[r.key]===o.o);k.onclick=()=>{picks[r.key]=o.o;localStorage.setItem(KEY,JSON.stringify(picks));for(const x of w.children){x.classList.toggle('on',x===c);x.lastChild.setAttribute('aria-pressed',x===c)}count()}}}}count();
document.getElementById('copy').onclick=async e=>{const t='My sound choices:\\n'+all.map(r=>r.name+' ['+r.key+']: '+(picks[r.key]?(picks[r.key]==='Now'?'keep current':'new '+picks[r.key]):'not chosen')).join('\\n'),b=e.target;try{await navigator.clipboard.writeText(t);b.textContent='Copied. Paste it in the chat';setTimeout(()=>b.textContent='Copy my choices',2500)}catch{const x=document.getElementById('text');x.style.display='block';x.value=t;x.focus();x.select()}};
</script></html>`);
console.log(page.map((g) => `${g.title}: ${g.rows.length} sounds, ${g.rows.reduce((n, r) => n + r.options.length - 1, 0)} new versions`).join('\n'));
