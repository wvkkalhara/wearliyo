# LIYO

A wardrobe app and shop in one Cloudflare Worker. Photograph your clothes, get the best outfit for today's weather, then the next best if something is in the laundry. The shop sells original designs, printed to order.

Phones and computers get separate interfaces (the switch is at 1024px). It installs as an app and matching works offline.

**The site starts in sandbox mode.** Everything works, but no payment is taken and nothing is printed. A "Sandbox" label shows until you go live, and search engines are asked not to index it.

## Deploy

You need Node 22 or newer and a Cloudflare account.

```powershell
npm install
```

```powershell
npx wrangler login
```

```powershell
npm run deploy
```

The first deploy creates the key-value storage by itself and prints your address, such as `https://wearliyo.your-name.workers.dev`. The eleven designs are in the shop from the first visit.

Then set two secrets. Each command asks for the value, so it never lands in your history or in this repository. The sandbox works without the second one; live mode needs it.

```powershell
npx wrangler secret put ADMIN_EMAILS
```

```powershell
npx wrangler secret put ASSET_HMAC_SECRET
```

`ADMIN_EMAILS` is the address that may open `/admin`. For `ASSET_HMAC_SECRET`, use the value already in your `.dev.vars`, or make one:

```powershell
node -e "console.log(crypto.randomBytes(32).toString('hex'))"
```

**From GitHub instead:** in Cloudflare choose Workers & Pages, Create, Import a repository. Leave the build command empty and use `npx wrangler deploy` as the deploy command. The site is built as part of it.

### Sign-in

In the Firebase console for the project:

1. Authentication, Sign-in method: turn on Google and Anonymous. People sign in with Google only. Anonymous keeps a guest's clothes until they do.
2. Authentication, Settings, Authorised domains: add your `workers.dev` address and `wearliyo.com`.
3. Publish the database rules:

```powershell
npx firebase-tools login
```

```powershell
npx firebase-tools deploy --only database,storage
```

### Image storage

Images are kept in KV until R2 is on. To move to R2, turn it on in the Cloudflare dashboard (it asks for a payment method), then:

```powershell
npx wrangler r2 bucket create liyo-media
```

Remove the slashes in front of `r2_buckets` in `wrangler.jsonc` and deploy again. Older images keep working.

## Run it on your computer

```powershell
npm run dev
```

Open http://localhost:5173. The first run creates `.env.local` and `.dev.vars`. On your own computer the account page has a "Sign in as sandbox admin" button, which does not exist on the public site.

To try the installed app and offline use, build it and open http://localhost:8787:

```powershell
npm run preview
```

Then in the browser's developer tools choose Application, Service workers, Offline.

```powershell
npm test
```

```powershell
npm run typecheck
```

## Real Printful products

1. Put your key on the `PRINTFUL_API_KEY=` line of `.dev.vars`. That file is never committed.
2. Set `PUBLIC_ORIGIN` in `wrangler.jsonc` to your live address and deploy. Printful collects the artwork from there.
3. Run:

```powershell
npm run products
```

This needs the private `artwork` folder, which is kept out of GitHub on purpose. Each drawn product is replaced by the real garment, with Printful's own photos and costs, at the same address. It is safe to run again. Add `-- --local` to try it on your computer first.

You can also upload artwork by hand in `/admin`, under New product.

If you add the Firebase service account later, the shop moves to the Firebase database. Run `npm run products` once more after that.

## Go live

Set the remaining secrets:

```powershell
npx wrangler secret put GEMINI_API_KEY
```

```powershell
npx wrangler secret put PRINTFUL_API_KEY
```

```powershell
npx wrangler secret put PRINTFUL_WEBHOOK_SECRET
```

```powershell
npx wrangler secret put PAYPAL_CLIENT_ID
```

```powershell
npx wrangler secret put PAYPAL_CLIENT_SECRET
```

```powershell
npx wrangler secret put PAYPAL_WEBHOOK_ID
```

```powershell
npx wrangler secret put RESEND_API_KEY
```

```powershell
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_EMAIL
```

```powershell
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY
```

Register the webhooks:

| Service | Address | Events |
| --- | --- | --- |
| PayPal | `/api/webhooks/paypal` | Checkout order approved; payment capture completed, denied, refunded, reversed |
| Printful | `/api/webhooks/printful` | Shipment sent, shipment delivered, order created, order updated, order failed, order canceled |

**Test with $1 on your own computer first.** In `.dev.vars`, set `MOCK_MODE="false"` and fill in the PayPal *sandbox* keys and the other secrets. Leave `PAYPAL_ENV` at `sandbox`. Run `npm run dev`, set a product to $1 in `/admin`, and buy it with a PayPal sandbox buyer account. Check that the order is marked paid once, that the email arrives, and that Printful shows a draft. While PayPal is on sandbox the order always stays a draft, so nothing is printed or billed.

Only then put the live PayPal keys on the Worker, set `MOCK_MODE` to `"false"` and `PAYPAL_ENV` to `"live"` in `wrangler.jsonc`, and deploy. If a secret is missing, the site says which one instead of guessing.

Before taking money: confirm that your PayPal account can receive business payments in your country, have the pages in `src/config/legal.ts` checked by a lawyer, and read [LICENSE_NOTES.md](LICENSE_NOTES.md).

### Search

Add `https://wearliyo.com` in Google Search Console and submit `/sitemap.xml`. In Merchant Center, add `/feeds/google-merchant.xml` as a scheduled product feed. The site also serves `/llms.txt` for AI tools that read it. Google Search does not use that file.

## Colour themes

The first visit asks who the wardrobe is for, offers all seven colours, then shows sign-in. A girl starts on pink and a boy on blue, and anyone can choose any colour. The answer also puts girls' or boys' pieces first in the shop and starter clothes; nothing is hidden. Change it under Account, and set it for a product in `/admin` under "Show first for". Shop, guide and legal links open without the question.

The colours are Night, Unicorn, Hibiscus, Cloud, Moon, Leaf and Sun. Each has its own palette, moving artwork and corner shape. Colours are in `src/config/themes.ts` and the artwork is in `src/components/ThemeArt.tsx`. Movement stops for anyone who asks their device for less motion.

## What is where

```text
src/config/        Brand, themes, guides and legal text. Rebrand here.
src/shells/        The phone and computer layouts
src/pages/         One file per screen, including the admin studio
src/components/    Shared pieces: flat lay, theme art, uploader, search
src/lib/           Offline storage, sync, matching state, sign-in, themes
src/shared/        Used by both sides: schemas, outfit matching, colour, prices
src/sw.ts          Offline support
src/worker/        The server
  index.ts         Routes and scheduled jobs
  routes/          public, user, admin, webhooks
  services/        Orders, catalogue, design studio
  providers/       AI, payments, printing, email, try-on adapters
  rtdb.ts          Firebase database, or KV in sandbox mode
  media.ts         R2, or KV until R2 is on
scripts/           Asset drawing and the product importer
tests/             Security, pricing and matching tests
database.rules.json, storage.rules, firebase.json
wrangler.jsonc, vite.config.ts
```

## Known limits

- Background removal and recognition need a connection. Cloudflare includes 5,000 image jobs a month and 10,000 AI units a day for free. Past that, photos are kept with their background and tags are guessed from colour.
- A photo of someone wearing clothes keeps the person in the cut-out. One piece laid flat or on a hanger looks best.
- Virtual try-on has an adapter but no screen. `VTON_ENABLED` stays `"false"`.
