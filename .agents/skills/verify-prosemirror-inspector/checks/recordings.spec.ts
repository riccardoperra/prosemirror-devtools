import { readFile } from 'node:fs/promises'

import { expect, test } from './inspector'

test('an exported recording replays both sides of a dispatch without replacing the editor', async ({
  inspector,
  page
}, info) => {
  await inspector.split()
  await inspector.button('Refresh editor sessions').click()
  await page
    .getByRole('combobox', { name: 'Recording export editor' })
    .selectOption('standalone-list')
  const download = page.waitForEvent('download')
  await inspector.button('Export diagnostic recording').click()
  const file = info.outputPath('recording.json')
  await (await download).saveAs(file)
  const data: unknown = JSON.parse(await readFile(file, 'utf8'))
  expect(data).toMatchObject({
    format: 'prosemirror-inspector-recording',
    version: 1,
    dispatches: [{ id: 1 }]
  })
  await inspector.button('Reset fixture').click()
  await expect(inspector.editor.getByRole('listitem')).toHaveCount(1)
  await page.getByLabel('Import diagnostic recording', { exact: true }).setInputFiles(file)
  const offline = page.getByRole('region', { name: 'ProseMirror recording inspector', exact: true })
  await expect(offline).toContainText('Read-only source recording:')
  await offline.getByRole('combobox', { name: 'Recording read point' }).selectOption('1')
  await offline
    .getByRole('combobox', { name: 'Recording evidence query' })
    .selectOption('selection')
  const selection = offline.getByLabel('Selection', { exact: true })
  await offline.getByRole('button', { name: 'Before dispatch' }).click()
  await expect(selection).toContainText(/anchor\s*:\s*8/)
  await inspector.capture('offline-before', offline)
  await offline.getByRole('button', { name: 'After dispatch' }).click()
  await expect(selection).toContainText(/anchor\s*:\s*12/)
  await expect(offline.getByRole('button', { name: 'Restore', exact: true })).toHaveCount(0)
  await expect(inspector.editor).toHaveText('Alpha')
  await expect(inspector.status).toContainText('Caret 8. Dispatches 0.')
  await inspector.capture('offline-after', offline)
})
