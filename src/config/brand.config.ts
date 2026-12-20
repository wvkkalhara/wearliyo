/** Every brand value in the product is read from here. Change it once to rebrand. */
export const brand = {
  name: 'LIYO',
  tagline: 'Every piece, paired.',
  description:
    'Photograph the clothes you own, get outfits matched to the weather and your day, and shop original designs that already work with your wardrobe.',
  domain: 'wearliyo.com',
  supportEmail: 'support@wearliyo.com',
  securityContact: 'mailto:security@wearliyo.com',
  securityExpires: '2027-12-19T00:00:00.000Z',
  defaultCurrency: 'USD' as const,
  displayCurrencies: ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'LKR'] as const,
  /** Add full URLs. They appear in the footer and in Organization schema. */
  socialLinks: [] as string[],
  legalEntity: { name: 'LIYO', country: 'Sri Lanka', countryCode: 'LK' },
  returnPolicyDays: 30,
  /** Production time before dispatch, in business days. */
  handlingDays: { min: 2, max: 5 },
  shippingCountries: [
    'US', 'CA', 'GB', 'IE', 'AU', 'NZ', 'DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'AT', 'PT', 'SE', 'DK', 'NO', 'FI',
    'PL', 'CZ', 'CH', 'GR', 'JP', 'KR', 'SG', 'MY', 'HK', 'IN', 'LK', 'AE', 'MX', 'BR', 'ZA',
  ] as string[],
  theme: {
    canvas: '#09090B',
    surface: '#121215',
    line: 'rgba(255,255,255,0.08)',
    ink: '#F4F4F0',
    muted: '#9A9AA3',
    accent: '#C8B9A6',
    padDark: '#1C1C21',
    padLight: '#EAEAE5',
  },
};

export type DisplayCurrency = (typeof brand.displayCurrencies)[number];
export const siteOrigin = `https://${brand.domain}`;
