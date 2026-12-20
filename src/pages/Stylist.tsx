import { ImagePlus, SendHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { WeatherButton } from '@/components/Today';
import { Go, IconButton, usePage } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api';
import { toBase64Photo } from '@/lib/imageCompress';
import { useOutfit } from '@/lib/match';
import { ensureAccount } from '@/lib/session';
import { selectCloset, toast, useApp } from '@/lib/store';
import { currentTemp } from '@/lib/weather';

interface Turn {
  id: number;
  from: 'you' | 'stylist';
  text: string;
  tweaks?: string[];
  photo?: string;
}
const STARTERS = ['What should I wear to dinner tonight?', 'What goes with my most-worn top?', 'Which piece should I add next?'];

export default function Stylist() {
  usePage('Stylist');
  const closet = useApp(selectCloset);
  const online = useApp((s) => s.online);
  const view = useOutfit();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns, busy]);

  const ask = async (message: string) => {
    const say = message.trim() || (photo ? 'Rate my fit' : '');
    if (!say || busy) return;
    const shot = photo;
    setText('');
    setPhoto(null);
    setTurns((t) => [...t, { id: Date.now(), from: 'you', text: say, photo: shot?.url }]);
    setBusy(true);
    try {
      if (!(await ensureAccount())) throw new ApiFailure(401, 'sign_in', 'Sign in first, so the stylist can read your wardrobe.');
      const r = await api.chat({
        message: say,
        pieces: closet.slice(0, 60).map((p) => `${p.title} (${p.category}, ${p.primaryColors.join(' and ')})`.slice(0, 120)),
        tempC: currentTemp(),
        occasion: view.state.occasion,
        imageBase64: shot ? await toBase64Photo(shot.file) : undefined,
      });
      setTurns((t) => [...t, { id: Date.now(), from: 'stylist', text: r.reply, tweaks: r.tweaks }]);
    } catch (e) {
      setTurns((t) => [...t, { id: Date.now(), from: 'stylist', text: (e as Error).message }]);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(text);
  };
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-var(--nav-h)-5.5rem)] max-w-3xl flex-col lg:min-h-[calc(100dvh-10rem)]">
      <div className="flex items-start justify-between gap-4 pt-2 lg:pt-0">
        <div>
          <h1 className="title">Stylist</h1>
          <p className="mt-2 text-muted">Ask about your own clothes, or add a photo to have your outfit rated. Photos are read once and not stored.</p>
        </div>
        <WeatherButton />
      </div>
      <div className="flex-1 py-8" aria-live="polite">
        {!turns.length && (
          <ul className="space-y-2">
            {STARTERS.map((s) => (
              <li key={s}>
                <button type="button" className="min-h-12 w-full rounded-lg border border-line px-4 py-2 text-left hover:border-white/24 active:bg-white/5" onClick={() => void ask(s)}>
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}
        <ol className="space-y-6">
          {turns.map((t) => (
            <li key={t.id} className={t.from === 'you' ? 'ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-white/9 px-4 py-3' : 'max-w-[60ch]'}>
              <span className="sr-only">{t.from === 'you' ? 'You: ' : 'Stylist: '}</span>
              {t.photo && <img src={t.photo} alt="Your outfit" className="mb-2 max-h-64 rounded-md" />}
              <p className="whitespace-pre-line">{t.text}</p>
              {t.tweaks && t.tweaks.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
                  {t.tweaks.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
        {busy && (
          <p role="status" className="working mt-6 text-muted">
            Looking through your wardrobe
          </p>
        )}
        <div ref={end} className="h-px scroll-mb-40" />
      </div>
      <form onSubmit={submit} className="sticky bottom-[calc(var(--nav-h)+0.25rem)] bg-canvas pt-2 pb-3 lg:bottom-0">
        {photo && (
          <div className="relative mb-2 w-fit">
            <img src={photo.url} alt="Photo to send" className="h-24 rounded-md" />
            <button type="button" aria-label="Remove photo" onClick={() => setPhoto(null)} className="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full border border-white/20 bg-canvas">
              <X size={15} />
            </button>
          </div>
        )}
        <div className="flex items-end gap-1 rounded-xl border border-white/16 bg-surface p-1 focus-within:border-accent">
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f?.type.startsWith('image/')) setPhoto({ file: f, url: URL.createObjectURL(f) });
              else if (f) toast('Choose a photo.');
              e.target.value = '';
            }}
          />
          <IconButton label="Add an outfit photo" onClick={() => file.current?.click()}>
            <ImagePlus size={20} />
          </IconButton>
          <textarea
            rows={1}
            aria-label="Message"
            className="max-h-36 min-h-11 flex-1 resize-none bg-transparent py-2.5 outline-none [field-sizing:content]"
            placeholder={online ? 'Ask about your clothes' : 'Offline'}
            value={text}
            maxLength={600}
            disabled={!online}
            enterKeyHint="send"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && submit(e)}
          />
          <button type="submit" aria-label="Send" className="icon-btn !bg-ink !text-canvas disabled:opacity-30" disabled={busy || !online || (!text.trim() && !photo)}>
            <SendHorizontal size={18} />
          </button>
        </div>
        {!online && (
          <p className="mt-2 text-sm text-muted">
            The stylist needs a connection.{' '}
            <Go to="/match" className="link">
              Match works offline
            </Go>
            .
          </p>
        )}
      </form>
    </div>
  );
}
