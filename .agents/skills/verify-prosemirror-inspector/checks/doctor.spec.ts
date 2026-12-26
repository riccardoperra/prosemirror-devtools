import { expect, test } from './inspector'

test('the initial editor session is ready for inspection', async ({ inspector }) => {
  await expect(
    inspector.panel
      .getByRole('combobox', { name: 'Active ProseMirror instance' })
      .locator('option:checked')
  ).toHaveText('Standalone list fixture')
  await expect(inspector.button('Undo')).toBeDisabled()
})
