import { colorName, neutralityOf } from '../src/shared/colorHarmony';
import type { Matchable } from '../src/shared/matching';
import { seasonsFor } from '../src/shared/sampleCatalog';
import { GarmentTagsSchema } from '../src/shared/schemas';
import data from './wardrobe.json';

/** A made-up closet for the matcher tests. It is never shown in the app. */
export const testCloset: Matchable[] = data.map((s) => ({
  ...GarmentTagsSchema.parse({
    title: s.title,
    category: s.category,
    subCategory: s.sub,
    hexColors: [s.hex, ...('hex2' in s && s.hex2 ? [s.hex2] : [])],
    primaryColors: [colorName(s.hex)],
    neutrality: neutralityOf([s.hex]),
    pattern: ('pattern' in s && s.pattern) || 'solid',
    fit: s.fit,
    materialGuess: s.material,
    formality: s.formality,
    seasons: seasonsFor(s.min, s.max),
    tempRangeC: { min: s.min, max: s.max },
    styleVibes: s.vibes,
    confidence: 1,
  }),
  id: s.id,
  source: 'closet',
}));
