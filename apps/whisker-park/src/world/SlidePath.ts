import { CatmullRomCurve3, Vector3 } from 'three'

export const slidePath = new CatmullRomCurve3([
  new Vector3(0, 1.98, .78), new Vector3(0, 1.87, 1.32), new Vector3(0, 1.15, 2.24),
  new Vector3(0, .44, 3.26), new Vector3(0, .32, 3.92),
])

// Use the same longitudinal samples as the rendered channel.
const samples = slidePath.getPoints(28)
export function slideHeight(_x: number, z: number) {
  let i = 1
  while (i < samples.length - 1 && samples[i].z < z) i++
  const a = samples[i - 1], b = samples[i]
  return a.y + (b.y - a.y) * (z - a.z) / (b.z - a.z)
}
