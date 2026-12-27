// Prints how the stand-in player fares at each skill level. Run: node tests/balance.mjs
import { newGame, step } from '../src/rules.ts'
import { makeBot } from './bot.mjs'
const seeded = (n) => () => (n = (n * 16807) % 2147483647) / 2147483647
for (const slip of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.7]) {
  const runs = Array.from({ length: 40 }, (_, i) => {
    const s = newGame(i + 1), bot = makeBot({ slip, random: seeded(i + 9) })
    s.phase = 'playing'
    while (s.phase === 'playing' && s.time < 900) step(s, bot(s))
    return s
  })
  const won = runs.filter(s => s.phase === 'won')
  const mean = (list, f) => list.length ? (list.reduce((a, s) => a + f(s), 0) / list.length).toFixed(1) : '-'
  console.log(`misses ${slip * 100}% of cues: won ${won.length}/40, win time ${mean(won, s => s.time)} s, hits ${mean(runs, s => s.hits)}, topples ${mean(runs, s => s.topples)}`)
}
