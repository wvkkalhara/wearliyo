import { ChartNoAxesColumn, Luggage, MessageCircle, Newspaper, Package } from 'lucide-react';

/** Pages that sit one level below the main five. */
export const MORE = [
  { to: '/stylist', label: 'Stylist', Icon: MessageCircle },
  { to: '/packing', label: 'Packing', Icon: Luggage },
  { to: '/stats', label: 'Wardrobe stats', Icon: ChartNoAxesColumn },
  { to: '/guides', label: 'Guides', Icon: Newspaper },
  { to: '/orders', label: 'Orders', Icon: Package },
];
