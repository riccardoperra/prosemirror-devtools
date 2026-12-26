import { readFileSync } from 'node:fs'

import { parse } from 'postcss'
import { defineConfig } from 'tsdown'
import solid from 'unplugin-solid/rolldown'

const isWatchMode = process.argv.includes('--watch')

const scopedCodeUI = {
  name: 'scope-codeui',
  load: {
    filter: { id: /[/\\]@codeui[/\\]styles[/\\]dist[/\\][^/\\]+\.css$/ },
    handler(id: string) {
      const css = parse(readFileSync(id, 'utf8'), { from: id })
      css.walkAtRules('scope', (scope) => {
        scope.assign({ params: scope.params.replaceAll(':root', ':scope') })
      })
      css.walkRules((rule) => {
        const selectors = rule.selectors.map((selector) =>
          selector
            .replaceAll(':root', ':scope')
            .replace(/^(\[data-cui-(?:theme|density|palette)\b)/, ':scope$1')
        )
        rule.assign({ selectors })
      })
      return `@layer pm-inspector { @scope ([data-prosemirror-ui]) {\n${css.toString()}\n} }`
    }
  }
}

export default defineConfig({
  plugins: [scopedCodeUI, solid()],
  entry: {
    index: 'src/index.ts',
    core: 'src/core/index.ts',
    recordings: 'src/recordings/index.ts',
    'recordings-panel': 'src/recordings-panel.ts',
    'recordings-panel/production/index': 'src/production/recordings-panel.ts',
    agent: 'src/agent/index.ts',
    performance: 'src/performance/index.ts',
    'styles/index': 'src/styles/index.ts',
    'internal/react-extension': 'src/adapters/react/extension.ts',
    'react/index': 'src/adapters/react/index.ts',
    'react/production/index': 'src/adapters/react/production/index.ts',
    'preact/index': 'src/adapters/preact/index.ts',
    'preact/production/index': 'src/adapters/preact/production/index.ts',
    'solid/index': 'src/adapters/solid/index.ts',
    'solid/production/index': 'src/adapters/solid/production/index.ts',
    'vue/index': 'src/adapters/vue/index.ts',
    'vue/production/index': 'src/adapters/vue/production/index.ts',
    'svelte/index': 'src/adapters/svelte/index.ts',
    'svelte/production/index': 'src/adapters/svelte/production/index.ts',
    'angular/index': 'src/adapters/angular/index.ts',
    'angular/production/index': 'src/adapters/angular/production/index.ts',
    tiptap: 'src/adapters/tiptap/index.ts',
    standalone: 'src/standalone.ts',
    'standalone/production/index': 'src/production/standalone.ts',
    'react-prosemirror': 'src/adapters/react-prosemirror/index.ts',
    'inspectors/history': 'src/inspectors/history.ts',
    'inspectors/collab': 'src/inspectors/collab.ts',
    'inspectors/transport': 'src/inspectors/transport.ts',
    'inspectors/yjs': 'src/inspectors/yjs.ts',
    'inspectors/tiptap': 'src/inspectors/tiptap.ts'
  },
  format: 'esm',
  dts: true,
  sourcemap: true,
  css: {
    fileName: 'prosemirror-inspector.css',
    inject: true,
    lightningcss: { projectRoot: import.meta.dirname },
    modules: {
      generateScopedName: '[local]_[hash]',
      localsConvention: 'camelCaseOnly'
    },
    splitting: false,
    target: false
  },
  clean: !isWatchMode,
  platform: 'neutral',
  deps: {
    alwaysBundle: [
      /^@codeui\/styles(?:\/|$)/,
      /^@tanstack\/charts(?:\/|$)/,
      /^@tanstack\/solid-charts(?:\/|$)/,
      /^d3-scale(?:\/|$)/
    ],
    onlyBundle: [
      '@codeui/styles',
      '@tanstack/charts',
      '@tanstack/solid-charts',
      'd3-array',
      'd3-color',
      'd3-format',
      'd3-interpolate',
      'd3-scale',
      'd3-shape',
      'internmap'
    ],
    neverBundle: [
      /^@angular\/core/,
      /^@tanstack\/devtools-utils/,
      /^@tanstack\/react-devtools/,
      /^preact(?:\/|$)/,
      /^prosemirror-/,
      /^react(?:\/|$)/,
      /^react-dom(?:\/|$)/,
      /^solid-js(?:\/|$)/,
      /^svelte(?:\/|$)/,
      /^vue(?:\/|$)/
    ]
  }
})
