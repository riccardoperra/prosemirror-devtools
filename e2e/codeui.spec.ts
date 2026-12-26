import { expect, test, type Locator } from '@playwright/test'

import { visibleBounds } from './visible-bounds'

const transparent = 'rgba(0, 0, 0, 0)'

async function tokenColor(locator: Locator, token: string) {
  const color = await locator.evaluate((element, property) => {
    const probe = element.ownerDocument.createElement('span')
    probe.style.backgroundColor = `var(${property})`
    element.append(probe)
    const expected = getComputedStyle(probe).backgroundColor
    probe.remove()
    return expected
  }, token)
  expect(color).not.toBe(transparent)
  return color
}

async function expectSurface(locator: Locator, token: string) {
  await expect(locator).toHaveCSS('background-color', await tokenColor(locator, token))
  await expect(locator).toHaveCSS('border-width', '0px')
}

async function tabBackToDivider(divider: Locator) {
  await divider.press('Shift+Tab')
  await expect(divider).not.toBeFocused()
  await divider.page().keyboard.press('Tab')
  await expect(divider).toBeFocused()
}

test('the inspector scopes the CodeUI theme, island surfaces and controls to its own root', async ({
  page
}) => {
  await page.goto('http://127.0.0.1:4180')
  const panel = page.getByRole('region', { name: 'ProseMirror Inspector', exact: true })
  const editor = page.getByRole('textbox', { name: 'Standalone editor' })
  await panel.getByRole('tab', { name: 'Document', exact: true }).click()
  const main = panel.locator('[data-cui=resizable-panel] > [data-cui=island]')
  await expect(main).toHaveCount(2)
  const group = main.last().locator('[data-cui=island][data-variant=default]').first()
  const editorColors = () =>
    editor.evaluate((element) => {
      const css = getComputedStyle(element)
      return [css.color, css.backgroundColor, css.getPropertyValue('--cui-surface-canvas')]
    })
  const before = await editorColors()
  expect(before[2]).toBe('')
  const backgrounds = new Set<string>()
  for (const scheme of ['light', 'dark']) {
    await expect(panel).toHaveAttribute('data-cui-theme', scheme)
    await expectSurface(panel, '--cui-surface-panel')
    for (const island of await main.all()) {
      await expectSurface(island, '--cui-surface-canvas')
      await expect(island).toHaveCSS('border-radius', '22px')
    }
    await expectSurface(group, '--cui-surface-group')
    await expect(group).toHaveCSS('border-radius', '16px')
    expect(await editorColors()).toEqual(before)
    backgrounds.add(await panel.evaluate((el) => getComputedStyle(el).backgroundColor))
    await panel.getByRole('button', { name: 'Cycle color theme' }).click()
  }
  expect(backgrounds.size).toBe(2)
})

test('two inspectors keep separate themes and resize targets inside a themed host', async ({
  page
}) => {
  await page.goto('http://127.0.0.1:4180')
  await page.locator('body').evaluate((host) => {
    host.setAttribute('data-cui-theme', 'dark')
    host.setAttribute('data-cui-density', 'compact')
    host.style.setProperty('--cui-surface-canvas', 'rebeccapurple')
    host.style.setProperty('--cui-density', '0.875')
  })
  await page.getByRole('button', { name: 'Open another inspector' }).click()
  const panels = page.getByRole('region', { name: 'ProseMirror Inspector', exact: true })
  await expect(panels).toHaveCount(2)
  const first = panels.first()
  const second = panels.last()
  await first.getByRole('button', { name: 'Cycle color theme' }).click()
  await expect(first).toHaveAttribute('data-cui-theme', 'dark')
  await expect(second).toHaveAttribute('data-cui-theme', 'light')
  const colors = new Set<string>()
  const targets = new Set<string>()
  for (const panel of [first, second]) {
    await panel.getByRole('tab', { name: 'Document', exact: true }).click()
    const pane = panel.locator('[data-cui=resizable-panel]').first()
    const island = pane.locator('[data-cui=island]').first()
    await expectSurface(island, '--cui-surface-canvas')
    const values = await panel.evaluate((node) => {
      const style = getComputedStyle(node)
      return {
        density: style.getPropertyValue('--cui-density').trim(),
        canvas: style.getPropertyValue('--cui-surface-canvas').trim()
      }
    })
    expect(values.density).toBe('1')
    expect(values.canvas).not.toBe('rebeccapurple')
    colors.add(values.canvas)
    const separator = panel.getByRole('separator', { name: 'Document width' })
    const target = await separator.getAttribute('aria-controls')
    expect(target).toBeTruthy()
    await expect(pane).toHaveId(target ?? '')
    targets.add(target ?? '')
  }
  expect(colors.size).toBe(2)
  expect(targets.size).toBe(2)
  await first.getByRole('separator', { name: 'Document width' }).press('End')
  await expect(second.getByRole('separator', { name: 'Document width' })).toHaveAttribute(
    'aria-valuenow',
    '360'
  )
})

test('a second document keeps CodeUI typography and distinguishes a first drag from keyboard focus', async ({
  page
}) => {
  await page.goto('http://127.0.0.1:4180')
  await page.getByRole('textbox', { name: 'Standalone editor' }).press('x')
  const live = page.getByRole('region', { name: 'ProseMirror Inspector', exact: true })
  await page.locator('[aria-label="Additional inspector"]').evaluate((host) => {
    const frame = document.createElement('iframe')
    frame.title = 'Inspector host'
    frame.style.cssText = 'width: 100%; height: 560px; border: 0'
    host.before(frame)
    const target = frame.contentDocument
    if (!target) throw new Error('Inspector frame did not load')
    target.body.style.margin = '0'
    host.style.height = '560px'
    target.body.append(host)
  })
  await page.getByRole('button', { name: 'Open another inspector' }).click()
  const panel = page
    .frameLocator('iframe[title="Inspector host"]')
    .getByRole('region', { name: 'ProseMirror Inspector', exact: true })
  const typography = (root: Locator) =>
    root.evaluate((el) => {
      const style = getComputedStyle(el)
      return [style.fontFamily, style.fontSize, style.lineHeight]
    })
  expect.soft(await typography(panel)).toEqual(await typography(live))
  const divider = panel.getByRole('separator', { name: 'Dispatch list width' })
  await divider.scrollIntoViewIfNeeded()
  const box = await visibleBounds(divider)
  const width = () => divider.evaluate((el) => getComputedStyle(el, '::before').width)
  await page.mouse.move(box.x + box.width / 2, box.y + 24)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 18, box.y + 24)
  await expect(divider).toHaveAttribute('data-dragging', '')
  expect.soft(await width()).toBe('1px')
  await page.mouse.up()
  await expect(divider).toHaveAttribute('aria-valuenow', '378')
  await divider.press('ArrowLeft')
  await expect(divider).toHaveAttribute('aria-valuenow', '354')
  await tabBackToDivider(divider)
  expect(await width()).toBe('2px')
})

test('the split follows the reading direction and respects both keyboard limits', async ({
  page
}) => {
  await page.goto('http://127.0.0.1:4180')
  const panel = page.getByRole('region', { name: 'ProseMirror Inspector', exact: true })
  await panel.evaluate((element) => element.setAttribute('dir', 'rtl'))
  await panel.getByRole('tab', { name: 'Document', exact: true }).click()
  const divider = panel.getByRole('separator', { name: 'Document width' })
  await divider.press('ArrowLeft')
  await expect(divider).toHaveAttribute('aria-valuenow', '384')
  await divider.press('ArrowRight')
  await expect(divider).toHaveAttribute('aria-valuenow', '360')
  await divider.press('Shift+ArrowLeft')
  await expect(divider).toHaveAttribute('aria-valuenow', '480')
  await divider.press('Shift+ArrowRight')
  await expect(divider).toHaveAttribute('aria-valuenow', '280')
  await divider.press('Home')
  await divider.press('ArrowRight')
  await expect(divider).toHaveAttribute('aria-valuenow', '280')
  await divider.press('End')
  await divider.press('ArrowLeft')
  await expect(divider).toHaveAttribute('aria-valuenow', '480')
  const panes = panel.locator('[data-cui=resizable-panel] > [data-cui=island]')
  const primary = await visibleBounds(panes.first())
  const detail = await visibleBounds(panes.last())
  expect(primary.width).toBe(480)
  expect(primary.x - detail.x - detail.width).toBe(8)
})

for (const name of ['Document', 'Performance']) {
  test(`${name} has a borderless 8px gap and a visible handle on hover, drag and keyboard focus`, async ({
    page
  }) => {
    await page.goto('http://127.0.0.1:4180')
    const panel = page.getByRole('region', { name: 'ProseMirror Inspector', exact: true })
    await page.getByRole('textbox', { name: 'Standalone editor' }).press('x')
    await panel.getByRole('tab', { name: new RegExp('^' + name) }).click()
    const divider = panel.getByRole('separator', {
      name: name === 'Document' ? 'Document width' : 'Dispatch cost width'
    })
    await expect(divider).toBeVisible()
    await divider.scrollIntoViewIfNeeded()
    const islands = panel.locator('[data-cui=resizable-panel] > [data-cui=island]')
    const first = await visibleBounds(islands.first())
    const second = await visibleBounds(islands.last())
    const box = await visibleBounds(divider)
    const line = () => divider.evaluate((el) => getComputedStyle(el, '::before').backgroundColor)
    expect(first.width).toBeCloseTo(name === 'Document' ? 360 : second.width, 0)
    expect(second.x - first.x - first.width).toBe(8)
    expect(box.x).toBe(first.x + first.width)
    expect(box.width).toBe(8)
    expect(await line()).toBe(transparent)
    const center = box.x + box.width / 2
    await page.mouse.move(center, box.y + 24)
    await expect.poll(line).toBe(await tokenColor(divider, '--cui-surface-scroll-thumb'))
    await page.mouse.down()
    await page.mouse.move(center + 58, box.y + 24)
    await expect(divider).toHaveAttribute('data-dragging', '')
    await expect(divider).toHaveAttribute('aria-valuenow', String(first.width + 58))
    await expect.poll(line).toBe(await tokenColor(divider, '--cui-surface-scroll-thumb-hover'))
    await page.mouse.up()
    await expect(divider).not.toHaveAttribute('data-dragging')
    await page.mouse.move(0, 0)
    await divider.press('ArrowLeft')
    await expect(divider).toHaveAttribute('aria-valuenow', String(first.width + 34))
    await tabBackToDivider(divider)
    expect(await divider.evaluate((el) => getComputedStyle(el, '::before').width)).toBe('2px')
    expect(await line()).toBe(await tokenColor(divider, '--cui-focus-color'))
    await page.setViewportSize({ width: 390, height: 900 })
    await expect(divider).toBeHidden()
    const top = await visibleBounds(islands.first())
    const bottom = await visibleBounds(islands.last())
    expect(bottom.x).toBe(top.x)
    expect(bottom.y).toBeGreaterThanOrEqual(top.y + top.height)
  })
}

test.describe('CodeUI touch density', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 900 } })

  test('recording evidence stays reachable in a short phone panel', async ({ page }) => {
    await page.goto('http://127.0.0.1:4180')
    await page.getByRole('button', { name: 'Focus editor' }).click()
    await page.getByRole('textbox', { name: 'Standalone editor' }).press('Enter')
    await page.getByRole('button', { name: 'Export diagnostic recording' }).tap()
    await page.getByRole('button', { name: 'Open exported recording' }).tap()
    const viewer = page.getByRole('region', { name: 'ProseMirror recording inspector' })
    await viewer.evaluate((el) => el.style.setProperty('block-size', '360px'))
    await viewer.getByRole('combobox', { name: 'Recording read point' }).selectOption('1')
    await viewer
      .getByRole('combobox', { name: 'Recording evidence query' })
      .selectOption('selection')
    const evidence = viewer.getByRole('region', { name: 'Selection', exact: true })
    await expect(evidence).toContainText(/anchor\s*:\s*12/)
    await evidence.scrollIntoViewIfNeeded()
    await expect(evidence).toBeInViewport({ ratio: 0.9 })
    await viewer.getByRole('button', { name: 'Before dispatch' }).tap()
    await expect(evidence).toContainText(/anchor\s*:\s*8/)
    expect(await viewer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  })

  test('phone controls are reachable without hover or field zoom', async ({ page }) => {
    await page.goto('http://127.0.0.1:4180')
    const panel = page.getByRole('region', { name: 'ProseMirror Inspector', exact: true })
    await panel.getByRole('tab', { name: 'Document', exact: true }).tap()
    await expect(panel.getByRole('separator')).toHaveCount(0)
    const choice = panel.getByRole('combobox', { name: 'Active ProseMirror instance' })
    await expect(choice).toHaveCSS('font-size', '16px')
    const toggle = panel.getByRole('button', { name: 'Collapse doc', exact: true })
    const toolbar = panel.getByRole('button', { name: 'Cycle color theme' })
    const copy = panel.getByRole('button', { name: 'Copy value' }).first()
    await expect(copy).toHaveCSS('opacity', '1')
    for (const control of [choice, toolbar, copy, toggle]) {
      const area = await visibleBounds(control)
      expect(area.height).toBeGreaterThanOrEqual(40)
      expect(area.width).toBeGreaterThanOrEqual(40)
    }
    await toggle.tap()
    await expect(panel.getByRole('button', { name: 'Expand doc', exact: true })).toBeVisible()
    await panel.getByRole('tab', { name: 'Selection', exact: true }).tap()
    const path = panel
      .getByRole('term')
      .filter({ hasText: /^path$/ })
      .first()
    await expect(path).toBeVisible()
    const labelLines = await path.evaluate((label) => {
      const range = label.ownerDocument.createRange()
      range.selectNodeContents(label)
      return range.getClientRects().length
    })
    expect(labelLines).toBe(1)
  })
})
