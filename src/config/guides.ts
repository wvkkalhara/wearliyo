export interface Section {
  heading: string;
  body: string[];
  list?: string[];
}
export interface Guide {
  slug: string;
  title: string;
  description: string;
  readMinutes: number;
  published: string;
  updated: string;
  image: string;
  imageAlt: string;
  sections: Section[];
}

/** Edit, add or remove guides here. Pages, sitemap, Markdown and llms.txt update on the next deploy. */
export const guides: Guide[] = [
  {
    slug: 'capsule-wardrobe',
    title: 'Build a capsule wardrobe from clothes you already own',
    description: 'A practical way to find the 20 or so pieces that do most of the work, and to spot the one gap worth filling.',
    readMinutes: 5,
    published: '2026-11-10',
    updated: '2026-12-12',
    image: '/samples/starter/smp-coat-camel.webp',
    imageAlt: 'Camel wool overcoat laid flat, front view',
    sections: [
      { heading: 'Start with what you wore last month', body: ['Skip the empty-the-closet exercise. Write down what you wore in the last four weeks. Those pieces already passed the only test that matters, and there are usually fewer than 25 of them.', 'Everything else goes to one side of the rail. You are not throwing it out. You are finding out whether you miss it.'] },
      { heading: 'Count outfits, not pieces', body: ['Four tops and three bottoms make twelve outfits if every top works with every bottom. If half the pairs clash, they make six. Adding a fifth top that only works with one pair of trousers adds one outfit. Adding one that works with all three adds three.', 'This is the number to raise. A smaller closet with more working pairs beats a bigger one with fewer.'] },
      { heading: 'Pick two neutrals and one colour', body: ['Choose a dark neutral and a light one for the pieces you wear most: trousers, shoes, coats. Navy and stone, black and cream, charcoal and white all work. Then let one colour show up in knitwear, shirts or accessories.'], list: ['Dark neutral: trousers, coat, one pair of shoes', 'Light neutral: tees, a shirt, sneakers', 'One colour: a knit, a scarf, a cap'] },
      { heading: 'Cover your real temperatures', body: ['Look up the coldest and warmest normal days where you live. Check that you can dress for both, and for the middle. Most people own plenty for the extremes and nothing for 10 to 16 degrees, when a light jacket or an overshirt does the work.'] },
      { heading: 'Fill one gap, then stop', body: ['When you find yourself reaching for something that is not there twice in a month, that is a gap. Buy that one piece. Wait another month before deciding on the next.'] },
    ],
  },
  {
    slug: 'colour-pairing',
    title: 'How to pair colours without thinking about it',
    description: 'Five dependable colour relationships, when each one works, and the quick check that catches most mistakes.',
    readMinutes: 4,
    published: '2026-11-14',
    updated: '2026-12-12',
    image: '/samples/starter/smp-knit-rust.webp',
    imageAlt: 'Rust ribbed wool knit laid flat, front view',
    sections: [
      { heading: 'Neutral anchor', body: ['One colour, everything else neutral. A rust knit with black trousers. A blue shirt with stone chinos. It is the easiest approach and it almost never fails, because nothing competes with the colour.', 'Navy, dark denim, olive, tan and charcoal all behave as neutrals in clothes, even though they are technically colours.'] },
      { heading: 'Monochrome', body: ['One colour from top to bottom. It looks deliberate when the textures differ: wool with cotton, denim with jersey. If both pieces are the same fabric and almost the same shade, it looks like a uniform that missed.'] },
      { heading: 'Analogous', body: ['Neighbours on the colour wheel, such as olive with teal or burgundy with rust. Keep one lighter than the other so the line between them is clear.'] },
      { heading: 'Complementary', body: ['Opposites, such as blue and rust. Each makes the other look stronger, so use one for the large piece and the other for something small: a scarf, a cap, a stripe.'] },
      { heading: 'The squint test', body: ['Stand back and half close your eyes. If you can see where the top ends and the trousers start, the outfit has enough contrast. If it all blurs together, change the lightness of one piece before you change its colour.'] },
    ],
  },
  {
    slug: 'fabric-weight',
    title: 'What GSM means and how heavy your tee should be',
    description: 'Fabric weight explained in plain terms, with a guide to which weight suits which weather.',
    readMinutes: 3,
    published: '2026-11-20',
    updated: '2026-12-12',
    image: '/samples/store/liyo-oruwa-heavyweight-tee-white-front.webp',
    imageAlt: 'White heavyweight cotton tee with a sailing canoe print, front view',
    sections: [
      { heading: 'GSM is weight, not quality', body: ['GSM stands for grams per square metre. It tells you how much a square metre of the fabric weighs. Heavier cloth holds its shape and hides what is underneath. Lighter cloth breathes and drapes. Neither is better.'] },
      { heading: 'Tees', body: ['The same cotton behaves very differently as the weight goes up.'], list: ['120 to 150 gsm: light, slightly sheer in white, good in humid heat', '160 to 190 gsm: the usual everyday weight', '200 to 240 gsm: structured, boxy, opaque, warmer', 'Above 250 gsm: closer to a light sweatshirt'] },
      { heading: 'Sweatshirts and hoodies', body: ['Around 280 gsm layers well under a coat. From 330 gsm upward a hoodie can replace a light jacket on a dry day.'] },
      { heading: 'Match the weight to your day', body: ['If it is above 28 degrees and humid, choose a lighter tee than you think you want. If you are in air conditioning most of the day, a heavyweight tee is comfortable all year.'] },
    ],
  },
  {
    slug: 'garment-care',
    title: 'Make printed clothes last',
    description: 'Washing, drying and ironing printed cotton so the artwork and the fabric age at the same pace.',
    readMinutes: 3,
    published: '2026-11-26',
    updated: '2026-12-12',
    image: '/samples/starter/smp-tee-white.webp',
    imageAlt: 'White cotton tee laid flat, front view',
    sections: [
      { heading: 'Wash cold and inside out', body: ['Friction wears prints more than water does. Turning the garment inside out means the drum rubs the plain side. Thirty degrees or colder is enough for anything that is not actually dirty.'] },
      { heading: 'Skip the dryer', body: ['Heat is what cracks prints and shrinks cotton. Hang the garment or lay it flat. If you have to use a dryer, choose low heat and take it out while it is slightly damp.'] },
      { heading: 'Iron around the print', body: ['Iron the reverse side, on a medium setting, with no steam directly on the artwork.'] },
      { heading: 'Wash less often', body: ['A tee needs washing after a day or two. Jeans, knitwear and jackets can go many wears. Airing a piece overnight does more than most people expect.'], list: ['Tees and shirts: 1 to 2 wears', 'Sweatshirts and hoodies: 4 to 6 wears', 'Jeans: 8 to 10 wears', 'Coats: once or twice a season'] },
    ],
  },
];
