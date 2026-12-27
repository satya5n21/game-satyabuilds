// A stand-in player. It only uses what a person can see, reacts late, and slips up at the given rate.
export function makeBot({ slip = 0, random = Math.random } = {}) {
  let cue = '', plan = true, wait = 0, last = ''
  return (s) => {
    const { pim: p, boss: b } = s
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 1
    const out = { mx: 0, mz: 0, swingHeld: false, swing: false, counter: false, dodge: false, gadget: false, swap: false }
    const decide = (key) => { if (cue !== key) { cue = key; plan = random() >= slip } return plan }
    wait = Math.max(0, wait - 1)
    const press = (name) => { if (!wait || (last === 'swing' && name !== 'swing')) { out[name] = true; wait = 12; last = name } }
    const side = () => { out.mx = -dz / d; out.mz = dx / d }
    const near = b.mode === 'toppled' ? 9.8 : 4.6
    if (d > near) { out.mx = dx / d; out.mz = dz / d }
    const slab = s.slabs.find(o => !o.back)
    if (slab) {
      const gap = Math.hypot(slab.x - p.x, slab.z - p.z)
      if (gap < 4 && slab.age > 0.45 && decide('slab' + s.counters + s.hits)) press('counter')
      return out
    }
    const star = s.stars.find(o => o.t < 0.3 && Math.hypot(o.x - p.x, o.z - p.z) < 2.2)
    if (star) { if (decide('star' + star.x)) { side(); press('dodge') } return out }
    const wave = s.waves.find(w => !w.hit && w.r > 0 && d - w.r > 0 && d - w.r < 1.6)
    if (wave) { if (decide('wave' + s.time.toFixed(0))) press('dodge'); return out }
    if (b.mode === 'windup') {
      if (b.t < 0.2 && decide('w' + b.count + b.chain)) {
        if (b.attack === 'sweep') press('counter')
        else if (b.attack === 'slam') { side(); press('dodge') }
      }
      if (b.t < 0.55) return out
    }
    if (b.mode !== 'shed' && d < near + 1.4 && p.action === 'none') press('swing')
    return out
  }
}
