import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { ESLint } from 'eslint'

const require = createRequire(import.meta.url)
const root = dirname(import.meta.dirname)

function run(tool, args, { input = '', exit = 0 } = {}) {
  const manifest = require.resolve(tool + '/package.json')
  const cli = join(dirname(manifest), require(manifest).bin[tool])
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, input, encoding: 'utf8' })
  if (result.error) throw result.error
  assert.equal(result.status, exit, result.stderr || result.stdout)
  return result.stdout
}

test('Oxlint rejects unstable identities and focused tests, but permits JSON output', async () => {
  const fixtures = await mkdtemp(join(tmpdir(), 'inspector-check-'))
  try {
    const source = join(fixtures, 'capture.ts')
    await writeFile(source, 'export const key = JSON.stringify({label:"capture"})')
    await writeFile(
      join(fixtures, 'capture.test.ts'),
      `import {test, expect} from 'vitest'
      test.only('focused', () => { expect(1).toBe(1) })`
    )
    const report = JSON.parse(
      run('oxlint', ['--config', 'oxlint.config.ts', '--format=json', fixtures], { exit: 1 })
    )
    assert.equal(report.number_of_files, 2)
    assert.deepEqual(report.diagnostics.map(({ code }) => code).sort(), [
      'verify(no-json-identity)',
      'vitest(no-focused-tests)'
    ])
    await writeFile(source, 'export const payload = JSON.stringify({label:"capture"})')
    run('oxlint', ['--config', 'oxlint.config.ts', source])
  } finally {
    await rm(fixtures, { recursive: true, force: true })
  }
})

test('ESLint checks component CSS and Angular templates in their actual scopes', async () => {
  const eslint = new ESLint({ cwd: root })
  assert.equal(await eslint.isPathIgnored('examples/angular/pages-dist/browser/main.css'), true)
  assert.equal(await eslint.isPathIgnored('examples/angular/src/styles.css'), false)
  async function rules(filePath, body) {
    const [report] = await eslint.lintText(body, { filePath })
    return report.messages.map((message) => message.ruleId).sort()
  }
  assert.deepEqual(
    await rules(
      'packages/prosemirror-devtools/src/panel/sample.module.css',
      '.badClass {color:#000!important;cursor:pointer}'
    ),
    [
      'css/no-important',
      'verify/class-name-case',
      'verify/no-literal-color',
      'verify/no-pointer-cursor'
    ]
  )
  assert.deepEqual(await rules('examples/standalone/src/tokens.css', ':root {--sample:#000}'), [])
  assert.deepEqual(await rules('examples/angular/src/app/sample.html', '<p>{{ count == 0 }}</p>'), [
    '@angular-eslint/template/eqeqeq'
  ])
})

test('Oxfmt produces stable quotes, punctuation and manifest order', () => {
  const format = (file, input) => run('oxfmt', ['--stdin-filepath=' + file], { input })
  const once = format('example.ts', 'export const value={label:"sample",};')
  assert.equal(once, "export const value = { label: 'sample' }\n")
  assert.equal(format('example.ts', once), once)
  const manifest = format('package.json', '{"private":true,"name":"fixture"}')
  assert.deepEqual(Object.keys(JSON.parse(manifest)), ['private', 'name'])
})
