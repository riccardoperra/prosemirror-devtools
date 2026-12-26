import { expect, test } from './inspector'

test('find an instrumented plugin, inspect rendering coverage and discover tools', async ({
  inspector
}) => {
  const { panel } = inspector
  await inspector.split()
  await inspector.tab('Plugins')
  const search = panel.getByRole('textbox', { name: 'Search plugins' })
  await search.fill('history')
  await expect(panel.getByRole('button', { name: /^history\$/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(panel.getByRole('button', { name: /^plugin\$/ })).toHaveCount(0)
  await inspector.capture('plugins')
  await inspector.tab('Rendering', 'Plugins views')
  await expect(panel).toContainText('No decorations observed yet')
  await inspector.button('Node views 0').click()
  await expect(panel).toContainText('No NodeViews observed yet')
  await inspector.capture('rendering')
  await inspector.tab('WebMCP')
  await expect(panel).toContainText('No calls recorded')
  await panel.getByRole('button', { name: /^Available tools/ }).click()
  await expect(panel.getByRole('region', { name: 'Chrome DevTools MCP tools' })).toContainText(
    'prosemirror_editors'
  )
  await inspector.capture('tools')
})
