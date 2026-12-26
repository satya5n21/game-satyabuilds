/** A stand-in for a person: walks, looks and clicks with real key and mouse events. */
import { strict as assert } from 'node:assert';
import { type Browser, sleep } from './browser.ts';

export function person(b: Browser, out?: string) {
  let mx = 960, my = 540;
  const done = (name: string, detail = ''): void => { console.log(`ok   ${name}${detail ? ` (${detail})` : ''}`); };
  const get = <T>(code: string): Promise<T> => b.run<T>(`const a = bdz, g = a.sim, p = g.player, h = p.hands, me = a.profile; return ${code}`);
  const shot = async (n: string): Promise<void> => { if (out) await b.shot(`${out}/${n}.jpg`); };
  /** Centre of the first visible element that fits, by selector and by how its text starts. */
  const spot = async (sel: string, text = ''): Promise<[number, number]> => {
    for (let i = 0; i < 25; i++) { const r = await b.run<[number, number] | null>(`const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length && x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`); if (r) return r; await sleep(80); }
    throw new Error(`nothing like ${sel} "${text}" on screen`);
  };
  const at = async (x: number, y: number): Promise<void> => { mx = Math.round(x); my = Math.round(y); await b.mouse('mouseMoved', mx, my); };
  const click = async (text: string, sel = 'button'): Promise<void> => { await at(...(await spot(sel, text))); await b.mouse('mousePressed', mx, my, 'left'); await b.mouse('mouseReleased', mx, my, 'left'); await sleep(160); };
  const drag = async (from: [number, number], to: [number, number]): Promise<void> => { await at(...from); await b.mouse('mousePressed', mx, my, 'left'); for (let i = 1; i <= 6; i++) { await at(from[0] + ((to[0] - from[0]) * i) / 6, from[1] + ((to[1] - from[1]) * i) / 6); await sleep(20); } await b.mouse('mouseReleased', mx, my, 'left'); await sleep(160); };
  const playing = (place: string): Promise<void> => b.until(`bdz.mode === "play" && bdz.place === "${place}" && document.pointerLockElement`, 20);
  const face = async (x: number, y: number, z: number): Promise<void> => {
    for (let i = 0; i < 40; i++) {
      const [dy, dp, k] = await get<[number, number, number]>(`(() => { const e = p.eye(), dx = ${x} - e.x, dY = ${y} - e.y, dz = ${z} - e.z, w = Math.atan2(-dx, -dz) - p.yaw; return [Math.atan2(Math.sin(w), Math.cos(w)), Math.atan2(dY, Math.hypot(dx, dz)) - p.pitch, 0.0021 * a.settings.sensitivity]; })()`);
      if (Math.abs(dy) < 0.006 && Math.abs(dp) < 0.006) return;
      const c = (v: number): number => Math.max(-300, Math.min(300, Math.round(v))); mx += c(-dy / k); my += c(-dp / k); await b.mouse('mouseMoved', mx, my); await sleep(40);
    }
  };
  /** Walks along the game's own navigation path, correcting the view on the way like a person would. */
  const walkTo = async (x: number, z: number, near: number): Promise<void> => {
    const path = await get<number[][] | null>(`(() => { const q = g.nav.path(p.pos, g.nav.pos(g.nav.nearest({ x: ${x}, y: p.pos.y, z: ${z} }))); return q && q.map((n) => [n.x, n.z]); })()`); assert.ok(path, `no path to ${x}, ${z}`);
    const stops = [...path.slice(1, -1), [x, z]];
    for (const [i, [sx, sz]] of stops.entries()) {
      const close = i === stops.length - 1 ? near : 0.35; let ok = false;
      for (let n = 0; n < 60 && !ok; n++) {
        const gap = `Math.hypot(p.pos.x - ${sx}, p.pos.z - ${sz})`; if (await get<boolean>(`${gap} < ${close}`)) { ok = true; break; }
        await face(sx, await get<number>('p.eye().y'), sz); await b.key('KeyW', true); for (let k = 0; k < 8 && !ok; k++) { await sleep(25); ok = await get<boolean>(`${gap} < ${close}`); } await b.key('KeyW', false);
      }
      assert.ok(ok, `could not walk to ${sx}, ${sz}`);
    }
    await sleep(150);
  };
  const station = async (kind: string, from?: [number, number]): Promise<void> => {
    if (from) await walkTo(from[0], from[1], 0.4);
    const s = await get<number[]>(`(() => { const s = g.level.stations.find((x) => x.kind === '${kind}').pos; return [s.x, s.y, s.z]; })()`);
    await face(s[0], s[1], s[2]); await sleep(120); assert.equal(await get('g.target?.station?.kind'), kind, `looking at ${kind}`); await b.tap('KeyF'); await b.until('bdz.mode === "screen"', 3); await sleep(150);
  };
  /** Skips a long walk: stands next to a point, on the walkable floor with a clear view of it. */
  const beside = async (code: string): Promise<number[]> => {
    const q = await b.run<number[] | null>(`const g = bdz.sim, t = ${code}; for (let r = 0.9; r < 1.6; r += 0.2) for (let i = 0; i < 16; i++) { const q = g.nav.pos(g.nav.nearest({ x: t.x + Math.cos(i * 0.393) * r, y: t.y - 0.7, z: t.z + Math.sin(i * 0.393) * r })); if (Math.hypot(q.x - t.x, q.z - t.z) < 1.7 && Math.abs(q.y - t.y) < 1.8 && g.world.clear({ x: q.x, y: q.y + 1.62, z: q.z }, { x: t.x, y: t.y + 0.06, z: t.z }, 2)) { Object.assign(g.player.pos, q); return [t.x, t.y, t.z]; } } return null`);
    assert.ok(q, `no place to stand next to ${code}`); await sleep(120); return q;
  };
  const loot = (code: string): Promise<number> => get<number>(`(() => { const s = ${code}; return s.items.reduce((n, i) => n + i.n, 0); })()`);
  const boot = async (): Promise<void> => { await b.until('window.bdz && bdz.mode === "title" && !document.querySelector(".loading:not(.gone)")', 60); await sleep(700); };
  const leaveBy = async (): Promise<void> => {
    const e = await get<number[]>('(() => { const e = g.mission.exits.find((q) => g.mission.isOpen(q)).pos; return [e.x, e.y, e.z]; })()');
    await b.run(`const g = bdz.sim, e = g.mission.exits.find((q) => g.mission.isOpen(q)).pos, far = g.nav.within(e, 6, 0.5).map((n) => g.nav.pos(n)).filter((q) => Math.hypot(q.x - e.x, q.z - e.z) > 4.2 && g.world.clear({ x: q.x, y: q.y + 0.6, z: q.z }, { x: e.x, y: e.y + 0.6, z: e.z }, 1))[0]; Object.assign(g.player.pos, far)`);
    await sleep(150); await walkTo(e[0], e[2], 1);
  };
  /** Presses the left button where the pointer is. */
  const press = async (): Promise<void> => { await b.mouse('mousePressed', mx, my, 'left'); await b.mouse('mouseReleased', mx, my, 'left'); await sleep(160); };
  const button = (down: boolean): Promise<unknown> => b.mouse(down ? 'mousePressed' : 'mouseReleased', mx, my, 'left');
  return { button, done, get, shot, spot, at, click, press, drag, playing, face, walkTo, station, beside, loot, boot, leaveBy };
}
