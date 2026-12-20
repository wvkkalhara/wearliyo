import { ExternalLink, RotateCw, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { PadToggle } from '@/components/Garment';
import { Empty, Field, Go, Loading, Sheet, usePage } from '@/components/ui';
import { api, type Blank, type BlankDetail } from '@/lib/api';
import { usd } from '@/lib/currency';
import { canvasOf, toBlob } from '@/lib/imageCompress';
import { loadProducts, toast, useApp } from '@/lib/store';
import type { StudioOrder } from '@/lib/types';
import { marginUsd } from '@/shared/pricing';
import { productImage } from '@/shared/sampleCatalog';
import type { OrderStatus, Product } from '@/shared/schemas';
import { STATUS } from './Orders';

const TABS = [
  { to: '/admin', key: 'products', label: 'Products' },
  { to: '/admin/new', key: 'new', label: 'New product' },
  { to: '/admin/orders', key: 'orders', label: 'Orders' },
  { to: '/admin/log', key: 'log', label: 'Log' },
];
const fail = (e: unknown) => toast((e as Error).message);

export default function Admin() {
  usePage('Studio');
  const { tab = 'products' } = useParams();
  const session = useApp((s) => s.session);
  const ready = useApp((s) => s.sessionReady);
  const mock = useApp((s) => s.boot?.mockMode);
  // The server checks every request as well. This only decides what to draw.
  if (!session?.admin)
    return ready ? (
      <Empty title="This page is for the shop owner" action={<Go to="/account" className="btn btn-main">Sign in</Go>}>
        Sign in with the owner’s email address. It has to be verified.
      </Empty>
    ) : (
      <Loading />
    );
  return (
    <div className="pt-2 lg:pt-0">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="title">Studio</h1>
        {mock && <p className="text-sm text-accent">Sandbox: orders and payments are simulated.</p>}
      </div>
      <nav aria-label="Studio" className="hscroll -mx-4 mb-8 flex border-b border-line px-4 lg:mx-0 lg:px-0">
        {TABS.map((t) => (
          <Go key={t.key} to={t.to} aria-current={t.key === tab ? 'page' : undefined} className="-mb-px flex h-11 shrink-0 items-center border-b-2 border-transparent px-4 text-muted hover:text-ink aria-[current]:border-ink aria-[current]:text-ink">
            {t.label}
          </Go>
        ))}
      </nav>
      {tab === 'new' ? <NewProduct /> : tab === 'orders' ? <OrdersBoard mock={Boolean(mock)} /> : tab === 'log' ? <Log /> : <Products />}
    </div>
  );
}

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => load().then((d) => (setData(d), setError('')), (e: Error) => setError(e.message)), []);
  useEffect(() => void reload(), [reload]);
  return { data, error, reload };
}

// ---- Products
function Products() {
  const { data, error, reload } = useLoad(() => api.admin.products().then((r) => r.products));
  const [openId, setOpenId] = useState<string | null>(null);
  if (error) return <Empty title="Products did not load">{error}</Empty>;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="No products yet" action={<Go to="/admin/new" className="btn btn-main">Make the first one</Go>} />;
  const open = data.find((p) => p.id === openId);
  const change = async (p: Product, status: Product['status']) => {
    try {
      await api.admin.patch(p.id, { status });
      await reload();
      void loadProducts();
      toast(status === 'active' ? `Published ${p.title}.` : `${p.title} is no longer on sale.`);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <>
      <ul className="border-t border-line">
        {data.map((p) => {
          const cost = Math.max(...p.variants.map((v) => v.costUsd));
          const worst = Math.min(...p.variants.map((v) => marginUsd(v.priceUsd, v.costUsd).percent));
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3">
              <button type="button" aria-label={`Edit ${p.title}`} onClick={() => setOpenId(p.id)} className="pad size-16 shrink-0 rounded-md p-1">
                {p.mockupUrls[0] ? <img src={productImage(p)} alt="" className="size-full object-contain" /> : <span className="text-xs text-(--pad-ink)">No image</span>}
              </button>
              <div className="min-w-40 flex-1">
                <button type="button" className="text-left hover:underline hover:underline-offset-4" onClick={() => setOpenId(p.id)}>
                  {p.title}
                </button>
                <p className="text-sm text-muted">
                  {{ draft: 'Draft', active: 'On sale', archived: 'Retired' }[p.status]}, {p.variants.length} variants
                </p>
              </div>
              <p className="text-right text-sm tabular-nums">
                {usd(p.priceUsd)}
                <span className="block text-muted">
                  costs up to {usd(cost)}, {worst}% margin
                </span>
              </p>
              {p.status === 'active' ? (
                <button type="button" className="btn btn-quiet" onClick={() => void change(p, 'archived')}>
                  Retire
                </button>
              ) : (
                <button type="button" className="btn btn-main" disabled={!p.mockupUrls.length} onClick={() => void change(p, 'active')}>
                  Publish
                </button>
              )}
              {p.mockupTaskId && (
                <button type="button" className="btn btn-quiet" onClick={() => void api.admin.refresh(p.id).then((r) => (r.pending ? toast('Printful is still making these mockups.') : void reload()), fail)}>
                  <RotateCw size={17} /> Check mockups
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <Sheet open={Boolean(open)} onClose={() => setOpenId(null)} title={open?.title ?? 'Product'}>
        {open && (
          <EditProduct
            key={open.id}
            product={open}
            onSaved={() => {
              setOpenId(null);
              void reload();
              void loadProducts();
            }}
          />
        )}
      </Sheet>
    </>
  );
}

function EditProduct({ product, onSaved }: { product: Product; onSaved: () => void }) {
  const [p, setP] = useState(product);
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<Product>) => setP({ ...p, ...x });
  const shift = p.priceUsd - product.priceUsd;
  const margins = product.variants.map((v) => marginUsd(v.priceUsd + shift, v.costUsd));
  const worst = margins.reduce((a, b) => (b.profit < a.profit ? b : a));
  const save = async () => {
    setBusy(true);
    try {
      const { title, shortSummary, description, priceUsd, suits, seoTitle, seoDescription, faqs } = p;
      await api.admin.patch(p.id, { title, shortSummary, description, priceUsd, suits, seoTitle, seoDescription, faqs });
      toast('Saved. The shop is up to date.');
      onSaved();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="hscroll flex gap-2">
        {p.mockupUrls.map((u, i) => (
          <img key={u} src={u} alt={p.mockupAlts[i] ?? ''} className="pad h-40 rounded-md object-contain" />
        ))}
      </div>
      <Field label="Name">
        <input className="field" value={p.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field label="Price (USD)" hint={`Lowest profit on any size: ${usd(worst.profit)}, ${worst.percent}%, after a typical PayPal fee.`}>
        <input className="field" type="number" inputMode="decimal" min={5} step="0.5" value={p.priceUsd} onChange={(e) => set({ priceUsd: Number(e.target.value) })} />
      </Field>
      <Field label="Show first for" hint="Everyone can still see it.">
        <select className="field" value={p.suits} onChange={(e) => set({ suits: e.target.value as Product['suits'] })}>
          <option value="any">Everyone</option>
          <option value="girl">Girls</option>
          <option value="boy">Boys</option>
        </select>
      </Field>
      <Field label="One-line summary">
        <textarea className="field" maxLength={240} value={p.shortSummary} onChange={(e) => set({ shortSummary: e.target.value })} />
      </Field>
      <Field label="Description">
        <textarea className="field !min-h-44" maxLength={4000} value={p.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      <Field label="Search title" hint={`${p.seoTitle.length} of 80`}>
        <input className="field" maxLength={80} value={p.seoTitle} onChange={(e) => set({ seoTitle: e.target.value })} />
      </Field>
      <Field label="Search description" hint={`${p.seoDescription.length} of 200`}>
        <textarea className="field" maxLength={200} value={p.seoDescription} onChange={(e) => set({ seoDescription: e.target.value })} />
      </Field>
      {p.faqs.map((f, i) => (
        <Field key={i} label={f.q}>
          <textarea className="field" maxLength={800} value={f.a} onChange={(e) => set({ faqs: p.faqs.map((x, n) => (n === i ? { ...x, a: e.target.value } : x)) })} />
        </Field>
      ))}
      <div className="flex gap-2">
        <button type="button" className="btn btn-main flex-1" disabled={busy} onClick={() => void save()}>
          {busy ? 'Saving' : 'Save'}
        </button>
        {p.status === 'active' && (
          <a href={`/shop/${p.slug}`} target="_blank" rel="noopener" className="btn btn-quiet">
            View <ExternalLink size={16} />
          </a>
        )}
      </div>
    </div>
  );
}

// ---- New product
interface Design {
  id: string;
  url: string;
  width: number;
  height: number;
  alpha: boolean;
}
/** Where the print sits on the sandbox garment pictures, as fractions of the picture. */
const PRINT_BOX: Record<string, [x: number, y: number, w: number, h: number]> = { tee: [0.33, 0.27, 0.34, 0.42], hoodie: [0.34, 0.33, 0.32, 0.27], sweat: [0.33, 0.28, 0.34, 0.4], tote: [0.3, 0.46, 0.4, 0.36] };

async function compose(blank: BlankDetail, color: string, design: string) {
  const load = async (src: string) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    return i;
  };
  const [shirt, art] = await Promise.all([load(`/samples/blanks/${blank.id}-${color.toLowerCase().replaceAll(' ', '-')}.webp`), load(design)]);
  const cut = canvasOf(shirt.naturalWidth, shirt.naturalHeight);
  const g = cut.getContext('2d')!;
  g.drawImage(shirt, 0, 0);
  const [x, y, w, h] = PRINT_BOX[blank.id] ?? PRINT_BOX.tee!;
  const k = Math.min((w * cut.width) / art.naturalWidth, (h * cut.height) / art.naturalHeight);
  g.globalAlpha = 0.95;
  g.drawImage(art, (x + w / 2) * cut.width - (art.naturalWidth * k) / 2, y * cut.height, art.naturalWidth * k, art.naturalHeight * k);
  const front = canvasOf(cut.width, cut.height);
  const f = front.getContext('2d')!;
  f.fillStyle = '#e4e3df';
  f.fillRect(0, 0, front.width, front.height);
  f.drawImage(cut, 0, 0);
  return { color, preview: await toBlob(front), cutout: await toBlob(cut) };
}

function NewProduct() {
  const [design, setDesign] = useState<Design | null>(null);
  const [blanks, setBlanks] = useState<Blank[] | null>(null);
  const [blank, setBlank] = useState<BlankDetail | null>(null);
  const [colors, setColors] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [price, setPrice] = useState(0);
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);
  const [made, setMade] = useState<Product | null>(null);
  useEffect(() => void api.admin.blanks().then((r) => setBlanks(r.blanks), fail), []);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.type !== 'image/png') return toast('Artwork has to be a PNG.');
    setBusy('Uploading artwork');
    try {
      const r = await api.admin.uploadDesign(file);
      setDesign({ id: r.designId, url: URL.createObjectURL(file), width: r.width, height: r.height, alpha: r.alpha });
    } catch (e) {
      fail(e);
    } finally {
      setBusy('');
    }
  };
  const choose = async (id: string) => {
    setBusy('Loading garment');
    try {
      const r = await api.admin.blank(id);
      setBlank(r.blank);
      setColors([r.blank.variants[0]!.color]);
      const cost = Math.min(...r.blank.variants.map((v) => v.costUsd));
      setPrice(Math.ceil(cost * 2));
    } catch (e) {
      fail(e);
    } finally {
      setBusy('');
    }
  };
  const create = async () => {
    if (!design || !blank) return;
    setBusy('Making mockups and writing the description');
    try {
      const sandbox = blank.image.startsWith('/samples/');
      const previews = sandbox ? await Promise.all(colors.map((c) => compose(blank, c, design.url))) : [];
      const r = await api.admin.generate({ designId: design.id, name: name.trim(), blankId: blank.id, colors, priceUsd: price }, previews);
      setMade(r.product);
      if (r.pending) toast('Printful is still making the mockups. They will appear under Products.');
    } catch (e) {
      fail(e);
    } finally {
      setBusy('');
    }
  };

  const dpi = design && blank ? Math.round(Math.min(design.width / blank.printArea.widthIn, 9999)) : 0;
  const palette = blank ? [...new Map(blank.variants.map((v) => [v.color, v.colorHex]))] : [];
  const picked = blank?.variants.filter((v) => colors.includes(v.color)) ?? [];
  const cheapest = picked.length ? Math.min(...picked.map((v) => v.costUsd)) : 0;
  const sizes = [...new Map(picked.map((v) => [v.size, v])).values()];
  const ready = design && blank && colors.length && name.trim().length >= 3 && price > cheapest;

  if (made)
    return (
      <div className="max-w-3xl">
        <h2 className="font-display text-2xl">{made.title} is ready to check</h2>
        <div className="mt-5 flex items-start gap-4">
          <div className="hscroll flex flex-1 gap-3">
            {made.mockupUrls.map((u, i) => (
              <img key={u} src={u} alt={made.mockupAlts[i] ?? ''} className="pad h-72 rounded-md object-contain" />
            ))}
          </div>
          <PadToggle />
        </div>
        <p className="mt-5">{made.shortSummary}</p>
        <p className="mt-2 whitespace-pre-line text-muted">{made.description}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-main"
            disabled={!made.mockupUrls.length}
            onClick={() =>
              void api.admin.patch(made.id, { status: 'active' }).then(() => {
                toast(`Published ${made.title}.`);
                void loadProducts();
                setMade(null);
                setDesign(null);
                setBlank(null);
                setName('');
              }, fail)
            }
          >
            Publish
          </button>
          <Go to="/admin" className="btn btn-quiet">
            Edit it first
          </Go>
        </div>
      </div>
    );

  return (
    <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <ol className="space-y-10">
        <li>
          <h2 className="mb-3 font-display text-2xl">Artwork</h2>
          <label
            onDragOver={(e) => (e.preventDefault(), setOver(true))}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void upload(e.dataTransfer.files[0]);
            }}
            className={`pad grid min-h-56 cursor-pointer place-items-center rounded-xl border border-dashed p-4 text-center text-(--pad-ink) focus-within:outline-2 focus-within:outline-accent ${over ? 'border-accent' : 'border-white/24 hover:border-white/40'}`}
          >
            <input type="file" accept="image/png" className="sr-only" onChange={(e) => void upload(e.target.files?.[0])} />
            {design ? (
              <img src={design.url} alt="Your artwork" className="max-h-72 object-contain" />
            ) : (
              <span>
                <Upload className="mx-auto mb-3" /> Drop a PNG here, or choose one
                <span className="mt-1 block text-sm opacity-70">Transparent background, up to 25 MB</span>
              </span>
            )}
          </label>
          {design && (
            <p className={`mt-3 text-sm ${blank && dpi < 150 ? 'text-bad' : 'text-muted'}`}>
              {design.width} × {design.height} px.
              {blank && (dpi >= 300 ? ` ${dpi} DPI across the print area. Sharp.` : dpi >= 150 ? ` ${dpi} DPI across the print area. Good, though 300 is best.` : ` Only ${dpi} DPI across the print area, so it will look soft. Use a larger file.`)}
              {!design.alpha && ' There is no transparency, so the background will be printed too.'}
            </p>
          )}
        </li>
        <li>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl">Garment</h2>
            {blanks && blanks.length > 8 && <input className="field !w-56" type="search" aria-label="Find a garment" placeholder="Tee, hoodie, tote" value={find} onChange={(e) => setFind(e.target.value)} />}
          </div>
          {!blanks ? (
            <Loading label="Loading garments" />
          ) : (
            <ul className="grid max-h-120 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-4">
              {blanks
                .filter((b) => `${b.name} ${b.kind} ${b.brand}`.toLowerCase().includes(find.toLowerCase()))
                .map((b) => (
                  <li key={b.id}>
                    <button type="button" aria-pressed={blank?.id === b.id} onClick={() => void choose(b.id)} className="w-full rounded-lg border border-line p-2 text-left text-sm hover:border-white/24 aria-pressed:border-ink">
                      <img src={b.image} alt="" loading="lazy" className="mb-2 aspect-square w-full rounded bg-(--pad-alabaster) object-contain" />
                      <span className="line-clamp-2">{b.name}</span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </li>
        {blank && (
          <li>
            <h2 className="mb-1 font-display text-2xl">Colours</h2>
            <p className="mb-3 text-sm text-muted">{colors.length} of up to 8 chosen</p>
            <div className="flex flex-wrap gap-2">
              {palette.map(([c, hex]) => (
                <button key={c} type="button" className="chip" aria-pressed={colors.includes(c)} disabled={!colors.includes(c) && colors.length >= 8} onClick={() => setColors(colors.includes(c) ? colors.filter((x) => x !== c) : [...colors, c])}>
                  <span className="size-4 rounded-full border border-white/30" style={{ background: hex }} /> {c}
                </button>
              ))}
            </div>
          </li>
        )}
      </ol>
      <div className="panel space-y-4 p-5 lg:sticky lg:top-8">
        <Field label="Product name">
          <input className="field" value={name} maxLength={70} placeholder="Plumb line heavyweight tee" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Price (USD)" hint={blank && price <= cheapest ? undefined : 'Larger sizes that cost more are priced up by the same amount.'} error={blank && price <= cheapest ? `Has to be above the ${usd(cheapest)} production cost.` : undefined}>
          <input className="field" type="number" inputMode="decimal" min={5} step="0.5" value={price || ''} onChange={(e) => setPrice(Number(e.target.value))} />
        </Field>
        {sizes.length > 0 && (
          <table className="w-full text-sm tabular-nums">
            <thead className="text-left text-muted">
              <tr>
                {['Size', 'Cost', 'Price', 'Profit'].map((h) => (
                  <th key={h} className="pb-1 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sizes.map((v) => {
                const sell = price + Math.max(0, Math.ceil(v.costUsd - cheapest));
                const m = marginUsd(sell, v.costUsd);
                return (
                  <tr key={v.size} className="border-t border-line">
                    <td className="py-1.5">{v.size}</td>
                    <td>{usd(v.costUsd)}</td>
                    <td>{usd(sell)}</td>
                    <td className={m.profit <= 0 ? 'text-bad' : ''}>
                      {usd(m.profit)} <span className="text-muted">{m.percent}%</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="text-sm text-muted">Profit allows for a typical PayPal fee. Shipping is charged to the customer separately.</p>
        <button type="button" className="btn btn-main w-full" disabled={!ready || Boolean(busy)} onClick={() => void create()}>
          {busy || 'Make mockups'}
        </button>
      </div>
    </div>
  );
}

// ---- Orders
const COLUMNS: { title: string; has: OrderStatus[] }[] = [
  { title: 'Needs attention', has: ['fulfillment_failed', 'payment_failed', 'pending', 'capturing'] },
  { title: 'Going to print', has: ['paid', 'submitting', 'submitted'] },
  { title: 'Printing', has: ['in_production'] },
  { title: 'Shipped', has: ['shipped'] },
  { title: 'Finished', has: ['delivered', 'refunded', 'canceled'] },
];
const EVENTS = [
  ['capture', 'Payment captured'],
  ['in_production', 'Printing started'],
  ['shipment_sent', 'Shipped'],
  ['delivered', 'Delivered'],
  ['order_failed', 'Print failed'],
] as const;

function OrdersBoard({ mock }: { mock: boolean }) {
  const { data, error, reload } = useLoad(() => api.admin.orders().then((r) => r.orders));
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (error) return <Empty title="Orders did not load">{error}</Empty>;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="No orders yet">{mock ? 'Place a test order from the shop to see it here.' : 'New orders appear here as soon as they are paid.'}</Empty>;
  const open = data.find((o) => o.id === openId);
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="mb-4 flex justify-end">
        <button type="button" className="btn btn-quiet" onClick={() => void reload()}>
          <RotateCw size={17} /> Refresh
        </button>
      </div>
      <div className="hscroll -mx-4 flex snap-x gap-5 scroll-px-4 px-4 lg:mx-0 lg:grid lg:grid-cols-5 lg:px-0">
        {COLUMNS.map((c) => {
          const list = data.filter((o) => c.has.includes(o.status));
          return (
            <section key={c.title} className="w-72 shrink-0 snap-start lg:w-auto">
              <h2 className="mb-3 flex justify-between border-b border-line pb-2 text-[0.9375rem]">
                {c.title} <span className="text-muted tabular-nums">{list.length}</span>
              </h2>
              <ul className="space-y-2">
                {list.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => setOpenId(o.id)} className="panel w-full p-3 text-left text-sm hover:border-white/24">
                      <span className="flex justify-between gap-2">
                        {o.shippingAddress.name} <span className="tabular-nums">{usd(o.totalUsd)}</span>
                      </span>
                      <span className="mt-1 block truncate text-muted">{o.items.map((i) => i.title).join(', ')}</span>
                      {['fulfillment_failed', 'payment_failed'].includes(o.status) && <span className="mt-1 block text-bad">{STATUS[o.status]}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <Sheet open={Boolean(open)} onClose={() => setOpenId(null)} title={open?.id ?? 'Order'}>
        {open && <OrderDetail order={open} mock={mock} busy={busy} act={act} />}
      </Sheet>
    </>
  );
}

function OrderDetail({ order: o, mock, busy, act }: { order: StudioOrder; mock: boolean; busy: boolean; act: (w: () => Promise<unknown>) => Promise<void> }) {
  const a = o.shippingAddress;
  return (
    <div className="space-y-6">
      <p className="text-lg">{STATUS[o.status]}</p>
      {o.fulfillment.lastError && (
        <p className="rounded-lg border border-bad/40 p-3 text-sm">
          {o.fulfillment.lastError} <span className="text-muted">Tried {o.fulfillment.retries} times.</span>
        </p>
      )}
      {['paid', 'fulfillment_failed'].includes(o.status) && (
        <button
          type="button"
          className="btn btn-main w-full"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              const r = await api.admin.retry(o.id);
              toast(r.error ? `Still failing: ${r.error}` : 'Sent to the print partner.');
            })
          }
        >
          Send to print again
        </button>
      )}
      <ul className="border-t border-line">
        {o.items.map((i) => (
          <li key={i.sku} className="flex justify-between gap-4 border-b border-line py-3 text-[0.9375rem]">
            <span>
              {i.quantity} × {i.title}
              <span className="block text-sm text-muted">
                {i.color}, {i.size}, {i.sku}
              </span>
            </span>
            <span className="tabular-nums">{usd(i.unitPriceUsd * i.quantity)}</span>
          </li>
        ))}
      </ul>
      <address className="not-italic text-muted">
        {[a.name, a.address1, a.address2, `${a.city} ${a.stateCode} ${a.zip}`, a.countryCode, o.email].filter(Boolean).map((l) => (
          <span key={l} className="block">
            {l}
          </span>
        ))}
      </address>
      <ol className="space-y-2 text-sm">
        {[...o.timeline].reverse().map((t) => (
          <li key={`${t.at}${t.status}`}>
            {STATUS[t.status as OrderStatus] ?? t.status} <span className="text-muted">{new Date(t.at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}</span>
            {t.note && <span className="block text-muted">{t.note}</span>}
          </li>
        ))}
      </ol>
      {mock && (
        <div className="rounded-lg border border-accent/40 p-4">
          <p className="mb-3 text-sm text-accent">Sandbox: pretend this happened</p>
          <div className="flex flex-wrap gap-2">
            {EVENTS.map(([event, label]) => (
              <button key={event} type="button" className="chip" disabled={busy} onClick={() => void act(() => api.admin.simulate(o.id, event))}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Log() {
  const { data, error } = useLoad(() => api.admin.logs().then((r) => r.logs));
  if (error) return <Empty title="The log did not load">{error}</Empty>;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="Nothing logged">Failed prints, emails that did not send and stuck orders show up here.</Empty>;
  return (
    <ul className="border-t border-line">
      {data.map((l) => (
        <li key={l.id} className="grid gap-x-6 border-b border-line py-3 text-[0.9375rem] lg:grid-cols-[11rem_10rem_1fr]">
          <span className="text-muted tabular-nums">{new Date(l.at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}</span>
          <span>{l.kind}</span>
          <span className="text-muted">{l.message}</span>
        </li>
      ))}
    </ul>
  );
}
