import { brand } from './brand.config';

/** Colour themes. Each one has its own palette, artwork, corner shape and movement. The first is the default. */
export interface Theme {
  id: string;
  name: string;
  note: string;
  dark?: boolean;
  canvas: string;
  surface: string;
  raise: string;
  line: string;
  ink: string;
  muted: string;
  accent: string;
  /** Main buttons, and the text on them. */
  main: string;
  onMain: string;
  /** Garment backgrounds: the pale one and the deep one. */
  padLight: string;
  padDark: string;
  /** Corner sizes for small, medium and large shapes, then buttons. */
  round: [string, string, string, string];
  /** Colours of the moving artwork, largest shape first. */
  art: [string, string, string, string];
}

const t = brand.theme;
export const THEME_IDS = ['night', 'ribbon', 'hibiscus', 'cloud', 'moon', 'leaf', 'sun'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const themes: Record<ThemeId, Theme> = {
  night: {
    id: 'night', name: 'Night', note: 'Painted sky, turning slowly', dark: true,
    canvas: t.canvas, surface: t.surface, raise: '#1a1a1f', line: t.line, ink: t.ink, muted: t.muted, accent: t.accent, main: t.ink, onMain: t.canvas,
    padLight: t.padLight, padDark: '#1e2029', round: ['0.375rem', '0.5rem', '0.75rem', '0.5rem'],
    art: ['#2f4f9b', '#6f9bd1', '#f2cf63', '#20306b'],
  },
  ribbon: {
    id: 'ribbon', name: 'Unicorn', note: 'Pink satin and a gold horn',
    canvas: '#fff0f4', surface: '#fffafb', raise: '#ffffff', line: 'rgba(120,20,62,0.14)', ink: '#3a0f24', muted: '#87506a', accent: '#b81f5a', main: '#b81f5a', onMain: '#ffffff',
    padLight: '#fbd7e2', padDark: '#561a37', round: ['0.9rem', '1.2rem', '1.6rem', '9rem'],
    art: ['#f58fb4', '#cfaef0', '#ffc6d8', '#e2a93b'],
  },
  hibiscus: {
    id: 'hibiscus', name: 'Hibiscus', note: 'Coral petals in stained glass',
    canvas: '#fff2ea', surface: '#fffaf6', raise: '#ffffff', line: 'rgba(110,30,14,0.15)', ink: '#3d140c', muted: '#87503f', accent: '#bd2f1b', main: '#bd2f1b', onMain: '#ffffff',
    padLight: '#ffd6c2', padDark: '#4f1a12', round: ['0.9rem 0.2rem', '1.1rem 0.25rem', '1.5rem 0.3rem', '1.1rem 0.25rem'],
    art: ['#f0563d', '#f98a5c', '#ffc24d', '#2f8f6b'],
  },
  cloud: {
    id: 'cloud', name: 'Cloud', note: 'Sea breeze blue, always drifting',
    canvas: '#edf6fd', surface: '#fafdff', raise: '#ffffff', line: 'rgba(12,56,104,0.14)', ink: '#0e2945', muted: '#47647f', accent: '#1a5fae', main: '#1a5fae', onMain: '#ffffff',
    padLight: '#c4e0f6', padDark: '#173a5e', round: ['0.8rem', '1rem', '1.4rem', '1.4rem'],
    art: ['#ffffff', '#e6f3fd', '#a5cdee', '#ffd979'],
  },
  moon: {
    id: 'moon', name: 'Moon', note: 'Lilac dusk and small stars',
    canvas: '#f5f1fd', surface: '#fcfaff', raise: '#ffffff', line: 'rgba(58,32,128,0.14)', ink: '#25194a', muted: '#635687', accent: '#673cc0', main: '#673cc0', onMain: '#ffffff',
    padLight: '#dcd1f7', padDark: '#2c2058', round: ['0.5rem', '0.75rem', '1rem', '0.75rem'],
    art: ['#fdf3cf', '#b9a3ec', '#f7c7dd', '#8f74d6'],
  },
  leaf: {
    id: 'leaf', name: 'Leaf', note: 'Mint shade under coconut fronds',
    canvas: '#eef7ef', surface: '#fafdfa', raise: '#ffffff', line: 'rgba(14,72,38,0.15)', ink: '#10301f', muted: '#4b6b58', accent: '#1a7347', main: '#1a7347', onMain: '#ffffff',
    padLight: '#c8e6cf', padDark: '#17402b', round: ['0.15rem 0.8rem', '0.2rem 1rem', '0.25rem 1.4rem', '0.2rem 1rem'],
    art: ['#5fb27f', '#8bcf9f', '#3b9463', '#f2d36b'],
  },
  sun: {
    id: 'sun', name: 'Sun', note: 'Butter yellow, low over the water',
    canvas: '#fff9e2', surface: '#fffdf4', raise: '#ffffff', line: 'rgba(96,66,0,0.16)', ink: '#392a06', muted: '#75602c', accent: '#8f5600', main: '#8f5600', onMain: '#ffffff',
    padLight: '#fde9a6', padDark: '#4a3509', round: ['0.25rem', '0.35rem', '0.5rem', '0.35rem'],
    art: ['#ffb938', '#ffd567', '#f7875a', '#5fb3b8'],
  },
};
export const themeList = THEME_IDS.map((id) => themes[id] as Theme & { id: ThemeId });

/** One block of CSS variables per theme, written into the page so the right colours are there on the first paint. */
export function themeCss(): string {
  return themeList
    .map((x, i) => {
      const v: Record<string, string> = {
        canvas: x.canvas, surface: x.surface, raise: x.raise, line: x.line, ink: x.ink, muted: x.muted, accent: x.accent, main: x.main, 'on-main': x.onMain,
        'pad-slate': x.padDark, 'pad-alabaster': x.padLight,
        tint: x.dark ? '#ffffff' : x.ink, shade: x.dark ? '#000000' : x.muted,
        bad: x.dark ? '#f09a8c' : '#b3261e', good: x.dark ? '#a9c7a0' : '#22683c',
        'r-md': x.round[0], 'r-lg': x.round[1], 'r-xl': x.round[2], 'r-btn': x.round[3],
      };
      x.art.forEach((c, n) => (v[`art-${n + 1}`] = c));
      return `${i ? '' : ':root,'}[data-theme='${x.id}']{${Object.entries(v).map(([k, c]) => `--${k}:${c}`).join(';')};color-scheme:${x.dark ? 'dark' : 'light'}}`;
    })
    .join('');
}
