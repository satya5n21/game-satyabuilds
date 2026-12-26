/**
 * Builds a page that plays the game's sounds next to recorded candidates, for a person to choose from.
 * `node tools/listen.ts`, then open http://localhost:5190/assets-raw/sounds/listen/index.html. Needs ffmpeg and the packs in assets-raw/sounds.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { WEAPONS } from '../src/data/weapons.ts';
import { RATE, buildBank } from '../src/audio/synth.ts';

const ROOT = 'assets-raw/sounds/', OUT = `${ROOT}listen/`;
type Cut = [file: string, from?: number, to?: number];
interface Row { key: string; name: string; options: Record<string, Cut[]>; loop?: boolean;
  /** Echo the game plays along with the current sound. */ echo?: string;
  /** Milliseconds between shots, to hear automatic fire. */ burst?: number;
  /** Muffles the recordings like distance does, in Hz. */ dull?: number }
const steps = (d: string, n: number): Cut[] => Array.from({ length: n }, (_, i) => [`steps/x/footsteps/${d}/${i}.ogg`]);
const sfx = (...n: string[]): Cut[] => n.map((x) => [`sfx100/x/sfx100v2_${x}.ogg`]), mw = (...n: string[]): Cut[] => n.map((x) => [`metalwood/x/${x}.ogg`]), loop = (n: string): Cut[] => [[`loops/x/${n}.ogg`]];
const PISTOL = 'reload-pistol/reload.wav', RIFLE = 'reload-springy/assaultriflereload1_0.wav', SHELLS = 'reload-shotgun/x/ShotgunSounds/', COCK = 'reload-springy/shotguncock_0.wav';

/** Single shots cut from the firearm library at the moments they begin, with 1.6 s of echo. */
const shots = (gun: string, file: string, ...at: number[]): Cut[] => at.map((t) => [`firearms/x/Prepared SFX Library/${gun}/${file}.wav`, t - 0.012, t + 1.6]);
const AR = shots('AR-15', 'D_32P', 0.7, 5.64), AK = shots('AK-47', 'C_28P', 0.61, 3.25, 6.02), KG = shots('Carl Gustav M45', 'G_31P', 0.31, 3.5, 6.72), PPSH = shots('PPSh', 'P_30P', 0.96, 4.38, 8.24, 11.42);
const M12 = shots('Model 12', 'K_22P', 0.84, 7.44), NOVA = shots('Nova', 'O_21P', 0.43, 3.46), PPQ = shots('Walther PPQ', 'X_39P', 1.4, 6.44, 10.66), M1911 = shots('1911', 'A_42P', 0.94, 5);

const GROUPS: [string, Row[]][] = [
  ['Gunshots', [
    { key: 'shot:ar6', name: 'Rifle', echo: 'tailOut:ar6', burst: 60000 / WEAPONS.ar6.rpm, options: { A: AR, B: AK } },
    { key: 'shot:vesk9', name: 'SMG (Vesk-9)', echo: 'tailOut:vesk9', burst: 60000 / WEAPONS.vesk9.rpm, options: { A: KG, B: PPSH } },
    { key: 'shot:brack12', name: 'Shotgun', echo: 'tailOut:brack12', options: { A: M12, B: NOVA } },
    { key: 'shot:tarnp9', name: 'Pistol', echo: 'tailOut:tarnp9', options: { A: PPQ, B: M1911 } },
    { key: 'far:ar6', name: 'Rifle, far away', echo: 'tailOut:ar6', dull: 1400, options: { A: shots('AR-15', 'D_24P', 0.54, 3.9) } },
    { key: 'far:vesk9', name: 'SMG, far away', echo: 'tailOut:vesk9', dull: 1400, options: { A: shots('Carl Gustav M45', 'G_20P', 0.34, 2.25, 5.26) } },
    { key: 'far:brack12', name: 'Shotgun, far away', echo: 'tailOut:brack12', dull: 1400, options: { A: shots('Model 12', 'K_17P', 0.9, 7.05) } },
    { key: 'far:tarnp9', name: 'Pistol, far away', echo: 'tailOut:tarnp9', dull: 1400, options: { A: shots('Walther PPQ', 'X_31P', 1.08, 5.24) } },
  ]],
  ['Reloading', [
    { key: 'mech:magOut', name: 'Magazine out', options: { A: [[RIFLE, 0.12, 0.6]], B: [[PISTOL, 0.06, 0.5]] } },
    { key: 'mech:magIn', name: 'Magazine in', options: { A: [[RIFLE, 1.0, 1.55]], B: [[PISTOL, 0.55, 0.98]] } },
    { key: 'mech:bolt', name: 'Bolt or slide', options: { A: [[PISTOL, 1.0, 1.5]] } },
    { key: 'mech:pumpBack', name: 'Pump back', options: { A: [[`${SHELLS}4 Shell Reload.mp3`, 0.05, 0.2]], B: [[COCK, 0.02, 0.2]] } },
    { key: 'mech:pumpForward', name: 'Pump forward', options: { A: [[`${SHELLS}4 Shell Reload.mp3`, 0.19, 0.46]], B: [[COCK, 0.2, 0.47]] } },
    { key: 'mech:shell', name: 'Shotgun shell in', options: { A: [[`${SHELLS}Subsequent Shells.mp3`, 0.66, 1.1], [`${SHELLS}5 Shell Reload.mp3`, 3.04, 3.5]] } },
  ]],
  ['Footsteps', [
    { key: 'step:hard', name: 'Concrete and tarmac', options: { A: steps('boots', 9), B: steps('tile', 9) } },
    { key: 'step:metal', name: 'Metal', options: { A: steps('metal', 8) } },
    { key: 'step:wood', name: 'Wood', options: { A: steps('wood', 9), B: sfx('footstep_wood_01', 'footstep_wood_03', 'footstep_wood_04') } },
    { key: 'step:soft', name: 'Earth and carpet', options: { A: steps('grass', 9) } },
    { key: 'step:gravel', name: 'Gravel', options: { A: steps('gravel', 10) } },
  ]],
  ['Bullets hitting things', [
    { key: 'impact:stone', name: 'Concrete and brick', options: { A: sfx('stones_01', 'stones_02', 'stones_03'), B: sfx('hit_01', 'hit_03') } },
    { key: 'impact:metal', name: 'Metal', options: { A: mw('metal_hit_01', 'metal_hit_02', 'metal_hit_04'), B: sfx('metal_03', 'metal_04', 'metal_06') } },
    { key: 'impact:wood', name: 'Wood', options: { A: mw('wood_hammer_01', 'wood_hammer_02', 'wood_hit_07'), B: mw('wood_breaking_01', 'wood_breaking_02', 'wood_cracking_04') } },
    { key: 'glass', name: 'Window breaking', options: { A: sfx('glass_02', 'glass_03', 'glass_05'), B: sfx('glass_01', 'glass_04', 'glass_06') } },
    { key: 'plate', name: 'Training target', options: { A: sfx('metal_01', 'metal_hit_01'), B: mw('metal_hit_02', 'metal_hit_05') } },
  ]],
  ['Doors and locks', [
    { key: 'doorOpen', name: 'Door opening', options: { A: mw('door_open_01'), B: sfx('door_03') } },
    { key: 'doorClose', name: 'Door closing', options: { A: mw('wood_close_01', 'wood_close_02'), B: mw('wood_slam_02', 'wood_slam_03') } },
    { key: 'lock', name: 'Lock', options: { A: mw('lock_open_01'), B: sfx('lock_open_01') } },
  ]],
  ['Background', [
    { key: 'rain', name: 'Rain', loop: true, options: { A: [['rain/x/2.ogg', 0, 16]], B: [['rain/x/3.ogg', 0, 16]] } },
    { key: 'hum', name: 'Indoor hum', loop: true, options: { A: loop('ambient_01'), B: sfx('loop_ambient_04') } },
    { key: 'plant', name: 'Machinery', loop: true, options: { A: sfx('loop_machine_01'), B: loop('machine_08') } },
    { key: 'generator', name: 'Generator', loop: true, options: { A: loop('pump_01'), B: loop('machine_09') } },
    { key: 'lift', name: 'Goods lift', loop: true, options: { A: sfx('loop_machine_04'), B: loop('machine_11') } },
    { key: 'siren', name: 'Alarm', loop: true, options: { A: [['siren/storm_3_siren.ogg', 0, 16]] } },
  ]],
];

const read = ([file, from = 0, to = 600]: Cut): Float32Array => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', ROOT + file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`${file}: ${r.stderr}`);
  const all = new Float32Array(new Uint8Array(r.stdout).buffer), s = all.slice(Math.floor(from * RATE), Math.floor(to * RATE)), n = Math.min(s.length, 220);
  for (let i = 0; i < n; i++) { if (from) s[i] *= i / n; s[s.length - 1 - i] *= i / n; } return s;
};
const soften = (s: Float32Array, hz: number): Float32Array => { const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE); let a = 0, b = 0; return s.map((v) => { a += k * (v - a); b += k * (a - b); return b; }); };
const mix = (a: Float32Array, b: Float32Array, gain: number): Float32Array => Float32Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0) * gain);
/** Loudest tenth of a second, so neither side wins by being louder. */
const punch = (s: Float32Array): number => { const w = Math.min(s.length, RATE / 10); let e = 0, best = 0; for (let i = 0; i < s.length; i++) { e += s[i] ** 2; if (i >= w) e -= s[i - w] ** 2; best = Math.max(best, e); } return Math.sqrt(best / w); };
const peak = (s: Float32Array): number => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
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
