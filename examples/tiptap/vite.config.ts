import react from '@vitejs/plugin-react'
import { defineConfig, mergeConfig } from 'vite'

import { showcaseConfig } from '../vite-showcase.ts'

export default mergeConfig(
  defineConfig({
    plugins: [react()],
    resolve: {
      dedupe: [
        'react',
        'react-dom',
        'prosemirror-model',
        'prosemirror-state',
        'prosemirror-view',
        'prosemirror-transform'
      ]
    },
    server: { port: 4181, strictPort: true }
  }),
  showcaseConfig(['react'])
)
