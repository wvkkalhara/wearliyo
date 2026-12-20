import { brand } from './brand.config';
import type { Section } from './guides';

export interface LegalPage {
  slug: string;
  title: string;
  description: string;
  updated: string;
  sections: Section[];
}
const { name, supportEmail, legalEntity, returnPolicyDays, handlingDays } = brand;

/** Starting text that matches how the app works today. Have a lawyer review it before taking real orders. */
export const legalPages: LegalPage[] = [
  {
    slug: 'shipping',
    title: 'Shipping',
    description: `Where ${name} ships, how long it takes and what it costs.`,
    updated: '2026-12-20',
    sections: [
      { heading: 'Made after you order', body: [`Every piece is printed for you. Production usually takes ${handlingDays.min} to ${handlingDays.max} business days before it ships.`] },
      { heading: 'Delivery time and cost', body: ['Checkout shows the shipping price and delivery estimate for your address before you pay. Estimates come from our print partner and are not guaranteed, especially around holidays.'] },
      { heading: 'Customs and import tax', body: ['If your order crosses a border, your country may charge import duty or tax. Unless checkout says otherwise, those charges are yours to pay to the carrier.'] },
      { heading: 'Tracking', body: ['We email a tracking link when your parcel leaves the print studio. You can also open your order page at any time.'] },
      { heading: 'Lost parcels', body: [`If tracking has not moved for 14 days, or the parcel is marked delivered and you do not have it, write to ${supportEmail} and we will look into it with the carrier.`] },
    ],
  },
  {
    slug: 'returns',
    title: 'Returns and replacements',
    description: `${name} replaces or refunds faulty, misprinted and wrong items within ${returnPolicyDays} days of delivery.`,
    updated: '2026-12-20',
    sections: [
      { heading: 'Faulty, misprinted or wrong', body: [`If a piece arrives damaged, misprinted or is not what you ordered, email ${supportEmail} within ${returnPolicyDays} days of delivery with your order number and a photo. We will send a replacement or refund you, and you do not pay for either. You usually do not need to send the piece back.`] },
      { heading: 'Size and change of mind', body: ['Pieces are made to order, so we cannot usually accept returns because of size or a change of mind. Please check the size chart against something you already own before you order.'] },
      { heading: 'Your legal rights', body: ['Some countries give you cancellation or return rights that a store cannot remove, for example for online purchases in the EU and UK. Nothing on this page limits those rights.'] },
      { heading: 'Cancelling an order', body: [`Write to ${supportEmail} as soon as you can. We can cancel and refund an order until it goes into production.`] },
    ],
  },
  {
    slug: 'privacy',
    title: 'Privacy',
    description: `What ${name} stores, why, who handles it and how to delete it.`,
    updated: '2026-12-20',
    sections: [
      { heading: 'Your wardrobe is private', body: ['Photos of your clothes are stored so that only your signed-in account can open them. They are never shown in the store or used in marketing. When you add a photo, Cloudflare removes the background and reads what the garment is. The copy used for that is not kept.'] },
      { heading: 'What we store', body: ['Only what the features need.'], list: ['Account: email address and display name if you sign in', 'Wardrobe: photos, tags, notes, wear history, outfits and packing lists you save', 'Preferences: your colour, units and whether to show girls’ or boys’ pieces first, if you choose one', 'Orders: name, email, delivery address, items and payment reference', 'Technical: short-lived request counts by IP address, to prevent abuse'] },
      { heading: 'Who handles data for us', body: ['We use a small number of service providers.'], list: ['Google Firebase: sign-in and database', 'Cloudflare: hosting, photo storage, background removal, and reading garment photos and stylist messages', 'Google Gemini: may read garment photos and stylist messages instead, if we turn it on', 'PayPal: payments. We never see your card number', 'Printful: prints and ships your order, so it receives your name and address', 'Resend: order emails', 'Open-Meteo: forecasts, using an approximate location'] },
      { heading: 'Analytics', body: ['Analytics are off until you turn them on, and you can turn them off again in your account.'] },
      { heading: 'Keeping and deleting', body: ['You can delete your account from the Account page. That removes your photos, wardrobe, outfits and profile. Order records are kept for as long as tax law requires. Unpaid orders are deleted after seven days.'] },
      { heading: 'Contact', body: [`${legalEntity.name}, ${legalEntity.country}. Write to ${supportEmail} for any privacy request.`] },
    ],
  },
  {
    slug: 'terms',
    title: 'Terms',
    description: `The terms for using the ${name} app and store.`,
    updated: '2026-12-20',
    sections: [
      { heading: 'Who we are', body: [`${name} is run by ${legalEntity.name} from ${legalEntity.country}. Contact us at ${supportEmail}.`] },
      { heading: 'Using the app', body: ['Upload only photos you have the right to use. Do not upload anything unlawful, or try to break, overload or scrape private parts of the service.'] },
      { heading: 'Outfit suggestions', body: ['Suggestions, tags and stylist replies are generated automatically and can be wrong. Check the care label on your clothes and the weather outside before relying on them.'] },
      { heading: 'Buying', body: ['Prices are set and charged in US dollars. Amounts shown in other currencies are estimates, and your bank sets the final rate. A contract is formed when we confirm your order by email. If a price is clearly wrong, we may cancel the order and refund you in full.'] },
      { heading: 'Our designs', body: [`The artwork on ${name} products belongs to ${legalEntity.name}. Buying a piece does not give you the right to reproduce the design.`] },
      { heading: 'Liability', body: ['We are responsible for losses that are a foreseeable result of our breaking these terms. Nothing here limits liability that the law does not allow us to limit.'] },
    ],
  },
];
