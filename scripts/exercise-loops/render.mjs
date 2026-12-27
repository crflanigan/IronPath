/**
 * Draws the moving exercise pictures.
 *
 *   node scripts/exercise-loops/render.mjs            every exercise below
 *   node scripts/exercise-loops/render.mjs push-up    only the ones named
 *
 * The figures are from TalktoFit 3D Exercises (see
 * client/public/third-party-notices.txt), a 3D player that needs three.js and
 * about 15 MB of models for the exercises here. Every phone keeps the whole
 * app for offline use, so what ships is pictures of it instead: this opens the
 * project's public demo, steps through one repetition and saves it as a loop.
 *
 * Each exercise becomes four files: a loop and a still for light mode, and the
 * same for dark. Video has no transparency, so the background is painted in,
 * in the colour of the card it sits on (`--card` in client/src/index.css).
 *
 * The demo has no version of some of our exercises. Those are written in
 * moves.py and start with `ironpath-`. Drawing them needs a checkout of the
 * project, Python 3.10 and numpy:
 *
 *   git clone https://github.com/cihataykas/talktofit-3d-exercises
 *   TALKTOFIT=<that folder> node scripts/exercise-loops/render.mjs
 *
 * Needs ffmpeg with libx264 and libwebp. It draws whatever version the demo is serving, so
 * look at the results before committing them, and update the version named in
 * the notices.
 */
import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

const DEMO = 'https://cihataykas.github.io/talktofit-3d-exercises/';
const ROOT = path.resolve(import.meta.dirname, '../..');
const LOOPS = path.join(ROOT, 'client/public/exercise-loops');

/**
 * Black cables and plates disappear on the dark card, so there the darkest
 * parts of the drawing are lifted. The light parts are left as they are.
 */
const LIFT = "'min(255,val+62*pow(1-val/255,2))'";
/**
 * Say what the colours are. With any of these missing, Safari's engine guesses
 * wrong and the background comes out grey instead of matching the card.
 */
const LABELS = 'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=iec61966-2-1';
const THEMES = {
  light: { card: '0xffffff', drawing: 'null' },
  dark: { card: '0x131920', drawing: `lutrgb=r=${LIFT}:g=${LIFT}:b=${LIFT}` },
};

/** The player's canvas. It draws at twice this, which leaves room to crop. */
const STAGE = { width: 640, height: 800 };
const WIDTH = 540;
const WORKERS = 6;

/**
 * Our picture name, and the demo's exercise. `focus` is the part of the stage
 * to keep, as [left, top, right, bottom] from 0 to 1, for the ones where the
 * machine would otherwise leave the person tiny.
 */
const EXERCISES = {
  '1-arm-curl-with-twist': { id: 'dumbbell-standing-single-arm-curl' },
  '45-degree-leg-press': { id: 'machine-leg-press' },
  'abductor': { id: 'machine-hip-abduction' },
  'adductor': { id: 'machine-hip-adduction' },
  'adjustable-cable-crossover': { id: 'cable-high-to-low-fly', focus: [0.27, 0.27, 0.73, 0.79] },
  'bar-curl': { id: 'barbell-curl' },
  'bent-over-rear-deltoid': { id: 'dumbbell-seated-rear-delt-fly' },
  'body-squat': { id: 'bodyweight-squat' },
  'cable-front-deltoid-raise': { id: 'cable-front-raise' },
  'close-grip-pulldown': { id: 'ironpath-close-grip-pulldown' },
  'cross-leg-crunch': { id: 'ironpath-cross-leg-crunch' },
  'crunch': { id: 'crunches' },
  'glute-machine': { id: 'glute-kickback-machine' },
  'jack-knife': { id: 'v-up' },
  'high-pulley-kick-back': { id: 'ironpath-high-pulley-kick-back' },
  'kick-back': { id: 'dumbbell-tricep-kickback' },
  'knee-raise': { id: 'captains-chair-knee-raise' },
  'lateral-raise': { id: 'dumbbell-lateral-raise' },
  'lateral-raise-machine': { id: 'machine-lateral-raise' },
  'legs-up-vertical-crunch': { id: 'ironpath-legs-up-vertical-crunch' },
  'low-pulley-1-arm-curl': { id: 'ironpath-low-pulley-one-arm-curl' },
  'low-pulley-straight-bar-curl': { id: 'cable-bar-curl' },
  'pec-fly': { id: 'machine-pec-fly' },
  'preacher-curl': { id: 'ironpath-preacher-curl' },
  'push-up': { id: 'push-up' },
  'reverse-crunch': { id: 'reverse-crunch' },
  'seated-back-extension': { id: 'machine-back-extension' },
  'seated-calf-raise': { id: 'machine-seated-calf-raise' },
  'seated-chest-press': { id: 'machine-chest-press' },
  'seated-dip': { id: 'machine-dips' },
  'seated-lateral-raise': { id: 'dumbbell-seated-lateral-raises' },
  'seated-leg-curl': { id: 'seated-leg-curl' },
  'seated-leg-extension': { id: 'machine-leg-extension' },
  'seated-leg-press': { id: 'machine-horizontal-leg-press', focus: [0.34, 0.27, 0.9, 0.78] },
  'seated-row': { id: 'machine-seated-cable-row', focus: [0.3, 0.3, 0.9, 0.82] },
  'seated-shoulder-press': { id: 'selectorized-overhead-press-machine' },
  'seated-shrug': { id: 'dumbbell-seated-shrug' },
  'side-oblique-crunch': { id: 'ironpath-side-oblique-crunch' },
  'side-oblique-knee-raise': { id: 'ironpath-side-oblique-knee-raise' },
  'side-oblique-leg-raise': { id: 'ironpath-side-oblique-leg-raise' },
  'standing-1-leg-calf-raise': { id: 'dumbbell-single-leg-calf-raise' },
  'standing-barbell-shrug': { id: 'barbell-shrug' },
  'standing-calf-raise': { id: 'ironpath-standing-calf-raise' },
  'standing-shrug': { id: 'dumbbell-shrug' },
  'standing-wrist-curl-with-extension': { id: 'ironpath-standing-wrist-curl', focus: [0.2, 0.02, 0.8, 0.62] },
  'straight-bar-pushdown': { id: 'cable-bar-pushdown' },
  'straight-leg-thrust': { id: 'ironpath-straight-leg-thrust' },
  'v-bar-pushdown': { id: 'machine-cable-v-bar-push-downs' },
  'wide-grip-pulldown': { id: 'wide-grip-lat-pulldown' },
};

/** Runs in the demo page. Everything it needs has to arrive as an argument. */
function installCamera({ width }) {
  const stage = document.getElementById('stage');
  const time = document.getElementById('time');
  const frame = () => new Promise(done => requestAnimationFrame(done));

  // The drawing is only there to copy during the frame that drew it.
  const seek = async at => {
    const to = () => {
      time.value = String(at);
      time.dispatchEvent(new Event('input'));
    };
    to();
    await frame();
    await frame();
    to();
    await frame();
  };

  /** The part of the stage anything is ever drawn on, over the whole loop. */
  window.measure = async () => {
    const small = new OffscreenCanvas(160, 200);
    const pen = small.getContext('2d', { willReadFrequently: true });
    let [left, top, right, bottom] = [160, 200, 0, 0];
    // Every fourth frame finds the edges to within the margin left round them.
    for (let at = 0; at <= Number(time.max); at += 4) {
      await seek(at);
      pen.clearRect(0, 0, 160, 200);
      pen.drawImage(stage, 0, 0, 160, 200);
      const { data } = pen.getImageData(0, 0, 160, 200);
      for (let i = 3, n = 0; i < data.length; i += 4, n++) {
        if (data[i] < 40) continue;
        const [x, y] = [n % 160, Math.floor(n / 160)];
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    }
    return [left / 160, top / 200, right / 160, bottom / 200];
  };

  window.shoot = async (at, [left, top, right, bottom]) => {
    await seek(at);
    const [w, h] = [(right - left) * stage.width, (bottom - top) * stage.height];
    const out = document.createElement('canvas');
    out.width = width;
    out.height = Math.round((width * h) / w / 2) * 2;
    const pen = out.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(stage, left * stage.width, top * stage.height, w, h, 0, 0, out.width, out.height);
    return out.toDataURL('image/png').split(',')[1];
  };
}

/**
 * Room around the drawing, and a shape between a square-ish landscape and a
 * portrait: a push-up should not sit in a tall empty box, nor a standing curl
 * fill the whole screen.
 */
function frameUp([left, top, right, bottom], { margin = 0.03, widest = 4 / 3, tallest = 4 / 5 } = {}) {
  let [w, h] = [(right - left) * STAGE.width, (bottom - top) * STAGE.height];
  const [x, y] = [((left + right) / 2) * STAGE.width, ((top + bottom) / 2) * STAGE.height];
  w += 2 * margin * STAGE.width;
  h += 2 * margin * STAGE.width;
  if (w / h > widest) h = w / widest;
  if (w / h < tallest) w = h * tallest;
  return [(x - w / 2) / STAGE.width, (y - h / 2) / STAGE.height, (x + w / 2) / STAGE.width, (y + h / 2) / STAGE.height];
}

const ffmpeg = (...args) => promisify(execFile)('ffmpeg', ['-y', '-v', 'error', ...args]);

async function draw(page, name, { id, focus, still = 0.42 }) {
  await page.evaluate(next => {
    const play = document.getElementById('play');
    if (play.textContent === 'Pause') play.click();
    document.getElementById('frame').textContent = '';
    location.hash = `${next}/male`;
  }, id);
  await page.waitForFunction(() => document.getElementById('frame').textContent !== '', null, { timeout: 30_000 });
  // The demo opens its first exercise for an address it does not know.
  const shown = await page.evaluate(() => document.querySelector('#list [aria-current]')?.dataset.id);
  if (shown !== id) throw new Error(`the demo has no exercise called ${id}`);

  const box = frameUp(focus ?? (await page.evaluate(() => window.measure())));
  const frames = await page.evaluate(() => Number(document.getElementById('time').max) + 1);
  // The loop starts on the pose the still shows, so one takes over from the
  // other without a jump. It is a loop, so it can start anywhere.
  const first = Math.round(frames * still);
  const dir = mkdtempSync(path.join(tmpdir(), 'exercise-loop-'));
  try {
    for (let i = 0; i < frames; i++) {
      const png = await page.evaluate(([f, b]) => window.shoot(f, b), [(first + i) % frames, box]);
      writeFileSync(path.join(dir, `${String(i).padStart(3, '0')}.png`), Buffer.from(png, 'base64'));
    }
    for (const [theme, { card, drawing }] of Object.entries(THEMES)) {
      const paint = `[0]${drawing},split[a][b];[a]drawbox=c=${card}:t=fill:replace=1[card];[card][b]overlay=format=rgb`;
      const input = ['-framerate', '30', '-i', path.join(dir, '%03d.png')];
      const to = path.join(LOOPS, `${name}-${theme}`);
      await ffmpeg(...input, '-filter_complex', `${paint},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,${LABELS}`,
        '-c:v', 'libx264', '-profile:v', 'main', '-crf', '29', '-preset', 'veryslow', '-tune', 'animation',
        '-movflags', '+faststart', `${to}.mp4`);
      await ffmpeg(...input, '-filter_complex', paint, '-frames:v', '1', '-c:v', 'libwebp', '-q:v', '72', `${to}.webp`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const asked = process.argv.slice(2);
for (const name of asked) if (!EXERCISES[name]) throw new Error(`${name} is not in the list`);
const queue = Object.entries(EXERCISES).filter(([name]) => !asked.length || asked.includes(name));

/** Builds moves.py, and has the demo play the result as if it were its own. */
function addOurs() {
  const checkout = process.env.TALKTOFIT;
  if (!checkout) throw new Error('some of these are ours: set TALKTOFIT, as described at the top of this file');
  const data = path.join(checkout, 'data');
  copyFileSync(path.join(import.meta.dirname, 'moves.py'), path.join(checkout, 'motions/sets/t_ironpath.py'));
  mkdirSync(path.join(data, 'clips'), { recursive: true });
  execFileSync('python3', ['motions/build.py', 'set:t_ironpath'], { cwd: checkout, stdio: 'inherit', env: { ...process.env, GOOD: '1' } });
  const ours = JSON.parse(readFileSync(path.join(data, 'catalog.json'), 'utf8')).filter(e => e.id.startsWith('ironpath-'));
  return async page => {
    await page.route('**/catalog.json', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: [...(await response.json()), ...ours] });
    });
    await page.route(/\/(clips|equipment)\//, route => {
      const file = path.join(data, ...new URL(route.request().url()).pathname.split('/').slice(-2));
      return existsSync(file) ? route.fulfill({ body: readFileSync(file) }) : route.continue();
    });
  };
}

const prepare = queue.some(([, { id }]) => id.startsWith('ironpath-')) ? addOurs() : async () => {};
mkdirSync(LOOPS, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
let failed = 0;
await Promise.all(
  Array.from({ length: Math.min(WORKERS, queue.length) }, async () => {
    // Reduced motion stops the demo's camera from drifting round the figure.
    const page = await browser.newPage({ viewport: STAGE, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    await prepare(page);
    await page.goto(DEMO);
    await page.addStyleTag({
      content: `#stage { position: fixed !important; inset: 0 !important; width: ${STAGE.width}px !important; height: ${STAGE.height}px !important; z-index: 9 }`,
    });
    await page.waitForFunction(() => document.getElementById('frame').textContent !== '');
    await page.evaluate(installCamera, { width: WIDTH });
    for (let next = queue.shift(); next; next = queue.shift()) {
      try {
        await draw(page, ...next);
        console.log(`drew ${next[0]}`);
      } catch (error) {
        failed += 1;
        console.error(`${next[0]}: ${error.message}`);
      }
    }
  }),
);
await browser.close();
process.exitCode = failed ? 1 : 0;
