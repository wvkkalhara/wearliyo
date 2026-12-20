import type { Category } from './schemas';

export interface Guess {
  category: Category;
  sub: string;
  formality: number;
  min: number;
  max: number;
}
const g = (category: Category, sub: string, formality: number, min: number, max: number): Guess => ({ category, sub, formality, min, max });

const WORDS: [RegExp, Guess][] = [
  [/hoodie/i, g('top', 'Hoodie', 1.6, 0, 19)],
  [/sweat|crewneck/i, g('top', 'Sweatshirt', 2, 4, 20)],
  [/knit|sweater|jumper|cardigan/i, g('top', 'Knitwear', 2.8, -5, 17)],
  [/t-?shirt|\btee\b|tank|polo/i, g('top', 'T-shirt', 2, 15, 37)],
  [/shirt|blouse/i, g('top', 'Shirt', 3.3, 13, 30)],
  [/jeans?\b/i, g('bottom', 'Jeans', 2.2, -5, 27)],
  [/shorts/i, g('bottom', 'Shorts', 1.7, 21, 42)],
  [/skirt/i, g('bottom', 'Skirt', 3, 14, 34)],
  [/trouser|pants?\b|chino|slacks|jogger|legging/i, g('bottom', 'Trousers', 3, 2, 29)],
  [/dress|jumpsuit|saree|sari\b/i, g('onepiece', 'Dress', 3.5, 17, 36)],
  [/coat|parka|puffer/i, g('outerwear', 'Coat', 3.4, -12, 12)],
  [/jacket|blazer/i, g('outerwear', 'Jacket', 3, 6, 18)],
  [/boots?\b/i, g('shoes', 'Boots', 3, -8, 19)],
  [/sandal|slipper/i, g('shoes', 'Sandals', 1.8, 20, 42)],
  [/loafer|heels?\b|brogue/i, g('shoes', 'Loafers', 4, 6, 32)],
  [/shoe|sneaker|trainer/i, g('shoes', 'Sneakers', 2.1, 4, 38)],
  [/\bcap\b|\bhat\b|beanie/i, g('accessory', 'Hat', 1.8, -5, 42)],
  [/bag|tote|scarf|belt|watch|\btie\b/i, g('accessory', 'Accessory', 2.8, -10, 42)],
];

/** Sensible starting values per category, used offline and when someone changes a category by hand. */
export const CATEGORY_DEFAULTS: Record<Category, Guess> = {
  top: g('top', 'Top', 2.2, 12, 32),
  bottom: g('bottom', 'Bottom', 2.6, 0, 30),
  onepiece: g('onepiece', 'Dress', 3.3, 17, 36),
  outerwear: g('outerwear', 'Jacket', 3, 2, 17),
  shoes: g('shoes', 'Shoes', 2.4, 2, 38),
  accessory: g('accessory', 'Accessory', 2.4, -10, 42),
};

export function guessFromName(fileName: string): { guess: Guess; matched: boolean } {
  const name = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
  const hit = WORDS.find(([re]) => re.test(name));
  return hit ? { guess: hit[1], matched: true } : { guess: CATEGORY_DEFAULTS.top, matched: false };
}
