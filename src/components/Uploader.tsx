import { Camera, Check, ImagePlus, RotateCw, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { noEdit, type Crop, type Edit } from '@/lib/imageCompress';
import { getDb } from '@/lib/offlineDb';
import { clearUploads, MAX_BATCH, addPhotos } from '@/lib/uploads';
import { toast, useApp, type UploadJob } from '@/lib/store';
import { IconButton, Sheet, Switch, useDesktop } from './ui';

interface Row {
  key: string;
  file: File;
  url: string;
  edit: Edit;
  cut: boolean;
}

export async function takeShared(): Promise<File[]> {
  const db = await getDb();
  const files = await db.getAll('shared');
  await db.clear('shared');
  return files;
}

/** Corner handles set the crop. They also respond to arrow keys. */
function CropBox({ url, edit, onChange }: { url: string; edit: Edit; onChange: (e: Edit) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(1);
  const c = edit.crop;
  const set = (n: Crop) => onChange({ ...edit, crop: n });
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const MIN = 0.12;
  const moveCorner = (corner: string, x: number, y: number) => {
    const r = c.x + c.w;
    const b = c.y + c.h;
    const nx = corner.includes('l') ? clamp(x, 0, r - MIN) : c.x;
    const nr = corner.includes('r') ? clamp(x, c.x + MIN, 1) : r;
    const ny = corner.includes('t') ? clamp(y, 0, b - MIN) : c.y;
    const nb = corner.includes('b') ? clamp(y, c.y + MIN, 1) : b;
    set({ x: nx, y: ny, w: nr - nx, h: nb - ny });
  };
  const drag = (corner: string) => (e: PointerEvent) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const r = box.current!.getBoundingClientRect();
    const move = (ev: globalThis.PointerEvent) => moveCorner(corner, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
    const stop = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', stop);
      el.removeEventListener('pointercancel', stop);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
  };
  const key = (corner: string) => (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (!d) return;
    e.preventDefault();
    moveCorner(corner, (corner.includes('l') ? c.x : c.x + c.w) + d[0]!, (corner.includes('t') ? c.y : c.y + c.h) + d[1]!);
  };
  const turned = edit.rotation % 180 !== 0;
  const shown = turned ? 1 / ratio : ratio;
  const names: Record<string, string> = { tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' };
  return (
    <div className="pad flex justify-center rounded-md p-4">
      <div ref={box} className="relative" style={{ aspectRatio: shown, width: `min(100%, calc(46dvh * ${shown}))` }}>
        <div className="absolute inset-0 overflow-hidden">
          <img
            src={url}
            alt=""
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            className="absolute top-1/2 left-1/2 max-w-none"
            style={{ width: turned ? `${100 * ratio}%` : '100%', height: turned ? `${100 / ratio}%` : '100%', transform: `translate(-50%,-50%) rotate(${edit.rotation}deg)` }}
          />
          <div className="absolute shadow-[0_0_0_2000px_rgb(0_0_0/0.55)] outline-2 outline-white" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` }} />
        </div>
        {['tl', 'tr', 'bl', 'br'].map((k) => (
          <button
            key={k}
            type="button"
            aria-label={`Crop from the ${names[k]}`}
            onPointerDown={drag(k)}
            onKeyDown={key(k)}
            className="absolute grid size-11 -translate-1/2 touch-none place-items-center"
            style={{ left: `${(k.includes('l') ? c.x : c.x + c.w) * 100}%`, top: `${(k.includes('t') ? c.y : c.y + c.h) * 100}%` }}
          >
            <span className="size-4 rounded-full border-2 border-canvas bg-ink" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function Uploader({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: File[] }) {
  const desktop = useDesktop();
  const [rows, setRows] = useState<Row[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const shoot = useRef<HTMLInputElement>(null);

  const add = (files: Iterable<File>) => {
    const ok = [...files].filter((f) => f.type.startsWith('image/') && f.type !== 'image/svg+xml');
    setRows((r) => {
      const room = MAX_BATCH - r.length;
      if (ok.length > room) toast(`You can add ${MAX_BATCH} photos at a time.`);
      const next = ok.slice(0, room).map((file) => ({ key: crypto.randomUUID(), file, url: URL.createObjectURL(file), edit: noEdit, cut: true }));
      if (next[0]) setFocus((f) => f ?? next[0]!.key);
      return [...r, ...next];
    });
  };
  useEffect(() => {
    if (open && initial?.length) add(initial);
  }, [open, initial]);

  const reset = () => {
    rows.forEach((r) => URL.revokeObjectURL(r.url));
    setRows([]);
    setFocus(null);
  };
  const update = (key: string, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const current = rows.find((r) => r.key === focus);

  return (
    <Sheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Add clothes"
      desktop="center"
      width="42rem"
      footer={
        rows.length > 0 && (
          <button
            type="button"
            className="btn btn-main w-full"
            onClick={() => {
              void addPhotos(rows.map((r) => ({ file: r.file, edit: r.edit, removeBackground: r.cut })));
              reset();
              onClose();
            }}
          >
            Add {rows.length} {rows.length === 1 ? 'piece' : 'pieces'}
          </button>
        )
      }
    >
      <input ref={pick} type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple hidden onChange={(e) => (add(e.target.files ?? []), (e.target.value = ''))} />
      <input ref={shoot} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (add(e.target.files ?? []), (e.target.value = ''))} />

      {!rows.length &&
        (desktop ? (
          <button
            type="button"
            onClick={() => pick.current?.click()}
            onDragOver={(e) => (e.preventDefault(), setOver(true))}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              add(e.dataTransfer.files);
            }}
            className={`grid h-64 w-full place-items-center rounded-xl border border-dashed text-center ${over ? 'border-accent bg-accent/8' : 'border-white/24 hover:border-white/40'}`}
          >
            <span>
              <ImagePlus className="mx-auto mb-3 text-muted" />
              Drop photos here, or choose files
              <span className="mt-1 block text-sm text-muted">Up to {MAX_BATCH} at a time</span>
            </span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="panel grid h-36 place-items-center active:bg-white/5" onClick={() => shoot.current?.click()}>
              <span className="text-center">
                <Camera className="mx-auto mb-2" /> Take a photo
              </span>
            </button>
            <button type="button" className="panel grid h-36 place-items-center active:bg-white/5" onClick={() => pick.current?.click()}>
              <span className="text-center">
                <ImagePlus className="mx-auto mb-2" /> Choose photos
              </span>
            </button>
          </div>
        ))}
      {!rows.length && <p className="mt-4 text-sm text-muted">Lay one piece flat on a plain surface in daylight. The background is removed on your device, then the photo goes to your private wardrobe.</p>}

      {current && (
        <>
          <CropBox key={current.key} url={current.url} edit={current.edit} onChange={(edit) => update(current.key, { edit })} />
          <div className="mt-3 flex items-center gap-2">
            <button type="button" className="btn btn-quiet" onClick={() => update(current.key, { edit: { rotation: ((current.edit.rotation + 90) % 360) as Edit['rotation'], crop: noEdit.crop } })}>
              <RotateCw size={18} /> Rotate
            </button>
            <button type="button" className="btn btn-bare" onClick={() => update(current.key, { edit: noEdit })}>
              Reset
            </button>
          </div>
          <div className="mt-2">
            <Switch checked={current.cut} onChange={(cut) => update(current.key, { cut })} label="Remove the background" hint="Happens on your device. The first time downloads about 56 MB, so use Wi-Fi if you can." />
          </div>
        </>
      )}
      {rows.length > 0 && (
        <ul className="hscroll -mx-5 mt-4 flex gap-2 px-5 pt-2">
          {rows.map((r, i) => (
            <li key={r.key} className="relative shrink-0">
              <button type="button" aria-label={`Edit photo ${i + 1}`} aria-pressed={r.key === focus} onClick={() => setFocus(r.key)} className="pad size-18 overflow-hidden rounded-md border-2 border-transparent aria-pressed:border-ink">
                <img src={r.url} alt="" className="size-full object-cover" />
              </button>
              <button
                type="button"
                aria-label={`Remove photo ${i + 1}`}
                className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full border border-white/20 bg-canvas"
                onClick={() => {
                  URL.revokeObjectURL(r.url);
                  const left = rows.filter((x) => x.key !== r.key);
                  setRows(left);
                  if (focus === r.key) setFocus(left[0]?.key ?? null);
                }}
              >
                <X size={14} />
              </button>
            </li>
          ))}
          {rows.length < MAX_BATCH && (
            <li className="shrink-0">
              <IconButton label="Add more photos" className="!size-18 border border-dashed border-white/24" onClick={() => pick.current?.click()}>
                <ImagePlus size={20} />
              </IconButton>
            </li>
          )}
        </ul>
      )}
    </Sheet>
  );
}

const STAGE: Record<UploadJob['stage'], string> = { queued: 'Waiting', cutting: 'Removing background', saving: 'Saving', tagging: 'Reading tags', done: 'Added', waiting: 'Saved on this device', failed: 'Not added' };
export function UploadQueue({ onOpen }: { onOpen: (id: string) => void }) {
  const uploads = useApp((s) => s.uploads);
  if (!uploads.length) return null;
  const working = uploads.some((u) => ['queued', 'cutting', 'saving', 'tagging'].includes(u.stage));
  return (
    <section aria-label="Photos being added" className="panel mb-6 p-3">
      <div className="mb-2 flex items-center justify-between pl-1">
        <p role="status" className="text-sm text-muted">
          {working ? `Adding ${uploads.length} ${uploads.length === 1 ? 'photo' : 'photos'}. You can keep browsing.` : 'Tap a piece to check its tags.'}
        </p>
        {!working && (
          <button type="button" className="btn btn-bare !min-h-9" onClick={clearUploads}>
            Clear
          </button>
        )}
      </div>
      <ul className="hscroll flex gap-2">
        {uploads.map((u) => (
          <li key={u.id} className="w-60 shrink-0">
            <button type="button" disabled={['queued', 'cutting', 'saving', 'failed'].includes(u.stage)} onClick={() => onOpen(u.id)} className="flex w-full items-center gap-3 rounded-lg p-1.5 text-left hover:bg-white/5">
              <img src={u.preview} alt="" className="pad size-12 shrink-0 rounded object-cover" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="flex items-center gap-1.5">
                  {u.stage === 'done' && <Check size={14} className="text-good" />}
                  {u.stage === 'failed' && <TriangleAlert size={14} className="text-bad" />}
                  {STAGE[u.stage]}
                </span>
                {(u.error ?? u.note) ? (
                  <span className="line-clamp-2 text-[0.8125rem] text-muted">{u.error ?? u.note}</span>
                ) : (
                  ['cutting', 'saving', 'tagging'].includes(u.stage) && (
                    <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/12">
                      <span className={`block h-full bg-accent ${u.stage === 'tagging' ? 'working' : ''}`} style={{ width: `${Math.max(6, u.progress * 100)}%` }} />
                    </span>
                  )
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
