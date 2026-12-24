import './ui/style.css';
import { App } from './app.ts';
import { Bot } from './sim/bot.ts';
import { warmHud } from './ui/hud.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!, ui = document.querySelector<HTMLElement>('#ui')!;

const cover = document.createElement('div'), text = document.createElement('p'), bar = document.createElement('div'), fill = document.createElement('div');
cover.className = 'loading'; bar.className = 'bar'; fill.className = 'fill'; bar.append(fill); cover.append(text, bar); ui.append(cover);

function fail(message: string): void { bar.remove(); text.textContent = message; cover.classList.remove('gone'); if (!cover.isConnected) ui.append(cover); }

const step = async (part: number, label: string): Promise<void> => {
  text.textContent = label; fill.style.transform = `scaleX(${part})`;
  // Give the browser a moment to paint before the next blocking step. The timer covers hidden tabs.
  await new Promise<void>((done) => { let once = false; const go = (): void => { if (!once) { once = true; done(); } }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 120); });
};

canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('The graphics driver stopped responding. Reload the page to continue.'); });

let app: App | null = null;
try { app = new App(canvas); } catch { fail('This game needs WebGL 2. Turn on hardware acceleration in the browser settings, or try another browser.'); }
if (app) {
  const a = app;
  try {
    const cool = warmHud(ui); await a.load(ui, step); cool();
    fill.style.transform = 'scaleX(1)'; cover.classList.add('gone'); setTimeout(() => cover.remove(), 700);
    if (import.meta.env.DEV) {
      Object.assign(window, { bdz: a, dev: (await import('./dev.ts')).devTools(a, canvas) });
      const bot = new URLSearchParams(location.search).get('bot'); if (bot !== null) await a.startBot(new Bot(), bot === 'district' ? 'district' : 'yard');
    }
  } catch (e) { console.error(e); fail(`The game could not start. ${e instanceof Error ? e.message : ''}`); }
}
