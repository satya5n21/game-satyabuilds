import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Drives the game in an installed Edge or Chrome with a throwaway profile, for tests that need a real GPU,
 * real frame times or real input. Uses the DevTools protocol directly, so nothing has to be installed.
 */
const FOUND = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(existsSync);

export interface BrowserOptions { width?: number; height?: number; /** Do not wait for the display, to measure headroom. */ uncapped?: boolean }

export class Browser {
  readonly problems: string[] = [];
  private child!: ChildProcess; private dir!: string; private ws!: WebSocket; private id = 0; private waiting = new Map<number, { ok: (v: never) => void; no: (e: Error) => void }>();

  static async open(url: string, o: BrowserOptions = {}): Promise<Browser> {
    if (!FOUND) throw new Error('No Edge or Chrome found');
    const b = new Browser(), w = o.width ?? 1920, h = o.height ?? 1080;
    b.dir = mkdtempSync(join(tmpdir(), 'bdz-'));
    b.child = spawn(FOUND, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${b.dir}`, `--window-size=${w},${h}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--force_high_performance_gpu', '--autoplay-policy=no-user-gesture-required', ...(o.uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), 'about:blank'], { stdio: 'ignore' });
    const file = join(b.dir, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !existsSync(file); i++) await sleep(100);
    const port = readFileSync(file, 'utf8').split('\n')[0], tabs = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
    b.ws = new WebSocket(tabs.find((t) => t.type === 'page')!.webSocketDebuggerUrl);
    await new Promise((ok, no) => { b.ws.onopen = ok; b.ws.onerror = no; });
    b.ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      if (d.id) { const p = b.waiting.get(d.id); b.waiting.delete(d.id); if (d.error) p?.no(new Error(d.error.message)); else p?.ok(d.result as never); }
      else if (d.method === 'Runtime.exceptionThrown') b.problems.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
      else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) b.problems.push(`${d.params.type}: ${d.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(' ').slice(0, 400)}`);
      else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') b.problems.push(`log: ${d.params.entry.text} ${d.params.entry.url ?? ''}`);
    };
    await b.send('Runtime.enable'); await b.send('Log.enable'); await b.send('Page.enable');
    await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    // Without focus a headless page may not capture the mouse.
    await b.send('Page.bringToFront'); await b.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await b.send('Page.navigate', { url });
    return b;
  }

  send<T = unknown>(method: string, params: object = {}): Promise<T> { const id = ++this.id; return new Promise<T>((ok, no) => { this.waiting.set(id, { ok: ok as never, no }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async run<T = unknown>(code: string): Promise<T> {
    const r = await this.send<{ result: { value: T }; exceptionDetails?: { text: string; exception?: { description?: string } } }>('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async until(code: string, seconds = 40): Promise<void> { for (let i = 0; i < seconds * 5; i++) { if (await this.run<boolean>(`return !!(${code})`).catch(() => false)) return; await sleep(200); } throw new Error(`Timed out waiting for ${code}. ${this.problems.join('; ')}`); }
  async shot(file: string): Promise<void> { const r = await this.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); writeFileSync(file, Buffer.from(r.data, 'base64')); }
  async key(code: string, down: boolean): Promise<void> { const letter = code.startsWith('Key') ? code.slice(3).toLowerCase() : code.startsWith('Digit') ? code.slice(5) : code === 'Space' ? ' ' : code; await this.send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: letter, windowsVirtualKeyCode: code === 'Escape' ? 27 : code === 'Tab' ? 9 : letter.length === 1 ? letter.toUpperCase().charCodeAt(0) : 16 }); }
  async tap(code: string, ms = 60): Promise<void> { await this.key(code, true); await sleep(ms); await this.key(code, false); }
  async mouse(type: 'mousePressed' | 'mouseReleased' | 'mouseMoved', x: number, y: number, button: 'none' | 'left' | 'right' = 'none'): Promise<void> { await this.send('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mousePressed' ? (button === 'right' ? 2 : 1) : 0, clickCount: type === 'mouseMoved' ? 0 : 1 }); }

  async close(): Promise<void> { await this.send('Browser.close').catch(() => {}); await Promise.race([new Promise((r) => this.child.once('exit', r)), sleep(3000)]); if (this.child.exitCode === null) this.child.kill(); await sleep(300); try { rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows may still hold a file; it is only a temp folder */ } }
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
