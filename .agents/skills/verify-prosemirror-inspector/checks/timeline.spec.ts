import { expect, test } from './inspector'

test('follow a key event to a dispatch and keep its evidence through Undo', async ({
  inspector
}) => {
  const { panel, editor, status } = inspector
  await inspector.split()
  await inspector.button('Inspect dispatch #1').click()
  await inspector.capture('transactions')
  await inspector.tab('Events', 'Timeline views')
  await expect(panel.getByLabel('Event and command details')).toContainText('handleKeyDown')
  await inspector.capture('events')
  await inspector.button('Inspect dispatch #1 in standalone-list').click()
  await expect(panel.getByRole('tab', { name: 'Transactions', selected: true })).toBeVisible()
  await inspector.tab('Context')
  await expect(panel.getByLabel('Installed inspectors')).toContainText('Undo history')
  await inspector.button('Undo').click()
  await expect(editor.getByRole('listitem')).toHaveCount(1)
  await expect(status).toContainText('Undo depth 0. Redo depth 1. Caret 8. Dispatches 2.')
  await expect(panel.getByLabel('Inspection context', { exact: true })).toContainText('Dispatch #1')
  await inspector.capture('pinned')
  await inspector.button('Follow live').click()
  await expect(panel.getByRole('tabpanel')).toContainText('Live editor')
  await inspector.capture('live')
})

test('move through measured dispatches and resize the cost comparison', async ({ inspector }) => {
  const { panel, editor } = inspector
  await inspector.split()
  await editor.pressSequentially('Review changes')
  await inspector.tab('Performance')
  const selection = panel.getByRole('group', { name: 'Dispatch selection' })
  await expect(panel.getByRole('img', { name: 'Dispatch duration bar chart' })).toBeVisible()
  await expect(selection).toContainText('15 / 15')
  await inspector.capture('performance')
  await inspector.button('Select previous dispatch').click()
  await expect(selection).toContainText('14 / 15')
  const separator = panel.getByRole('separator', { name: 'Dispatch cost width' })
  await separator.press('Home')
  await expect(separator).toHaveAttribute('aria-valuenow', '280')
  await inspector.capture('comparison')
  await inspector.button('Select next dispatch').click()
  await expect(selection).toContainText('15 / 15')
})
