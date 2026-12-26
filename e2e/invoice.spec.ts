import { expect, test, type Page } from '@playwright/test'

import { available, callTool, editorTarget } from './inspection-tools'
import { visibleBounds } from './visible-bounds'

async function transactionCount(page: Parameters<typeof editorTarget>[0], target: unknown) {
  const result = available(
    await callTool(page, 'prosemirror_inspect', { target, query: { kind: 'transactions' } })
  )
  if (!Array.isArray(result.value)) throw new Error('Expected dispatch summaries.')
  return result.value
}

const invoiceUrl = 'http://127.0.0.1:4184/'

function toCents(money: string | null): number {
  return Number((money ?? '').replace(/[^\d]/g, ''))
}

test('invoice totals follow edits, paid locks the editor, and the inspector shows full rows and the Invoice tab', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  // Single-user mode: the dispatch counts below assume no collaboration traffic.
  await page.goto(`${invoiceUrl}?solo`)
  const editor = page.getByRole('textbox', { name: 'Invoice editor', exact: true })
  await expect(editor).toBeVisible()
  const amountDue = page.getByLabel('Amount due', { exact: true })
  const initialDue = toCents(await amountDue.textContent())
  const target = await editorTarget(page)
  const initialDispatches = (await transactionCount(page, target)).length

  await page.getByRole('button', { name: 'Add line item', exact: true }).click()
  await page.keyboard.type('Hosting')
  await page.getByLabel('Quantity', { exact: true }).last().fill('3')
  await page.getByLabel('Unit price', { exact: true }).last().fill('12.5')
  // 3 × €12.50 plus 22% VAT.
  await expect.poll(async () => toCents(await amountDue.textContent()) - initialDue).toBe(4575)

  const dispatches = await transactionCount(page, target)
  expect(dispatches.length).toBeGreaterThan(initialDispatches)
  expect(dispatches.at(-1)).toMatchObject({ applicationStatus: 'applied', docChanged: true })

  const slowPlugin = page.locator('.scenario', { hasText: 'Slow validation plugin' })
  await slowPlugin.locator('summary').click()
  await slowPlugin.getByRole('button', { name: 'Run Slow validation plugin', exact: true }).click()
  await expect(slowPlugin.getByText('Dispatched', { exact: true })).toBeVisible()
  const afterSlowPlugin = await transactionCount(page, target)
  expect(afterSlowPlugin).toHaveLength(dispatches.length + 1)
  expect(afterSlowPlugin.at(-1)).toMatchObject({ applicationStatus: 'applied', docChanged: false })

  await expect(editor).toHaveAttribute('contenteditable', 'true')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByRole('button', { name: 'Mark paid', exact: true }).click()
  await expect(editor).toHaveAttribute('contenteditable', 'false')
  await expect(page.getByRole('button', { name: 'Add line item', exact: true })).toBeDisabled()
  await expect(page.getByLabel('Quantity', { exact: true }).first()).toBeDisabled()

  await page.getByRole('button', { name: 'Open TanStack Devtools', exact: true }).click()
  const latestDispatch = page.getByRole('button', { name: /^Inspect dispatch #/ }).first()
  await expect(latestDispatch).toBeVisible()
  // App styles once leaked into the inspector and clipped each row to its first line.
  const rowTime = latestDispatch.locator('time')
  await expect(rowTime).toBeVisible()
  const [row, time] = await Promise.all([visibleBounds(latestDispatch), visibleBounds(rowTime)])
  expect(time.y + time.height).toBeLessThanOrEqual(row.y + row.height)

  const quote = 'Travel expenses are billed at cost.'
  await page.getByRole('tab', { name: 'Invoice', exact: true }).click()
  const comments = page.getByRole('region', { name: 'Comments', exact: true })
  const fixtureComment = comments.getByRole('button', { name: 'Select comment by Giulia' })
  await expect(fixtureComment).toContainText(quote)
  await fixtureComment.click()
  await expect
    .poll(async () => {
      const selection = available(
        await callTool(page, 'prosemirror_inspect', { target, query: { kind: 'selection' } })
      ).value as { from: number; to: number }
      return selection.to - selection.from
    })
    .toBe(quote.length)
  expect(errors).toEqual([])
})

test('an outline entry selects its heading and scrolls it under the top bar', async ({ page }) => {
  await page.goto(invoiceUrl)
  await expect(page.getByRole('textbox', { name: 'Invoice editor', exact: true })).toBeVisible()
  const target = await editorTarget(page)
  const outline = page.getByRole('navigation', { name: 'Document outline' })
  const notes = outline.getByRole('button', { name: /^Notes/ })
  await expect(notes).toContainText('1')
  await notes.click()

  const heading = page.locator('.invoice-document h3', { hasText: 'Notes' })
  await expect(heading).toHaveClass(/is-spotlit/)
  await expect.poll(async () => (await visibleBounds(heading))?.y).toBeGreaterThanOrEqual(52)
  await expect.poll(async () => (await visibleBounds(heading))?.y).toBeLessThan(200)
  const selection = available(
    await callTool(page, 'prosemirror_inspect', { target, query: { kind: 'selection' } })
  ).value as { from: number }
  const headingText = available(
    await callTool(page, 'prosemirror_inspect', {
      target,
      query: { kind: 'document', from: selection.from, to: selection.from + 5 }
    })
  )
  expect(JSON.stringify(headingText.value)).toContain('Notes')
  await expect(notes).toHaveAttribute('aria-current', 'location')
})

test('the agent scenario shows its tool calls in the WebMCP tab', async ({ page }) => {
  await page.goto(invoiceUrl)
  await expect(page.getByRole('textbox', { name: 'Invoice editor', exact: true })).toBeVisible()
  const scenario = page.locator('.scenario', { hasText: 'Agent reads the invoice' })
  await scenario.locator('summary').click()
  await scenario.getByRole('button', { name: 'Run Agent reads the invoice', exact: true }).click()
  await expect(scenario.getByText('Dispatched', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Open TanStack Devtools', exact: true }).click()
  await page.getByRole('tab', { name: 'WebMCP', exact: true }).click()
  await expect(page.getByRole('button', { name: /Call history \(3\)/ })).toBeVisible()
  await expect(page.getByText('prosemirror_check', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('passed', { exact: true }).first()).toBeVisible()
})

test('a collaborative invoice starts with a caret in the first editable paragraph', async ({
  page
}) => {
  const invalidSelections: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('TextSelection endpoint')) invalidSelections.push(message.text())
  })
  await page.goto(invoiceUrl)
  await expect(page.locator('.line-item')).toHaveCount(65)
  const target = await editorTarget(page)
  const selection = available(
    await callTool(page, 'prosemirror_inspect', { target, query: { kind: 'selection' } })
  )
  expect(selection.value).toMatchObject({ anchor: 5, head: 5 })
  const start = available(
    await callTool(page, 'prosemirror_inspect', {
      target,
      query: { kind: 'document', from: 5, to: 14 }
    })
  )
  expect(JSON.stringify(start.value)).toContain('Northwind')
  expect(invalidSelections).toEqual([])
})

test('two tabs in the default room share typing and the paid status', async ({ context }) => {
  const ada = await context.newPage()
  await ada.goto(invoiceUrl)
  await expect(ada).toHaveURL(/\?room=invoice&user=Ada$/)
  await expect(ada.locator('.row-description').first()).toContainText('Editor architecture review')
  const [grace] = await Promise.all([
    context.waitForEvent('page'),
    ada.getByRole('button', { name: '+ Invite', exact: true }).click()
  ])
  await expect(grace).toHaveURL(/\?room=invoice&user=Grace$/)
  const graceEditor = grace.getByRole('textbox', { name: 'Invoice editor', exact: true })
  await expect(grace.locator('.row-description').first()).toContainText(
    'Editor architecture review'
  )
  await expect(grace.locator('.line-item')).toHaveCount(65)

  await ada.bringToFront()
  await ada.locator('.row-description').first().click()
  await ada.keyboard.type(' synced')
  await expect(grace.locator('.row-description').first()).toContainText('synced')
  await expect(grace.locator('.collaboration-carets__label', { hasText: 'Ada' })).toBeVisible()

  await expect(graceEditor).toHaveAttribute('contenteditable', 'true')
  await ada.getByRole('button', { name: 'Send', exact: true }).click()
  await ada.getByRole('button', { name: 'Mark paid', exact: true }).click()
  await expect(graceEditor).toHaveAttribute('contenteditable', 'false')
  await expect(grace.getByRole('button', { name: 'Add line item', exact: true })).toBeDisabled()
})

function userOf(page: Page): string | null {
  return new URL(page.url()).searchParams.get('user')
}

test('presence lists both tabs, jumps to the remote caret, and drops a closed tab', async ({
  context
}) => {
  // Opened together, both tabs seed the invoice and both start as Ada until the room renames one.
  const pages = [await context.newPage(), await context.newPage()]
  await Promise.all(pages.map((page) => page.goto(invoiceUrl)))
  for (const page of pages) await expect(page.locator('.line-item')).toHaveCount(65)
  await expect.poll(() => pages.map(userOf).sort()).toEqual(['Ada', 'Grace'])
  const ada = pages.find((page) => userOf(page) === 'Ada')
  const grace = pages.find((page) => userOf(page) === 'Grace')
  if (!ada || !grace) throw new Error('Expected an invoice page for both Ada and Grace')

  for (const [page, self, other] of [
    [ada, 'Ada', 'Grace'],
    [grace, 'Grace', 'Ada']
  ] as const) {
    const presence = page.getByRole('group', { name: 'People in this room' })
    await expect(presence.getByRole('button', { name: `You, ${self}`, exact: true })).toBeVisible()
    await expect(
      presence.getByRole('button', { name: `Jump to ${other}`, exact: true })
    ).toBeVisible()
    await expect(presence.getByText('2 online', { exact: true })).toBeVisible()
  }

  await grace.bringToFront()
  await grace.locator('.row-description').nth(50).click()
  await grace.keyboard.type(' (Grace was here)')
  await ada.bringToFront()
  const remoteRow = ada.locator('.row-description', { hasText: '(Grace was here)' })
  await expect(remoteRow).toHaveCount(1)
  await expect(remoteRow).not.toBeInViewport()
  await ada.getByRole('button', { name: 'Jump to Grace', exact: true }).click()
  await expect(ada.locator('.is-spotlit', { hasText: '(Grace was here)' })).toBeInViewport()
  await expect(ada.locator('.collaboration-carets__label', { hasText: 'Grace' })).toBeInViewport()

  await grace.close()
  await expect(ada.getByRole('button', { name: 'Jump to Grace', exact: true })).toHaveCount(0)
  await expect(ada.getByText('1 online', { exact: true })).toBeVisible()
})
