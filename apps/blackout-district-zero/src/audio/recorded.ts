import type { Bank } from './synth.ts';

/** Sample at which the file's opening click sits. Clip positions count from it, so silence added by a decoder does not matter. */
export const MARK = 4410;
/** Each clip: first sample after the mark, length in samples, volume. */
export interface ClipFile { length: number; clips: Record<string, [from: number, length: number, gain: number][]> }

/** Cuts the decoded file into the sounds it holds. */
export function cutClips(file: ClipFile, all: Float32Array): Bank {
  let mark = 0; for (let i = 0; i < Math.min(all.length, MARK * 3); i++) if (Math.abs(all[i]) > Math.abs(all[mark])) mark = i;
  const bank: Bank = new Map();
  for (const [key, clips] of Object.entries(file.clips)) bank.set(key, clips.map(([from, length, gain]) => {
    if (mark + from + length > all.length) throw new Error(`The sound file is too short for ${key}`);
    return all.slice(mark + from, mark + from + length).map((v) => v * gain);
  }));
  return bank;
}
