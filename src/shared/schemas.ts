import { z } from 'zod';

export const CATEGORIES = ['top', 'bottom', 'onepiece', 'outerwear', 'shoes', 'accessory'] as const;
export const SLOTS = ['outerwear', 'top', 'bottom', 'shoes', 'accessory'] as const;
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export const OCCASIONS = ['everyday', 'work', 'evening', 'active', 'travel', 'formal'] as const;
export const PATTERNS = ['solid', 'stripe', 'check', 'graphic', 'print', 'texture'] as const;
export const FITS = ['slim', 'regular', 'relaxed', 'boxy', 'oversized', 'wide'] as const;

export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;
export type Slot = (typeof SLOTS)[number];
export const OccasionSchema = z.enum(OCCASIONS);
export type Occasion = z.infer<typeof OccasionSchema>;

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const IdSchema = z.string().regex(/^[A-Za-z0-9_-]{4,64}$/);
const Id = IdSchema;
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** One tag schema for closet pieces and store garments, so both can be matched together. */
/** Who a piece is aimed at. It only changes the order things are shown in, and nothing is hidden. */
export const SuitsSchema = z.enum(['any', 'girl', 'boy']);
export type Suits = z.infer<typeof SuitsSchema>;

export const GarmentTagsSchema = z.object({
  title: z.string().trim().min(1).max(80),
  category: CategorySchema,
  subCategory: z.string().trim().max(40).default(''),
  primaryColors: z.array(z.string().max(24)).max(4).default([]),
  hexColors: z.array(Hex).min(1).max(5),
  neutrality: z.number().min(0).max(1),
  pattern: z.enum(PATTERNS).default('solid'),
  fit: z.enum(FITS).default('regular'),
  materialGuess: z.string().max(60).default(''),
  /** 1 is gym wear, 5 is black tie. */
  formality: z.number().min(1).max(5),
  seasons: z.array(z.enum(SEASONS)).default([]),
  tempRangeC: z.object({ min: z.number().min(-40).max(50), max: z.number().min(-40).max(55) }),
  styleVibes: z.array(z.string().max(24)).max(6).default([]),
  confidence: z.number().min(0).max(1).default(0.5),
});
export type GarmentTags = z.infer<typeof GarmentTagsSchema>;

export const WardrobeItemSchema = GarmentTagsSchema.extend({
  id: Id,
  imageKey: z.string().max(200).default(''),
  inLaundry: z.boolean().default(false),
  wearCount: z.number().int().min(0).max(100000).default(0),
  purchasePriceUsd: z.number().min(0).max(1000000).optional(),
  lastWornAt: z.number().optional(),
  notes: z.string().max(500).optional(),
  updatedAt: z.number(),
  createdAt: z.number(),
});
export type WardrobeItem = z.infer<typeof WardrobeItemSchema>;

export const HARMONIES = ['Monochrome', 'Analogous', 'Complementary', 'Neutral Anchor', 'Contrast'] as const;
export type HarmonyType = (typeof HARMONIES)[number];

export const LookbookSchema = z.object({
  id: Id,
  name: z.string().trim().min(1).max(80),
  occasion: OccasionSchema.default('everyday'),
  itemIds: z.array(Id).max(12).default([]),
  storeProductIds: z.array(Id).max(6).default([]),
  rationale: z.string().max(600).default(''),
  harmonyType: z.enum(HARMONIES).default('Neutral Anchor'),
  plannedDate: Day.optional(),
  wornDates: z.array(z.string().max(10)).max(400).default([]),
  createdAt: z.number(),
  updatedAt: z.number().default(0),
});
export type Lookbook = z.infer<typeof LookbookSchema>;

export const PackingListSchema = z.object({
  id: Id,
  destination: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  startDate: Day,
  endDate: Day,
  weatherSummary: z.string().max(300).default(''),
  itemIds: z.array(Id).max(40).default([]),
  checkedIds: z.array(z.string().max(64)).max(80).default([]),
  outfitCount: z.number().int().min(0).default(0),
  createdAt: z.number(),
  updatedAt: z.number().default(0),
});
export type PackingList = z.infer<typeof PackingListSchema>;

export const PreferencesSchema = z.object({
  tempUnit: z.enum(['C', 'F']).default('C'),
  currency: z.enum(['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'LKR']).default('USD'),
  theme: z.enum(['night', 'ribbon', 'hibiscus', 'cloud', 'moon', 'leaf', 'sun']).catch('night'),
  padTheme: z.enum(['slate', 'alabaster']).default('slate'),
  wearer: SuitsSchema.catch('any'),
  mixStoreInMatches: z.boolean().default(false),
  analyticsConsent: z.enum(['unset', 'granted', 'denied']).default('unset'),
  haptics: z.boolean().default(true),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

export const VariantSchema = z.object({
  id: Id,
  sku: z.string().max(80),
  externalVariantId: z.number().int(),
  color: z.string().max(40),
  colorHex: Hex,
  size: z.string().max(12),
  priceUsd: z.number().positive().max(10000),
  costUsd: z.number().min(0).default(0),
  inStock: z.boolean().default(true),
});
export type Variant = z.infer<typeof VariantSchema>;

export const ProductSchema = z.object({
  id: Id,
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(100),
  title: z.string().min(1).max(120),
  shortSummary: z.string().max(240).default(''),
  description: z.string().max(4000).default(''),
  status: z.enum(['draft', 'active', 'archived']),
  category: CategorySchema,
  designId: Id,
  provider: z.enum(['printful', 'printify']).default('printful'),
  externalProductId: z.string().max(80).default(''),
  technique: z.string().max(40).default('dtg'),
  placement: z.string().max(40).default('front'),
  priceUsd: z.number().positive().max(10000),
  compareAtUsd: z.number().positive().optional(),
  variants: z.array(VariantSchema).min(1).max(200),
  mockupUrls: z.array(z.string().max(500)).default([]),
  mockupAlts: z.array(z.string().max(240)).default([]),
  /** Transparent image for outfit canvases, when one exists. */
  cutoutUrl: z.string().max(500).default(''),
  suits: SuitsSchema.default('any'),
  tags: GarmentTagsSchema,
  fabricSpec: z.object({
    composition: z.string().max(160).default(''),
    gsm: z.number().min(0).max(1200).default(0),
    notes: z.string().max(300).default(''),
  }),
  sizeChart: z
    .array(z.object({ size: z.string(), chestCm: z.number(), lengthCm: z.number(), sleeveCm: z.number().optional() }))
    .default([]),
  careInstructions: z.array(z.string().max(160)).default([]),
  seoTitle: z.string().max(80).default(''),
  seoDescription: z.string().max(200).default(''),
  faqs: z.array(z.object({ q: z.string().max(200), a: z.string().max(800) })).default([]),
  mockupTaskId: z.string().max(80).optional(),
  publishedAt: z.number().default(0),
  updatedAt: z.number(),
});
export type Product = z.infer<typeof ProductSchema>;

/** What the public API returns. Production cost and print file ids stay server-side. */
export type PublicVariant = Omit<Variant, 'costUsd' | 'externalVariantId'>;
export type PublicProduct = Omit<Product, 'designId' | 'externalProductId' | 'mockupTaskId' | 'variants'> & {
  variants: PublicVariant[];
};

export const AddressSchema = z.object({
  name: z.string().trim().min(2).max(80),
  address1: z.string().trim().min(3).max(120),
  address2: z.string().trim().max(120).default(''),
  city: z.string().trim().min(1).max(80),
  stateCode: z.string().trim().max(10).default(''),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  zip: z.string().trim().max(20).default(''),
  phone: z.string().trim().max(30).default(''),
});
export type Address = z.infer<typeof AddressSchema>;

export const CartLineSchema = z.object({
  productId: Id,
  variantId: Id,
  quantity: z.number().int().min(1).max(10),
});
export type CartLine = z.infer<typeof CartLineSchema>;

export const ShippingQuoteRequest = z.object({
  items: z.array(CartLineSchema).min(1).max(20),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  stateCode: z.string().max(10).default(''),
  zip: z.string().max(20).default(''),
});

export const CheckoutCreateRequest = z.object({
  items: z.array(CartLineSchema).min(1).max(20),
  email: z.email().max(160),
  shippingAddress: AddressSchema,
  idempotencyKey: z.uuid(),
});
export const CheckoutCaptureRequest = z.object({
  orderId: Id,
  externalOrderId: z.string().min(4).max(80),
});

export const ORDER_STATUSES = [
  'pending',
  'capturing',
  'paid',
  'submitting',
  'submitted',
  'in_production',
  'shipped',
  'delivered',
  'fulfillment_failed',
  'canceled',
  'refunded',
  'payment_failed',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const OrderSchema = z.object({
  id: Id,
  uid: z.string().optional(),
  guestEmailHash: z.string(),
  trackingTokenHash: z.string(),
  requestHash: z.string().default(''),
  email: z.string(),
  status: z.enum(ORDER_STATUSES),
  items: z.array(
    z.object({
      productId: Id,
      variantId: Id,
      slug: z.string(),
      title: z.string(),
      color: z.string(),
      size: z.string(),
      sku: z.string(),
      quantity: z.number(),
      unitPriceUsd: z.number(),
      externalVariantId: z.number(),
      designId: z.string(),
      placement: z.string().default('front'),
      technique: z.string().default('dtg'),
      imageUrl: z.string().default(''),
    }),
  ),
  shippingAddress: AddressSchema,
  shippingMethod: z.string().default('STANDARD'),
  subtotalUsd: z.number(),
  shippingUsd: z.number(),
  discountUsd: z.number().default(0),
  totalUsd: z.number(),
  payment: z.object({
    provider: z.string(),
    externalOrderId: z.string().default(''),
    captureId: z.string().default(''),
    verifiedAt: z.number().default(0),
  }),
  fulfillment: z.object({
    provider: z.string(),
    externalOrderId: z.string().default(''),
    shipmentStatus: z.string().default(''),
    carrier: z.string().default(''),
    trackingNumber: z.string().default(''),
    trackingUrl: z.string().default(''),
    retries: z.number().default(0),
    lastError: z.string().default(''),
  }),
  idempotencyKey: z.string(),
  timeline: z.array(z.object({ at: z.number(), status: z.string(), note: z.string().default('') })).default([]),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Order = z.infer<typeof OrderSchema>;

export interface PublicOrder {
  id: string;
  status: OrderStatus;
  subtotalUsd: number;
  shippingUsd: number;
  discountUsd: number;
  totalUsd: number;
  timeline: { at: number; status: string; note: string }[];
  createdAt: number;
  updatedAt: number;
  items: { productId: string; slug: string; title: string; color: string; size: string; quantity: number; unitPriceUsd: number; imageUrl: string }[];
  shipTo: { name: string; city: string; countryCode: string };
  tracking: { carrier: string; number: string; url: string };
}

export const MatchRequestSchema = z.object({
  occasion: OccasionSchema.default('everyday'),
  tempC: z.number().min(-40).max(50),
  wet: z.boolean().default(false),
  lockedIds: z.array(Id).max(6).default([]),
  mixStore: z.boolean().default(false),
  seed: z.number().int().default(1),
  useStylist: z.boolean().default(false),
});

export const SyncMutationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('item.put'), value: WardrobeItemSchema }),
  z.object({ kind: z.literal('item.delete'), id: Id }),
  z.object({ kind: z.literal('look.put'), value: LookbookSchema }),
  z.object({ kind: z.literal('look.delete'), id: Id }),
  z.object({ kind: z.literal('pack.put'), value: PackingListSchema }),
  z.object({ kind: z.literal('pack.delete'), id: Id }),
  z.object({ kind: z.literal('prefs.put'), value: PreferencesSchema }),
]);
export type SyncMutation = z.infer<typeof SyncMutationSchema>;

export interface DayWeather {
  date: string;
  minC: number;
  maxC: number;
  rainMm: number;
  code: number;
}
export interface Weather {
  tempC: number;
  feelsC: number;
  wet: boolean;
  code: number;
  daily: DayWeather[];
}
export interface Place {
  name: string;
  country: string;
  lat: number;
  lon: number;
}
export interface ShippingRate {
  id: string;
  name: string;
  rateUsd: number;
  minDays: number;
  maxDays: number;
}
