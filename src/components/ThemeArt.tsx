import { memo, type CSSProperties, type ReactNode } from 'react';
import type { ThemeId } from '@/config/themes';
import { Unicorn } from './Unicorn';

/** Moving artwork for each theme, drawn around the edges so clothes stay clear in the middle. Colours come from the theme. */
const A = 'var(--art-1)', B = 'var(--art-2)', C = 'var(--art-3)', D = 'var(--art-4)';
const n = (v: number) => v.toFixed(1);
const about = (x: number, y: number, s: number, wait = 0): CSSProperties => ({ transformOrigin: `${x}px ${y}px`, animationDuration: `${s}s`, animationDelay: `${-wait}s` });

/** Rings of short brush strokes, each turning at its own speed. */
const Swirl = ({ x, y, rings, from, step, tones, dir = 1 }: { x: number; y: number; rings: number; from: number; step: number; tones: string[]; dir?: number }) => (
  <>
    {Array.from({ length: rings }, (_, i) => {
      const r = from + i * step;
      return <circle key={i} cx={x} cy={y} r={r} fill="none" stroke={tones[(i * 2 + (i % 3)) % tones.length]} strokeWidth={step * 0.5} strokeLinecap="round" strokeDasharray={`${n(r * 0.22)} ${n(step * 0.95)} ${n(r * 0.34)} ${n(step)}`} className="art-spin" style={{ ...about(x, y, 90 + i * 16), animationDirection: dir * (i % 4 === 3 ? -1 : 1) > 0 ? 'normal' : 'reverse' }} />;
    })}
  </>
);

/** `hero` is for screens with nothing in front of the artwork. */
interface SceneProps {
  hero?: boolean;
}

const Star = ({ x, y, r, fill, wait }: { x: number; y: number; r: number; fill: string; wait: number }) => {
  const k = r * 0.16;
  return <path className="art-twinkle" style={about(x, y, 4.5, wait)} fill={fill} d={`M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`} />;
};

const Night = () => (
  <>
    <Swirl x={860} y={150} rings={9} from={84} step={34} tones={[B, A, D, A]} />
    <circle cx={860} cy={150} r={62} fill={C} />
    <Swirl x={110} y={610} rings={10} from={26} step={36} tones={[A, B, D, A, D]} dir={-1} />
    {([[90, 110, 26], [300, 60, 17], [560, 120, 14], [930, 560, 22], [760, 900, 17], [420, 950, 13]] as const).map(([x, y, r], i) => (
      <g key={i}>
        <circle cx={x} cy={y} r={r * 1.9} fill="none" stroke={B} strokeWidth="7" strokeDasharray="15 13" strokeLinecap="round" opacity=".6" />
        <circle cx={x} cy={y} r={r * 0.8} fill={C} className="art-twinkle" style={about(x, y, 5, i * 1.3)} />
      </g>
    ))}
  </>
);

const BANDS = [B, '#fff', A] as const;
const Ribbon = ({ hero }: SceneProps) => (
  <>
    {/* A satin rainbow, tied off behind the clouds. */}
    <g className="art-breathe" style={about(420, 900, 10)}>
      {BANDS.map((tone, i) => (
        <circle key={i} cx="420" cy="900" r={760 - i * 62} fill="none" stroke={tone} strokeWidth="62" opacity=".55" />
      ))}
    </g>
    <Unicorn at={hero ? 'translate(330 205) scale(.98)' : 'translate(560 330) scale(.68)'} />
    {([[110, 150, 34, D], [300, 70, 20, '#fff'], [60, 420, 22, '#fff'], [430, 170, 16, D], [480, 560, 22, D], [930, 90, 26, '#fff'], [250, 300, 14, '#fff']] as const).map(([x, y, r, f], i) => (
      <Star key={i} x={x} y={y} r={r} fill={f} wait={i * 0.8} />
    ))}
    {([[-60, 800, 1.5, 11], [230, 850, 1.3, 14], [560, 830, 1.9, 12]] as const).map(([x, y, s, time], i) => (
      <g key={i} className="art-drift" style={{ animationDuration: `${time}s`, animationDelay: `${-i * 4}s` }}>
        <path d={puff} fill={i === 1 ? C : '#fff'} transform={`translate(${x} ${y}) scale(${s})`} />
      </g>
    ))}
  </>
);

/** A five-petal hibiscus with lead lines, like a small window. */
const Hibiscus = ({ x, y, s, turn = 0, wait = 0 }: { x: number; y: number; s: number; turn?: number; wait?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${s})`}>
    <g className="art-bloom" style={{ animationDelay: `${wait}s` }}>
      <g stroke="var(--pad)" strokeWidth="7" strokeLinejoin="round">
        {[0, 72, 144, 216, 288].map((a) => (
          <g key={a} transform={`rotate(${a})`}>
            <path fill={A} d="M0 0C-40 -50 -118 -120 -104 -204C-92 -262 -40 -250 -8 -272C34 -262 96 -250 104 -196C112 -124 40 -50 0 0Z" />
            <path fill={B} d="M0 0C-40 -50 -118 -120 -104 -204C-70 -190 -40 -130 0 0Z" />
            <path fill={B} d="M0 0C-4 -90 -14 -190 -8 -272C18 -262 46 -256 64 -246C50 -160 24 -80 0 0Z" opacity=".75" />
          </g>
        ))}
      </g>
      <path d="M0 0C20 -50 60 -90 112 -128" stroke={C} strokeWidth="15" strokeLinecap="round" fill="none" />
      {[[112, -128], [94, -138], [122, -108], [80, -112], [104, -88], [68, -84]].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="11" fill={C} />
      ))}
    </g>
  </g>
);
const Leafy = ({ t }: { t: string }) => (
  <g transform={t} stroke="var(--pad)" strokeWidth="7" strokeLinejoin="round">
    <path fill={D} d="M0 0C60 -90 70 -210 0 -330C-70 -210 -60 -90 0 0Z" />
    <path fill="none" d="M0 0V-330M0 -90L44 -140M0 -90L-44 -140M0 -180L42 -232M0 -180L-42 -232" />
  </g>
);
const HibiscusScene = () => (
  <>
    <g className="art-sway" style={about(140, 860, 9)}>
      <Leafy t="translate(150 800) rotate(-30)" />
      <Leafy t="translate(170 830) rotate(62)" />
      <Hibiscus x={130} y={830} s={0.95} turn={-14} />
    </g>
    <g className="art-sway" style={about(900, 120, 10, 4)}>
      <Leafy t="translate(850 190) rotate(200)" />
      <Leafy t="translate(820 120) rotate(-96)" />
      <Hibiscus x={890} y={130} s={0.82} turn={30} wait={0.18} />
    </g>
    <Hibiscus x={925} y={905} s={0.42} turn={8} wait={0.34} />
    <Hibiscus x={70} y={180} s={0.36} turn={44} wait={0.3} />
  </>
);

const puff = 'M60 150C10 150 0 84 52 76C52 20 128 6 154 48C190 8 262 30 258 84C316 84 314 150 262 150Z';
const Cloud = ({ hero }: SceneProps) => (
  <>
    <circle cx="840" cy="170" r="94" fill={D} className="art-breathe" style={about(840, 170, 9)} />
    {([[-40, 60, 1.5, B, 64, 12], [560, 190, 1.35, A, 48, 30], [80, 400, 1, A, 72, 50], [640, 520, 1.15, B, 58, 8], [-60, 720, 1.7, A, 66, 40], [560, 790, 1.6, A, 54, 22]] as const).map(([x, y, s, fill, time, wait], i) => (
      <g key={i} className="art-drift" style={{ animationDuration: `${time / 3}s`, animationDelay: `${-wait}s` }}>
        <path d={puff} fill={fill} transform={`translate(${x} ${y}) scale(${s})`} />
        <path d="M0 0H130M160 0H190" stroke={C} strokeWidth="7" strokeLinecap="round" transform={`translate(${x + 90 * s} ${y + 170 * s})`} />
      </g>
    ))}
    {hero && (
      <g className="art-sway" style={about(120, 900, 7)}>
        <path d="M60 860C220 900 330 800 290 700C262 630 190 660 210 730C240 830 400 760 486 596" fill="none" stroke="#fff" strokeWidth="9" strokeDasharray="4 24" strokeLinecap="round" />
        <path d="M780 330L430 500L532 552Z" fill="#fff" />
        <path d="M780 330L532 552L548 668L606 590Z" fill="var(--accent)" />
        <path d="M780 330L606 590L704 640Z" fill="#fff" />
        <path d="M548 668L606 590L640 607Z" fill="var(--ink)" opacity=".55" />
      </g>
    )}
  </>
);

const Moon = () => (
  <>
    {[210, 290, 380, 480, 590].map((r, i) => (
      <circle key={r} cx="190" cy="220" r={r} fill="none" stroke={i % 2 ? D : B} strokeWidth="5" strokeLinecap="round" strokeDasharray={i % 2 ? '1 22' : '46 26'} opacity={0.85 - i * 0.12} className="art-spin" style={about(190, 220, 120 + i * 30)} />
    ))}
    <path className="art-rock" style={about(190, 220, 10)} fill={A} d="M236 72A152 152 0 1 0 340 300A126 126 0 1 1 236 72Z" />
    {([[300, 180, 30, A], [820, 110, 46, A], [930, 330, 24, C], [700, 60, 18, C], [890, 640, 34, A], [90, 560, 24, C], [60, 900, 40, A], [420, 950, 20, C], [790, 900, 26, D]] as const).map(([x, y, r, f], i) => (
      <Star key={i} x={x} y={y} r={r} fill={f} wait={i * 0.7} />
    ))}
  </>
);

function frond(len: number, bend: number): { rib: string; leaves: string } {
  let leaves = '';
  const at = (t: number): [number, number] => [bend * t * t, -len * t];
  for (let i = 0; i < 17; i++) {
    const t = 0.14 + (0.86 * i) / 16;
    const [x, y] = at(t);
    const reach = len * 0.42 * Math.sin(Math.PI * (0.2 + t * 0.74));
    for (const side of [-1, 1]) {
      const ex = x + side * reach * (1 - t * 0.35) + bend * 0.22;
      const ey = y - reach * (0.25 + t * 0.6) + reach * 0.45;
      const mx = (x + ex) / 2, my = (y + ey) / 2 - reach * 0.24;
      leaves += `M${n(x)} ${n(y)}Q${n(mx)} ${n(my - 11)} ${n(ex)} ${n(ey)}Q${n(mx)} ${n(my + 15)} ${n(x)} ${n(y + 9)}Z`;
    }
  }
  return { leaves, rib: `M0 0Q0 ${n(-len / 2)} ${n(bend)} ${n(-len)}` };
}
const big = frond(780, 190), small = frond(560, -130);
const Frond = ({ t, f, tone, s, wait }: { t: string; f: typeof big; tone: string; s: number; wait: number }) => (
  <g transform={t}>
    <g className="art-sway" style={about(0, 0, s, wait)}>
      <path d={f.leaves} fill={tone} />
      <path d={f.rib} stroke={C} strokeWidth="9" strokeLinecap="round" fill="none" />
    </g>
  </g>
);
const Leaf = () => (
  <>
    <circle cx="800" cy="200" r="76" fill={D} className="art-breathe" style={about(800, 200, 9)} />
    <Frond t="translate(-30 1010) rotate(14)" f={big} tone={A} s={8} wait={0} />
    <Frond t="translate(-40 640) rotate(40)" f={small} tone={B} s={9} wait={3} />
    <Frond t="translate(1040 1010) rotate(-12) scale(-1 1)" f={big} tone={A} s={9.5} wait={5} />
    <Frond t="translate(1040 560) rotate(-58)" f={small} tone={B} s={7.5} wait={2} />
    <Frond t="translate(90 -60) rotate(160)" f={small} tone={C} s={10} wait={6} />
  </>
);

const wave = (y: number, h: number) => {
  let d = `M-200 ${y}`;
  for (let x = -200; x < 1200; x += 200) d += `q50 ${-h} 100 0t100 0`;
  return `${d}V1100H-200Z`;
};
const Sun = () => (
  <>
    <g className="art-spin" style={about(800, 230, 160)}>
      {Array.from({ length: 20 }, (_, i) => {
        const a = (i * Math.PI) / 10, b = a + Math.PI / 10 - 0.035, R = i % 2 ? 1150 : 480;
        const p = (q: number, r: number) => `${n(800 + Math.cos(q) * r)} ${n(230 + Math.sin(q) * r)}`;
        return <path key={i} fill={i % 2 ? B : C} opacity={i % 2 ? 0.55 : 0.8} d={`M${p(a, 172)}L${p(a, R)}L${p(b, R)}L${p(b, 172)}Z`} />;
      })}
    </g>
    <circle cx="800" cy="230" r="150" fill={A} className="art-breathe" style={about(800, 230, 8)} />
    {([[820, 34, D, 0.55, 9], [872, 30, C, 0.8, 7.5], [930, 26, D, 1, 8.5]] as const).map(([y, h, f, o, s], i) => (
      <path key={y} d={wave(y, h)} fill={f} opacity={o} className="art-tide" style={{ animationDuration: `${s}s`, animationDirection: i % 2 ? 'alternate-reverse' : 'alternate' }} />
    ))}
  </>
);

const SCENES: Record<ThemeId, (p: SceneProps) => ReactNode> = { night: Night, ribbon: Ribbon, hibiscus: HibiscusScene, cloud: Cloud, moon: Moon, leaf: Leaf, sun: Sun };

export const ThemeArt = memo(function ThemeArt({ theme, className = '', still, hero }: { theme: ThemeId; className?: string; still?: boolean; hero?: boolean }) {
  const Scene = SCENES[theme];
  return (
    <svg aria-hidden viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" className={`pointer-events-none absolute inset-0 size-full ${still ? 'art-still' : ''} ${className}`}>
      <Scene hero={hero} />
    </svg>
  );
});
