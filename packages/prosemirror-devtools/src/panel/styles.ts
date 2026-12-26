import './host.css'
import '@codeui/styles/theme.css'
import '@codeui/styles/island.css'
import '@codeui/styles/stack.css'
import '@codeui/styles/text.css'
import '@codeui/styles/alert.css'
import '@codeui/styles/resizable.css'
import '@codeui/styles/badge.css'
import '@codeui/styles/iconbutton.css'
import '@codeui/styles/table.css'
import '@codeui/styles/data-list.css'
import '@codeui/styles/segmentedcontrol.css'
import '@codeui/styles/tabs.css'
import '@codeui/styles/tooltip.css'
import panelStyles from './panel.module.css'

const STYLE_ID = 'prosemirror-devtools-panel-styles'

export function cx(...classNames: Array<string | false | null | undefined>): string {
  return classNames.filter(Boolean).join(' ')
}

function panelCssText(source: Document): string {
  const marker = `.${panelStyles.pmDevtools}`
  const rules: string[] = []

  for (const sheet of source.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        if (rule.cssText.includes(marker) || rule.cssText.includes('[data-prosemirror-ui]'))
          rules.push(rule.cssText)
      }
    } catch {
      continue
    }
  }

  if (rules.length > 0) return rules.join('\n')

  for (const style of source.querySelectorAll('style')) {
    if (style.textContent?.includes(marker)) return style.textContent
  }

  return ''
}

/** Copies the compiled module stylesheet into a popup or picture-in-picture document. */
export function ensurePanelStyles(target: Document = document): void {
  const source = typeof document === 'undefined' ? target : document
  if (target === source || target.getElementById(STYLE_ID)) return

  const cssText = panelCssText(source)
  if (!cssText) return

  const style = target.createElement('style')
  style.id = STYLE_ID
  style.textContent = cssText
  target.head.append(style)
}
