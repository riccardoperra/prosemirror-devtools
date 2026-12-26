import { expect, test } from './inspector'

test('pick the editor text and follow it into the rendered DOM without editing', async ({
  inspector,
  page
}) => {
  const { editor, panel } = inspector
  const picker = inspector.button('Pick a node in the editor')
  const item = editor.getByText('Alpha', { exact: true })
  const position = await item.evaluate((element) => {
    const text = element.ownerDocument.createRange()
    text.selectNodeContents(element)
    const bounds = text.getBoundingClientRect()
    const parent = element.getBoundingClientRect()
    return {
      x: bounds.left - parent.left + bounds.width / 2,
      y: bounds.top - parent.top + bounds.height / 2
    }
  })
  await picker.click()
  await item.hover({ position })
  const overlay = page.locator('[data-prosemirror-node-overlay]')
  await expect(overlay).toContainText('text 3–8')
  await inspector.capture('picking', editor)
  await page.keyboard.press('Escape')
  await expect(picker).toHaveAttribute('aria-pressed', 'false')
  await expect(overlay).toHaveCount(0)
  await picker.click()
  await item.click({ position })
  await expect(panel).toContainText(/Selected node\s*open 3\s*close 8/)
  for (const view of ['structure', 'JSON', 'DOM']) {
    const choice = inspector.button('Show document ' + view)
    await choice.click()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    await expect(panel).toContainText('Alpha')
  }
  await expect(inspector.button('"Alpha" 3–8')).toHaveAttribute('aria-pressed', 'true')
  await expect(inspector.status).toContainText('Caret 8. Dispatches 0.')
  await inspector.capture('rendered-dom')
})

test('document, cursor and schema agree after splitting a list', async ({ inspector, page }) => {
  const { panel } = inspector
  await inspector.split()
  await inspector.tab('Document')
  const divider = panel.getByRole('separator', { name: 'Document width' })
  await expect(divider).toHaveAttribute('aria-valuenow', '360')
  await divider.press('ArrowRight')
  await expect(divider).toHaveAttribute('aria-valuenow', '384')
  await inspector.capture('resized')
  await inspector.button('bullet_list').click()
  await expect(inspector.button('bullet_list')).toHaveAttribute('aria-pressed', 'true')
  await inspector.capture('document')
  await inspector.tab('Selection', 'Document views')
  await expect(panel.getByRole('region', { name: 'Selection summary' })).toContainText(
    /12–12\s*empty/
  )
  await inspector.capture('selection')
  await inspector.button('Show schema at cursor').click()
  await expect(panel.getByRole('spinbutton', { name: 'Schema inspection position' })).toHaveValue(
    '12'
  )
  await expect(
    panel.getByRole('region', { name: 'Schema constraints at selected position' })
  ).toContainText('Valid document')
  await inspector.capture('schema')
  await inspector.tab('State', 'Document views')
  await inspector.button('Cycle color theme').click()
  await expect(panel).toHaveAttribute('data-cui-theme', 'dark')
  await inspector.capture('dark')
  await page.setViewportSize({ width: 390, height: 900 })
  await expect(divider).toBeHidden()
  await expect(panel.getByRole('group', { name: 'Document view' })).toBeVisible()
  await inspector.capture('narrow')
})
