// Adds a collection to the shop.
//
//   npm run products            Adds to the site on your Cloudflare account.
//   npm run products -- --local Adds to your local copy instead.
//
// With PRINTFUL_API_KEY in .dev.vars these are real Printful garments, costs and mockups.
// Without it, the garments are sandbox blanks with drawn previews. Run it again after adding the key
// and each piece is replaced at the same address. Keys are read by the local Worker only.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const local = process.argv.includes('--local');
const PORT = 8799;
const BASE = `http://localhost:${PORT}`;
const CONFIG = 'wrangler.products.tmp.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync('artwork/collection.json')) throw new Error('artwork/collection.json is missing. Print files are kept out of the repository on purpose.');
const pieces = JSON.parse(readFileSync('artwork/collection.json', 'utf8'));
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1'));
if (!local) {
  for (const b of [...(config.kv_namespaces ?? []), ...(config.r2_buckets ?? [])]) b.remote = true;
  if (!/^https:\/\//.test(config.vars.PUBLIC_ORIGIN ?? '')) throw new Error('Set PUBLIC_ORIGIN in wrangler.jsonc to your deployed address first. Printful downloads the artwork from there.');
}
delete config.triggers;
writeFileSync(CONFIG, JSON.stringify(config));

const worker = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', CONFIG, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
for (const s of [worker.stdout, worker.stderr]) s.on('data', (d) => (log = (log + d).slice(-4000)));
const stop = () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(worker.pid), '/t', '/f'], { stdio: 'ignore' });
  else worker.kill();
  rmSync(CONFIG, { force: true });
};

async function api(path, init = {}) {
  const res = await fetch(`${BASE}/api${path}`, { ...init, headers: { Authorization: 'Bearer mock:sandbox-admin', ...init.headers } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${path}: ${body?.error?.message ?? res.status}`);
  return body;
}
const send = (path, method, body) => api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Best match first. Chosen by hand: heavy fabric, full chest print, and the colours the artwork needs. */
const WANT = {
  tee: [/comfort colors 1717/i, /heavyweight t-?shirt/i, /t-?shirt|tee/i],
  hoodie: [/cotton heritage m2580/i, /18500|hoodie|hooded/i],
  sweat: [/cotton heritage m2480/i, /18000|crew ?neck sweat/i, /sweatshirt/i],
  tote: [/ec8000/i, /eco.*tote|canvas tote/i, /tote/i],
};
// A pocket tee prints the artwork thumbnail-size on the pocket.
const NOT = /pocket|youth|kids|baby|toddler|women|crop|all-over|long sleeve|tank|zip|embroider|infant|tie-dye|dog/i;
function pickBlank(blanks, garment) {
  for (const re of WANT[garment]) {
    const hit = blanks.find((b) => re.test(`${b.brand} ${b.name}`) && !NOT.test(b.name));
    if (hit) return hit;
  }
  throw new Error(`No ${garment} found in the catalogue.`);
}

/** Same arithmetic as the studio: PayPal takes about 4.49% plus 49 cents. */
const margin = (price, cost) => (price - cost - price * 0.0449 - 0.49) / price;
function priceFor(cost, floor) {
  let p = floor;
  while (margin(p, cost) < 0.4) p += 2;
  return p;
}

const BOX = { tee: [0.31, 0.25, 0.38, 0.46], hoodie: [0.335, 0.33, 0.33, 0.28], sweat: [0.32, 0.27, 0.36, 0.45], tote: [0.29, 0.44, 0.42, 0.38] };
async function sandboxPreview(blank, color, art, garment) {
  const shirt = sharp(`public/samples/blanks/${blank.id}-${color.toLowerCase().replaceAll(' ', '-')}.webp`);
  const { width: W, height: H } = await shirt.metadata();
  const [x, y, w, h] = BOX[garment];
  const print = await sharp(`artwork/print/${art}.png`).resize(Math.round(w * W), Math.round(h * H), { fit: 'inside' }).toBuffer({ resolveWithObject: true });
  const cut = await shirt.composite([{ input: print.data, left: Math.round((x + w / 2) * W - print.info.width / 2), top: Math.round(y * H) }]).png().toBuffer();
  return { cutout: await sharp(cut).webp({ quality: 88 }).toBuffer(), preview: await sharp(cut).flatten({ background: '#e4e3df' }).webp({ quality: 86 }).toBuffer() };
}

async function run() {
  process.stdout.write('Starting a local Worker');
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 90 || worker.exitCode !== null) throw new Error(`The Worker did not start.\n${log}`);
    process.stdout.write('.');
    await sleep(1000);
  }
  console.log(local ? ' ready (local data).' : ' ready (your Cloudflare account).');

  const { blanks } = await api('/admin/blanks');
  const real = !blanks.some((b) => b.image.startsWith('/samples/'));
  console.log(real ? `Printful catalogue loaded: ${blanks.length} garments.` : 'No Printful key found, so using sandbox garments.');
  const before = (await api('/admin/products')).products;
  const done = [];

  for (const piece of pieces) {
    const same = before.filter((p) => p.title === piece.title && p.status !== 'archived');
    const isSandbox = (p) => !/^\d+$/.test(p.externalProductId);
    const finished = same.find((p) => p.status === 'active' && isSandbox(p) === !real && p.placement !== 'front_pocket' && !p.mockupUrls.some((u) => u.includes('-pocket.')) && (p.category === 'accessory') === (piece.garment === 'tote'));
    if (finished) {
      console.log(`  ${piece.title}: already there`);
      done.push(finished.id);
      continue;
    }
    const blank = (await api(`/admin/blanks/${pickBlank(blanks, piece.garment).id}`)).blank;
    const offered = [...new Set(blank.variants.map((v) => v.color))];
    let colors = piece.colors.filter((c) => offered.includes(c)).slice(0, 2);
    if (!colors.length) colors = offered.filter((o) => piece.colors.some((c) => o.toLowerCase().includes(c.toLowerCase()))).slice(0, 1);
    if (!colors.length) throw new Error(`${blank.name} does not come in ${piece.colors.join(', ')}. It comes in: ${offered.join(', ')}`);
    const cost = Math.min(...blank.variants.filter((v) => colors.includes(v.color)).map((v) => v.costUsd));
    if (!(cost > 0)) throw new Error(`No price came back for ${blank.name}.`);
    const priceUsd = priceFor(cost, piece.floor);

    const { designId } = await api('/admin/designs/upload', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: readFileSync(`artwork/print/${piece.art}.png`) });
    const form = new FormData();
    const live = same.find((p) => p.status === 'active');
    form.set('data', JSON.stringify({ designId, name: piece.title, blankId: blank.id, colors, priceUsd, ...(live ? { replaces: live.id } : {}) }));
    if (!real)
      for (const c of colors) {
        const { preview, cutout } = await sandboxPreview(blank, c, piece.art, piece.garment);
        form.set(`preview:${c}`, new File([preview], 'preview.webp', { type: 'image/webp' }));
        form.set(`cutout:${c}`, new File([cutout], 'cutout.webp', { type: 'image/webp' }));
      }
    // New artwork can take a moment to be readable everywhere.
    if (!local) await sleep(real ? 8000 : 1500);
    let { product, pending } = await api('/admin/products/generate', { method: 'POST', body: form });
    for (let i = 0; pending && i < 40; i++) {
      await sleep(6000);
      ({ product, pending } = await api(`/admin/products/${product.id}/refresh-mockups`, { method: 'POST' }));
    }
    if (pending) throw new Error(`Printful is still making mockups for ${piece.title}. Finish it in the studio under Products.`);
    await send(`/admin/products/${product.id}`, 'PATCH', {
      shortSummary: piece.summary,
      description: piece.description,
      seoTitle: piece.seoTitle,
      seoDescription: piece.seoDescription,
      suits: piece.suits ?? 'any',
      status: 'active',
    });
    if (live) await send(`/admin/products/${live.id}`, 'PATCH', { status: 'archived' }).then(() => send(`/admin/products/${product.id}`, 'PATCH', { status: 'active' }));
    done.push(product.id);
    console.log(`  ${piece.title}: ${blank.name}, ${colors.join(' and ')}, $${priceUsd} (costs $${cost.toFixed(2)}, ${Math.round(margin(priceUsd, cost) * 100)}% margin)`);
  }

  // The built-in examples make way for the real collection.
  if (real) for (const p of before) if (!done.includes(p.id) && p.status === 'active' && p.externalProductId.startsWith('sample-')) await send(`/admin/products/${p.id}`, 'PATCH', { status: 'archived' });
  console.log(`Done. ${done.length} pieces on sale.`);
}

let code = 0;
try {
  await run();
} catch (e) {
  console.error(`\n${e.message}`);
  code = 1;
} finally {
  stop();
}
process.exit(code);
