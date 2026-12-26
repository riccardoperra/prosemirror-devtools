import { writeFile } from 'node:fs/promises'

import { expect, test as base, type Page, type TestInfo } from '@playwright/test'

class Inspector {
  constructor(
    readonly page: Page,
    readonly info: TestInfo
  ) {}

  get panel() {
    return this.page.getByRole('region', { name: 'ProseMirror Inspector', exact: true })
  }

  get editor() {
    return this.page.getByRole('textbox', { name: 'Standalone editor', exact: true })
  }

  get status() {
    return this.page.getByRole('status').filter({ hasText: 'Undo depth' })
  }

  button(name: string) {
    return this.page.getByRole('button', { name, exact: true })
  }

  async tab(name: string, group = 'Inspector sections') {
    const tab = this.panel
      .getByRole('tablist', { name: group, exact: true })
      .getByRole('tab', { name: new RegExp('^' + name + '( |$)') })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
  }

  async doctor() {
    const port = process.env.INSPECTOR_PORT
    if (!port) throw new Error('Missing port from the standalone Vite process')
    await this.page.goto('http://127.0.0.1:' + port + '/')
    await expect(this.editor).toHaveText('Alpha')
    await expect(this.button('Focus editor')).toBeEnabled()
    await expect(this.status).toHaveText('Undo depth 0. Redo depth 0. Caret 8. Dispatches 0.')
    await expect(this.panel.getByRole('tablist', { name: 'Inspector sections' })).toBeVisible()
    await expect(this.panel.getByRole('tabpanel', { name: 'Transactions' })).toBeVisible()
    await expect(this.panel).toHaveAttribute('data-cui-theme', 'light')
  }

  async split() {
    await this.button('Focus editor').click()
    await this.editor.press('Enter')
    await expect(this.editor.getByRole('listitem')).toHaveCount(2)
    await expect(this.status).toContainText('Caret 12. Dispatches 1.')
  }

  async capture(name: string, area = this.panel) {
    await area.screenshot({
      path: this.info.outputPath(name + '.png'),
      animations: 'disabled',
      caret: 'hide'
    })
    await writeFile(
      this.info.outputPath(name + '.aria.txt'),
      await this.page.locator('body').ariaSnapshot()
    )
  }
}

export const test = base.extend<{ inspector: Inspector }>({
  inspector: async ({ page }, run, info) => {
    const inspector = new Inspector(page, info)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await base.step('Doctor the fresh editor and inspector', () => inspector.doctor())
    await inspector.capture('before', page.getByRole('main'))
    await run(inspector)
    expect(errors).toEqual([])
  }
})

export { expect }
