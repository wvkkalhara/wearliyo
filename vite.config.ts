import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { brand } from './src/config/brand.config';
import { themeCss } from './src/config/themes';
import { headersFile } from './src/shared/securityHeaders';

/** Fills index.html and the theme variables from brand.config.ts, and writes the static security headers. */
function brandPlugin(): Plugin {
  const t = brand.theme;
  return {
    name: 'brand',
    transformIndexHtml: {
      // Before Vite reads the inline styles.
      order: 'pre',
      handler: (html) =>
      html
        .replaceAll('%BRAND_NAME%', brand.name)
        .replaceAll('%BRAND_TITLE%', `${brand.name}: ${brand.tagline}`)
        .replaceAll('%BRAND_DESCRIPTION%', brand.description)
        .replaceAll('%BRAND_CANVAS%', t.canvas)
        .replace(
          '%BRAND_VARS%',
          themeCss(),
        ),
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile() });
    },
  };
}

const worker = 'http://localhost:8787';
const proxied = ['/api', '/feeds', '/media', '/sitemap.xml', '/robots.txt', '/llms.txt', '/llms-full.txt', '/manifest.webmanifest', '/.well-known'];

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    brandPlugin(),
    {
      // The background remover bundles a package that needs `unsafe-eval`. Swap it so the strict policy can stay.
      name: 'safe-ndarray',
      enforce: 'pre' as const,
      transform(code: string, id: string) {
        if (!/@imgly[\\/]background-removal[\\/]dist[\\/]index\.mjs/.test(id)) return null;
        const mark = 'var require_ndarray = __commonJS({';
        if (!code.includes(mark)) throw new Error('background-removal changed: check the ndarray replacement in vite.config.ts');
        const shim = fileURLToPath(new URL('./src/lib/safeNdarray.ts', import.meta.url)).replaceAll('\\', '/');
        return { code: `import safeNdarray from ${JSON.stringify(shim)};\n${code.replace(mark, () => `var require_ndarray = () => safeNdarray;\nvar unused_ndarray = __commonJS({`)}`, map: null };
      },
    },
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      // The Worker builds the manifest from brand.config.ts.
      manifest: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff2}', 'samples/starter/*.webp', 'icons/icon-192.png', 'favicon.png'],
        // Heavy features load when they are first used.
        globIgnores: ['**/bgRemoval-*', '**/ort*', '**/Admin*', '**/webgpu*', '**/*.wasm'],
        maximumFileSizeToCacheInBytes: 1_500_000,
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { port: 5173, strictPort: true, proxy: Object.fromEntries(proxied.map((p) => [p, { target: worker, changeOrigin: true }])) },
  build: { target: 'es2022', sourcemap: false },
  test: { include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
