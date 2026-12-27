/** Downloads the CC0 source files from Poly Haven into assets-raw/ and checks each against its published checksum. `node tools/fetch-assets.ts` */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const OUT = join(import.meta.dirname, '../assets-raw'), HEADERS = { 'user-agent': 'asset-fetch/1.0' };
export const TEXTURES = ['asphalt_02', 'concrete_pavement_02', 'red_brick_03', 'damaged_plaster', 'rusty_painted_metal', 'worn_corrugated_iron'];
export const MODELS = ['concrete_road_barrier_02', 'covered_car', 'rollershutter_door', 'exterior_aircon_unit', 'trashbag', 'Barrel_02', 'wooden_crate_02', 'cardboard_box_01', 'old_tyre', 'weed_plant_02', 'water_manhole_cover'];

interface Remote { url: string; size: number; md5: string; include?: Record<string, Remote> }
const md5 = (b: Buffer): string => createHash('md5').update(b).digest('hex');
let bytes = 0;
async function get(r: Remote, to: string): Promise<void> {
  if (new URL(r.url).hostname !== 'dl.polyhaven.org') throw new Error(`unexpected host ${r.url}`);
  if (existsSync(to) && md5(readFileSync(to)) === r.md5) { bytes += r.size; return; }
  const res = await fetch(r.url, { headers: HEADERS }); if (!res.ok) throw new Error(`${res.status} ${r.url}`);
  const b = Buffer.from(await res.arrayBuffer()); if (md5(b) !== r.md5) throw new Error(`checksum differs: ${r.url}`);
  mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, b); bytes += b.length;
}
const info = async (id: string): Promise<any> => (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: HEADERS })).json();

for (const id of TEXTURES) { const f = await info(id); await Promise.all(['Diffuse', 'nor_gl', 'arm'].map((k) => get(f[k]['2k'].jpg, join(OUT, id, `${k}.jpg`)))); console.log('ok', id); }
for (const id of MODELS) {
  const g = (await info(id)).gltf['1k'].gltf as Remote; await get(g, join(OUT, id, `${id}.gltf`));
  for (const [path, r] of Object.entries(g.include ?? {})) { if (path.includes('..') || path.startsWith('/')) throw new Error(`bad path ${path}`); await get(r, join(OUT, id, path)); }
  console.log('ok', id);
}
console.log(`${(bytes / 1e6).toFixed(1)} MB`);
