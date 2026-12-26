import solid from 'unplugin-solid/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [solid()],
  css: {
    modules: {
      generateScopedName: '[local]',
      localsConvention: 'camelCaseOnly'
    }
  },
  test: {
    css: {
      include: [/\.module\.css$/],
      modules: {
        classNameStrategy: 'non-scoped'
      }
    },
    environment: 'jsdom',
    maxWorkers: 4,
    coverage: {
      reporter: ['text', 'json', 'html']
    }
  }
})
