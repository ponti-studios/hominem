import path from 'node:path';

import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { transform } from 'oxc-transform-react';
import { visualizer } from 'rollup-plugin-visualizer';
import type { ConfigEnv, Plugin, UserConfig } from 'vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const APP_DIR = path.resolve(import.meta.dirname, './app');
const COMPILER_CANDIDATE = /forwardRef|memo|\b(?:[A-Z]|use[A-Z0-9])/;

function reactCompiler(): Plugin {
  let sourcemap = true;

  return {
    name: 'hominem:oxc-react-compiler',
    enforce: 'pre',
    configResolved(config) {
      sourcemap = config.command !== 'build' || Boolean(config.build.sourcemap);
    },
    async transform(code, id) {
      // Match Vite's official React plugin: compile client output only.
      if (this.environment?.config.consumer !== 'client') return null;

      const filepath = id.split('?')[0]!;
      if (!filepath.startsWith(`${APP_DIR}${path.sep}`)) return null;
      if (!/\.[jt]sx?$/.test(filepath) || filepath.endsWith('.d.ts')) return null;
      if (!COMPILER_CANDIDATE.test(code)) return null;

      const result = await transform(filepath, code, {
        // Let React Router's Vite configuration own the JSX transform and
        // development flag; the compiler only needs to see JSX first.
        jsx: 'preserve',
        sourcemap,
        reactCompiler: { target: '19' },
      });

      if (result.fatal) {
        const diagnostics = result.errors
          .map((error) => `${error.message}${error.codeframe ? `\n${error.codeframe}` : ''}`)
          .join('\n\n');
        this.error(diagnostics || `Oxc React Compiler failed for ${filepath}`);
      }

      return { code: result.code, map: result.map };
    },
  };
}

export default defineConfig(({ mode }: ConfigEnv): UserConfig => {
  const isProd = mode === 'production';
  const isAnalyze = process.env.ANALYZE === 'true';
  const shouldGenerateSourceMaps = process.env.SOURCEMAP === 'true' || isAnalyze;

  return {
    plugins: [
      reactCompiler(),
      tailwindcss(),
      reactRouter(),
      VitePWA({
        // we manage public/manifest.json ourselves and link it in root.tsx,
        // so let this plugin handle just the service worker
        manifest: false,
        outDir: 'build/client',
        registerType: 'autoUpdate',
        injectRegister: false,
        devOptions: {
          // content-hashed service workers don't play nice with Vite's dev
          // optimizer, which reissues module URLs with new hashes every
          // rebundle — a worker intercepting script requests in dev would
          // serve stale optimizer output and hide Vite's reload signal. So
          // only register in production, where the build is fixed and
          // content-hashed.
          enabled: false,
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          navigateFallback: '/',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: ({ url, request }) =>
                request.method === 'GET' && url.pathname.startsWith('/api/'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'api-cache',
                networkTimeoutSeconds: 5,
                expiration: {
                  maxEntries: 200,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ request }) => request.destination === 'image',
              handler: 'CacheFirst',
              options: {
                cacheName: 'image-cache',
                expiration: {
                  maxEntries: 200,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
      ...(isAnalyze
        ? [
            visualizer({
              open: true,
              filename: 'dist/stats.html',
              gzipSize: true,
              brotliSize: true,
            }),
          ]
        : []),
    ],

    css: {
      modules: {
        localsConvention: 'camelCaseOnly' as const,
      },
      // sourcemaps only outside prod, no need to ship them in the build
      devSourcemap: !isProd,
    },

    // pre-bundle radix primitives used by lazily-loaded components so the
    // optimizer doesn't discover them mid-session — that causes
    // duplicate-React invalid-hook crashes until you hard reload
    // Pre-bundle the libraries every route can reach. Without this, Vite
    // discovers them lazily as routes are visited and can build a second React
    // copy mid-session ("Invalid hook call"), which crashes client navigation.
    // Do not force re-optimization on start: the cache is what keeps one React.
    optimizeDeps: {
      include: [
        '@base-ui/react/collapsible',
        '@hominem/rpc/react',
        '@ponti-studios/ui',
        '@ponti-studios/ui/data-display',
        '@ponti-studios/ui/feedback',
        '@ponti-studios/ui/forms',
        '@ponti-studios/ui/layout',
        '@ponti-studios/ui/navigation',
        '@ponti-studios/ui/overlays',
        '@ponti-studios/ui/primitives',
        '@ponti-studios/ui/tokens',
        '@ponti-studios/ui/utilities',
        '@radix-ui/react-dropdown-menu',
        '@radix-ui/react-slot',
        '@tanstack/react-query',
        'lucide-react',
        'motion/react',
        '@newrelic/browser-agent/loaders/browser-agent',
        'radix-ui',
        'react-hook-form',
        'react-image-crop',
        'react/compiler-runtime',
        'recharts',
        'simple-icons',
      ],
    },

    server: {
      allowedHosts: ['localhost', '.localhost'],
      port: 4445,
      strictPort: true,
    },

    resolve: {
      alias: {
        '~': path.resolve(import.meta.dirname, './app'),
      },
      dedupe: ['react', 'react-dom'],
      tsconfigPaths: true,
    },

    build: {
      cssCodeSplit: true,
      chunkSizeWarningLimit: 1200,
      minify: isProd ? 'oxc' : false,
      rollupOptions: {
        external: ['node:perf_hooks', 'perf_hooks'],
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/')) {
              // @base-ui's path contains /react/, so the rule below would
              // hoist it into vendor-react. Claim it first: the root design
              // system imports it statically, so it still loads at first
              // paint, just as its own cache-stable chunk.
              if (id.includes('/@base-ui/')) {
                return 'vendor-base-ui';
              }
              // react and react-dom split apart to each stay under the chunk size limit
              if (id.includes('/react-dom/')) {
                return 'vendor-react-dom';
              }
              if (id.includes('/react/') && !id.includes('/react-dom/')) {
                return 'vendor-react';
              }
              if (id.includes('/react-router/')) {
                return 'vendor-router';
              }
              if (id.includes('/ai/') || id.includes('/ai-sdk/')) {
                return 'vendor-ai';
              }
              if (id.includes('/@radix-ui/')) {
                return 'vendor-radix';
              }
              // icons tend to be large, keep them in their own chunk
              if (id.includes('/lucide-react/')) {
                return 'vendor-icons';
              }
              if (id.includes('/react-syntax-highlighter/')) {
                return 'vendor-syntax-highlighter';
              }
              if (
                id.includes('/react-markdown/') ||
                id.includes('/remark-') ||
                id.includes('/rehype-')
              ) {
                return 'vendor-markdown';
              }
              if (id.includes('/gsap/')) {
                return 'vendor-gsap';
              }
              return undefined;
            }
            return undefined;
          },
        },
      },
      sourcemap: shouldGenerateSourceMaps,
    },
  };
});
