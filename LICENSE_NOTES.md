# Licence notes

## On-device background removal: AGPL-3.0

`@imgly/background-removal` is licensed under the GNU Affero General Public License v3.0. If you offer a site that uses it, the AGPL asks you to offer that site's complete source code to its users under the same licence. Being loaded in the browser does not remove that duty.

You have three choices before you take real orders:

1. Keep it, and publish the complete source under AGPL-3.0 with a link to it from the site.
2. Buy a commercial licence from IMG.LY (https://img.ly).
3. Replace it. Everything goes through one small adapter, `src/lib/bgRemoval.ts`. Point it at a paid service behind your Worker, or at another model whose licence suits you, then run `npm uninstall @imgly/background-removal`.

The model files are downloaded from `staticimgly.com` the first time someone uses the feature. Photos are not sent there.

This file is a plain-language note, not legal advice.

## Everything else

React, Vite, Hono, Tailwind CSS, Zod, idb, jose, lucide-react, Workbox, Firebase and ONNX Runtime Web use permissive licences (MIT, ISC or Apache-2.0). Figtree and Hedvig Letters Serif use the SIL Open Font License 1.1.

## Artwork

The shop designs, the theme artwork and the drawn garments were made for this project. The full-size print files are private and are not in this repository.
