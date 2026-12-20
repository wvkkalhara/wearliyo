/** One policy for Worker responses and for static assets (written to dist/_headers at build time). */
const paypal = ['https://www.paypal.com', 'https://www.sandbox.paypal.com'];
const csp: Record<string, string[]> = {
  'default-src': ["'self'"],
  // blob: and wasm-unsafe-eval are needed by on-device background removal.
  'script-src': ["'self'", "'wasm-unsafe-eval'", 'blob:', 'https://apis.google.com', 'https://www.gstatic.com', 'https://www.google.com', 'https://www.googletagmanager.com', 'https://*.paypalobjects.com', ...paypal],
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com'],
  'img-src': ["'self'", 'data:', 'blob:', 'https://*.printful.com', 'https://*.amazonaws.com', 'https://*.googleusercontent.com', 'https://*.paypalobjects.com', 'https://*.google-analytics.com', 'https://www.googletagmanager.com'],
  'connect-src': ["'self'", 'blob:', 'data:', 'https://*.googleapis.com', 'https://*.google.com', 'https://*.gstatic.com', 'https://*.firebaseio.com', 'wss://*.firebaseio.com', 'https://*.firebaseapp.com', 'https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://staticimgly.com', 'https://api.open-meteo.com', 'https://geocoding-api.open-meteo.com', ...paypal],
  'frame-src': ["'self'", 'https://*.firebaseapp.com', 'https://*.firebaseio.com', 'https://accounts.google.com', 'https://www.google.com', ...paypal],
  'worker-src': ["'self'", 'blob:'],
  'manifest-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'", ...paypal],
  'frame-ancestors': ["'none'"],
};

export const securityHeaders: Record<string, string> = {
  'Content-Security-Policy': Object.entries(csp)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; '),
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(self), microphone=(), payment=(self)',
  'X-Frame-Options': 'DENY',
  // Google sign-in opens a popup that must be able to talk back to this page.
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};

export function headersFile(): string {
  const block = (path: string, h: Record<string, string>) =>
    `${path}\n${Object.entries(h)
      .map(([k, v]) => `  ${k}: ${v}`)
      .join('\n')}\n`;
  const noindex = ['/admin*', '/account', '/bag', '/checkout*', '/wardrobe*', '/match', '/lookbook', '/packing', '/stats', '/stylist', '/orders*'];
  return [
    block('/*', securityHeaders),
    block('/assets/*', { 'Cache-Control': 'public, max-age=31536000, immutable' }),
    block('/samples/*', { 'Cache-Control': 'public, max-age=604800' }),
    block('/sw.js', { 'Cache-Control': 'no-cache' }),
    ...noindex.map((p) => block(p, { 'X-Robots-Tag': 'noindex' })),
  ].join('\n');
}
