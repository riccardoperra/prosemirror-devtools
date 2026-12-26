import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig, mergeConfig } from 'vite'

import { showcaseConfig } from '../vite-showcase.ts'
export default mergeConfig(
  defineConfig({
    plugins: [svelte()],
    resolve: { dedupe: ['svelte'] },
    server: { port: 4178 }
  }),
  showcaseConfig(['svelte'])
)
