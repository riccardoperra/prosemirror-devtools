import { expect, test } from './inspector'

test('a saved checkpoint survives reload and changes the document only on confirmation', async ({
  inspector,
  page
}) => {
  const { panel, editor } = inspector
  await inspector.tab('Snapshots')
  await inspector.button('Save current').click()
  await expect(inspector.button('Preview restore')).toBeVisible()
  await inspector.doctor()
  await inspector.split()
  await inspector.tab('Snapshots')
  await inspector.button('Preview restore').click()
  const preview = panel.getByRole('region', { name: 'Snapshot restore preview' })
  await expect(preview).toContainText('Target editor Standalone list fixture')
  await inspector.capture('preview')
  await inspector.button('Cancel restore').click()
  await expect(preview).toHaveCount(0)
  await expect(editor.getByRole('listitem')).toHaveCount(2)
  await inspector.button('Preview restore').click()
  await inspector.button('Restore to Standalone list fixture').click()
  await expect(editor.getByRole('listitem')).toHaveCount(1)
  await expect(editor).toHaveText('Alpha')
  await expect(inspector.status).toContainText('Caret 8. Dispatches 2.')
  await inspector.capture('restored', page.getByRole('main'))
})
