import base, { angular } from '@riccardoperra/eslint-config'

import ignoredPaths from './tooling/ignored-paths.json' with { type: 'json' }

export default [
  ...base,
  { ignores: ignoredPaths },
  {
    files: ['examples/**/*.css'],
    rules: {
      'verify/class-name-case': [
        'error',
        {
          allow: [
            'ProseMirror',
            'ProseMirror-selectednode',
            'collaboration-carets__caret',
            'collaboration-carets__label',
            'node-lineItem'
          ]
        }
      ]
    }
  },
  { files: ['examples/**/tokens.css'], rules: { 'verify/no-literal-color': 'off' } },
  ...angular.map((preset) => ({ ...preset, basePath: 'examples/angular' }))
]
