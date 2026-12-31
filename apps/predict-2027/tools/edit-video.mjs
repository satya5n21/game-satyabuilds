// Joins the recorded scenes into one X-ready MP4: node tools/edit-video.mjs <film folder> <out.mp4>
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
const [dir, out] = process.argv.slice(2), scenes = [1, 2, 3, 4], input = [], filter = [];
scenes.forEach((s, i) => {
  const d = `${dir}/scene${s}`, m = JSON.parse(readFileSync(`${d}/meta.json`)), t = m.seconds.toFixed(3);
  input.push('-f', 'concat', '-safe', '0', '-i', `${d}/list.txt`);
  if (existsSync(`${d}/audio.webm`)) input.push('-i', `${d}/audio.webm`); else input.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
  const ms = Math.round(m.audioOffset * 1000) - 240 /* measured recorder delay */, shift = ms >= 0 ? `adelay=${ms}:all=1` : `atrim=start=${-ms / 1000},asetpts=PTS-STARTPTS`;
  filter.push(`[${i * 2}:v]fps=60,scale=1080:1216:flags=lanczos,setsar=1,format=yuv420p,trim=duration=${t},setpts=PTS-STARTPTS[v${i}]`);
  filter.push(`[${i * 2 + 1}:a]aresample=48000,aformat=channel_layouts=stereo,${shift},apad,atrim=duration=${t},afade=t=out:st=${(m.seconds - 0.12).toFixed(3)}:d=0.12,asetpts=PTS-STARTPTS[a${i}]`);
});
filter.push(`${scenes.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${scenes.length}:v=1:a=1[v][m]`, '[m]loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[a]');
execFileSync('ffmpeg', ['-v', 'error', '-y', ...input, '-filter_complex', filter.join(';'), '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-maxrate', '14M', '-bufsize', '28M', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: 'inherit' });
