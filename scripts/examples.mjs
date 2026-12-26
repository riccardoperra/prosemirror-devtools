// The examples published on GitHub Pages. Adding an example to the site is one row here.

/** Builds a Vite example with the inspector on, under its Pages base path. */
const vite = (name) => (base) => [
  '--filter',
  `@prosemirror-devtools/${name}-demo`,
  'exec',
  'vite',
  'build',
  '--base',
  base,
  '--outDir',
  'pages-dist',
  '--emptyOutDir'
]

/**
 * The first row is the featured card on the landing page. `inspector` says how a visitor reaches
 * the panel: `launcher` opens TanStack Devtools from its button, `inline` renders it on the page.
 */
export const examples = [
  {
    name: 'invoice',
    title: 'Invoice workbench',
    framework: 'Tiptap · React',
    description:
      'A multi-page invoice with scenarios, a load lab, recordings, agent tools and two-tab collaboration.',
    inspector: 'launcher',
    buildCommand: vite('invoice'),
    outDir: 'examples/invoice/pages-dist'
  },
  {
    name: 'tanstack',
    title: 'TanStack React',
    framework: 'React',
    description: 'The React adapter inside TanStack Devtools, with WebMCP tools.',
    inspector: 'launcher',
    buildCommand: vite('tanstack'),
    outDir: 'examples/tanstack/pages-dist'
  },
  {
    name: 'standalone',
    title: 'Standalone',
    framework: 'Vanilla',
    description: 'The framework-neutral mount, history inspector, recordings and a second panel.',
    inspector: 'inline',
    buildCommand: vite('standalone'),
    outDir: 'examples/standalone/pages-dist'
  },
  {
    name: 'tiptap',
    title: 'Tiptap',
    framework: 'Tiptap · React',
    description: 'Tiptap 3 lifecycle and middleware feeding the inline panel.',
    inspector: 'inline',
    buildCommand: vite('tiptap'),
    outDir: 'examples/tiptap/pages-dist'
  },
  {
    name: 'react-prosemirror',
    title: 'React ProseMirror',
    framework: 'React',
    description: 'A controlled editor model recorded by the native React ProseMirror recorder.',
    inspector: 'inline',
    buildCommand: vite('react-prosemirror'),
    outDir: 'examples/react-prosemirror/pages-dist'
  },
  {
    name: 'kitchen-sink',
    title: 'Kitchen sink',
    framework: 'Vanilla',
    description: 'prosemirror-collab and Yjs side by side, with transport and history inspectors.',
    inspector: 'inline',
    buildCommand: vite('collab'),
    outDir: 'examples/kitchen-sink/pages-dist'
  },
  {
    name: 'preact',
    title: 'Preact',
    framework: 'Preact',
    description: 'The Preact adapter in TanStack Preact Devtools.',
    inspector: 'launcher',
    buildCommand: vite('preact'),
    outDir: 'examples/preact/pages-dist'
  },
  {
    name: 'solid',
    title: 'Solid',
    framework: 'Solid',
    description: 'The Solid adapter in TanStack Solid Devtools.',
    inspector: 'launcher',
    buildCommand: vite('solid'),
    outDir: 'examples/solid/pages-dist'
  },
  {
    name: 'vue',
    title: 'Vue',
    framework: 'Vue',
    description: 'The Vue adapter in TanStack Vue Devtools.',
    inspector: 'launcher',
    buildCommand: vite('vue'),
    outDir: 'examples/vue/pages-dist'
  },
  {
    name: 'svelte',
    title: 'Svelte',
    framework: 'Svelte',
    description: 'The Svelte adapter in TanStack Svelte Devtools.',
    inspector: 'launcher',
    buildCommand: vite('svelte'),
    outDir: 'examples/svelte/pages-dist'
  },
  {
    name: 'angular',
    title: 'Angular',
    framework: 'Angular',
    description: 'The Angular adapter in TanStack Angular Devtools.',
    inspector: 'launcher',
    buildCommand: (base) => [
      '--filter',
      '@prosemirror-devtools/angular-demo',
      'exec',
      'ng',
      'build',
      '--configuration',
      'production,showcase',
      '--base-href',
      base,
      '--output-path',
      'pages-dist'
    ],
    outDir: 'examples/angular/pages-dist/browser'
  }
]
