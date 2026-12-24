import { existsSync } from 'node:fs';
import { defineConfig, fontProviders } from 'astro/config';
import node from '@astrojs/node';
import vercel from '@astrojs/vercel';
import react from '@astrojs/react';

// En desarrollo carga .env en process.env. En producción lo hace `npm start`.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  output: 'server',
  adapter: process.env.VERCEL ? vercel({ maxDuration: 60 }) : node({ mode: 'standalone' }),
  integrations: [react()],
  devToolbar: { enabled: false },
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'IBM Plex Sans',
      cssVariable: '--fuente-plex',
      weights: [400, 500, 600],
      styles: ['normal'],
      subsets: ['latin'],
    },
  ],
  vite: { ssr: { noExternal: [/^@astryxdesign\//] } },
});
