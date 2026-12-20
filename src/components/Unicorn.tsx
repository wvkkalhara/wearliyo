import type { CSSProperties } from 'react';

/** The unicorn of the pink theme: a calm profile, a gold horn, and a mane cut like satin ribbon. Faces left in a 640 by 780 box. */
const A = 'var(--art-1)', B = 'var(--art-2)', C = 'var(--art-3)', GOLD = 'var(--art-4)', DEEP = 'var(--accent)';
const PELT = '#fffdfd', SHADOW = '#f3cddb';
const from = (x: number, y: number, s: number, wait = 0): CSSProperties => ({ transformOrigin: `${x}px ${y}px`, animationDuration: `${s}s`, animationDelay: `${-wait}s` });

/** Locks of the mane, back to front. Each one hangs from the crest and moves by itself. */
const LOCKS: [string, string, number, number, number][] = [
  ['M372 140C500 110 640 190 650 330C658 440 600 500 640 610C660 680 720 700 740 690C700 780 590 770 550 690C500 590 560 500 530 400C505 310 450 240 372 140Z', B, 372, 140, 8],
  ['M400 190C520 220 590 310 576 430C566 520 520 570 552 660C570 715 620 735 648 730C600 800 500 780 470 700C436 610 500 530 480 430C466 350 430 270 400 190Z', A, 400, 190, 7],
  ['M392 220C480 270 520 350 504 450C492 530 446 580 466 660C478 712 520 740 548 740C496 800 408 772 392 694C374 606 434 540 426 450C420 370 396 300 392 220Z', C, 392, 220, 6.5],
  ['M366 130C450 150 540 230 540 340C540 420 500 450 508 520C460 470 478 410 464 350C446 270 410 220 366 130Z', DEEP, 366, 130, 7.5],
];

export function Unicorn({ at = '', bow = true }: { at?: string; bow?: boolean }) {
  return (
    <g transform={at}>
      {LOCKS.slice(0, 2).map(([d, fill, x, y, s], i) => (
        <path key={i} className="art-sway" style={from(x, y, s, i * 2)} d={d} fill={fill} />
      ))}
      {/* Far ear, then the horn, so the head sits in front of both. */}
      <path d="M318 150C316 104 330 66 356 40C372 78 372 120 356 158Z" fill={SHADOW} />
      <g className="art-horn">
        <path d="M246 206L158 -74L300 172Z" fill={GOLD} />
        <path d="M246 206L158 -74L262 190Z" fill="#fff" opacity=".35" />
        <path d="M236 172Q268 172 286 148M222 128Q250 126 264 110M209 86Q230 84 241 70M196 44Q211 42 219 32M183 4Q192 2 197 -6" stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" opacity=".85" />
      </g>
      <path
        d="M318 146C282 156 254 182 238 222C222 268 206 300 178 340C150 380 118 410 98 440C80 468 78 498 90 518C98 530 104 534 106 546C112 566 138 574 162 566C190 556 214 552 244 552C286 552 318 538 340 512C352 580 334 670 262 790L640 790C626 640 580 480 500 340C458 262 400 180 366 140Z"
        fill={PELT}
      />
      {/* Cheek and neck shading, one soft shape each. */}
      <path d="M340 512C352 580 334 670 262 790L392 790C430 690 432 560 380 430C386 466 366 496 340 512Z" fill={SHADOW} />
      <path d="M106 546C112 566 138 574 162 566C190 556 214 552 244 552C286 552 318 538 340 512C300 528 250 524 206 530C168 536 136 552 106 546Z" fill={SHADOW} />
      <circle cx="292" cy="418" r="40" fill={A} opacity=".4" />
      {/* Closed eye, lashes, nostril, smile. */}
      <g stroke={DEEP} strokeLinecap="round" fill="none">
        <path d="M228 330Q258 366 304 336" strokeWidth="9" />
        <path d="M234 340L214 352M248 350L234 368M266 354L260 374" strokeWidth="7" />
        <path d="M118 474Q128 464 136 476" strokeWidth="7" />
        <path d="M106 538Q136 540 158 518" strokeWidth="6" opacity=".7" />
      </g>
      {/* Near ear. */}
      <path d="M322 178C302 124 312 68 346 26C380 66 394 124 376 176Z" fill={PELT} />
      <path d="M336 166C326 126 332 88 348 60C364 92 368 130 358 166Z" fill={A} opacity=".7" />
      {LOCKS.slice(2).map(([d, fill, x, y, s], i) => (
        <path key={i} className="art-sway" style={from(x, y, s, 3 + i)} d={d} fill={fill} />
      ))}
      {/* Forelock. */}
      <path className="art-sway" style={from(350, 150, 6, 1)} d="M366 150C330 150 292 180 290 226C288 262 312 280 300 318C344 296 344 256 336 226C330 200 342 170 366 150Z" fill={B} />
      <path className="art-sway" style={from(350, 150, 5.5, 2)} d="M372 152C344 168 324 200 336 240C344 268 366 280 362 310C392 280 384 244 374 220C364 196 364 170 372 152Z" fill={A} />
      {bow && (
        <g className="art-breathe" style={from(404, 190, 6)}>
          <path fill={DEEP} d="M404 190C440 260 450 300 430 350L456 338L476 358C490 300 450 240 404 190ZM404 190C372 250 360 296 372 344L346 336L330 358C322 296 356 236 404 190Z" opacity=".9" />
          <path fill={DEEP} d="M404 190C360 128 296 120 290 158C284 206 342 226 404 190ZM404 190C448 128 512 120 518 158C524 206 466 226 404 190Z" />
          <path fill={A} d="M398 190C360 160 318 150 308 166C302 190 350 206 398 190ZM410 190C448 160 490 150 500 166C506 190 458 206 410 190Z" />
          <rect x="384" y="168" width="40" height="44" rx="15" fill={A} />
        </g>
      )}
    </g>
  );
}
