import base, { browser, compose, solid, vitest } from '@riccardoperra/oxlint-config'

import ignoredPaths from './tooling/ignored-paths.json' with { type: 'json' }

const panel = ['packages/prosemirror-devtools/src/panel/**/*.tsx', 'examples/solid/**/*.tsx']

const config = compose(base, browser, vitest, {
  jsPlugins: solid.jsPlugins ?? [],
  ignorePatterns: [...ignoredPaths, '**/*.min.*'],
  overrides: [
    {
      files: [
        'packages/prosemirror-devtools/src/adapters/{react,preact}/**/*.ts',
        'examples/{invoice,preact,react-prosemirror,tanstack,tiptap}/**/*.{ts,tsx}'
      ],
      plugins: ['react'],
      rules: { 'react/exhaustive-deps': 'error', 'react/rules-of-hooks': 'error' }
    },
    {
      files: [
        'packages/prosemirror-devtools/src/adapters/preact/panel.ts',
        'examples/preact/src/ProseMirrorEditor.tsx'
      ],
      plugins: ['react'],
      rules: { 'react/immutability': 'off' }
    },
    {
      files: [
        'packages/prosemirror-devtools/src/panel/**/*.{ts,tsx}',
        'packages/prosemirror-devtools/src/adapters/solid/**/*.ts',
        'examples/solid/**/*.{ts,tsx}'
      ],
      rules: solid.rules ?? {}
    },
    ...(solid.overrides ?? []).map((preset) => ({ ...preset, files: panel })),
    {
      files: ['examples/tanstack/**/*.{ts,tsx}'],
      plugins: ['react'],
      rules: { 'react/only-export-components': ['error', { allowConstantExport: true }] }
    }
  ]
})

export default { ...config, options: { ...base.options } }
