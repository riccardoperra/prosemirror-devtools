type Attributes = Readonly<Record<string, string | boolean | undefined>>

export type ElementBuilder = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes?: Attributes,
  ...children: ReadonlyArray<Node | string>
) => HTMLElementTagNameMap[K]

export function elementBuilder(document: Document): ElementBuilder {
  return (tag, attributes = {}, ...children) => {
    const element = document.createElement(tag)
    for (const [name, value] of Object.entries(attributes)) {
      if (value === true) {
        element.setAttribute(name, '')
      } else if (typeof value === 'string') {
        element.setAttribute(name, value)
      }
    }
    element.append(...children)
    return element
  }
}
