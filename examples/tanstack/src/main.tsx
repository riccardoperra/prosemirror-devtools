import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App'

import '@prosemirror-devtools/demo-kit/styles.css'

const root = document.getElementById('root')

if (!root) {
  throw new Error('Unable to find the demo root element')
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
