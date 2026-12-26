import type { ProseMirrorInspectionClient } from '../inspection/types'
import {
  expectFields,
  expectObject,
  parseAssertion,
  parseInspectRequest,
  parseReadRequest
} from './parse'
import { queryFields, requestSchema } from './schemas'
import { evaluateProseMirrorInspection } from './validation'

interface AgentTool {
  readonly name: string
  readonly description: string
  readonly inputSchema: Readonly<Record<string, unknown>>
  execute(args: unknown): unknown
}

interface AgentToolGroup {
  readonly name: string
  readonly description: string
  readonly tools: readonly AgentTool[]
}

function tool(definition: AgentTool): AgentTool {
  return {
    ...definition,
    execute(args) {
      try {
        return definition.execute(args)
      } catch (error) {
        return {
          kind: 'error',
          reason: error instanceof Error ? error.message : 'Invalid tool request.'
        }
      }
    }
  }
}

export function createProseMirrorAgentTools(client: ProseMirrorInspectionClient): AgentToolGroup {
  const catalog = client.catalog()
  const querySchema = {
    oneOf: catalog.queries.map((entry) => ({
      type: 'object',
      description: entry.description,
      required:
        entry.kind === 'transaction' || entry.kind === 'contribution' ? ['kind', 'id'] : ['kind'],
      properties: { kind: { const: entry.kind }, ...queryFields[entry.kind] },
      additionalProperties: false
    }))
  }
  const inspectSchema = {
    ...requestSchema,
    properties: { ...requestSchema.properties, query: querySchema }
  }
  return {
    name: 'ProseMirror Inspector',
    description:
      'Read captured ProseMirror evidence. Browser actions and visual checks remain separate.',
    tools: [
      tool({
        name: 'prosemirror_catalog',
        description: 'Read protocol version, source and supported query descriptions.',
        inputSchema: { type: 'object', properties: {} },
        execute: () => client.catalog()
      }),
      tool({
        name: 'prosemirror_editors',
        description:
          'List up to 100 live or recorded editors and their explicit session targets and capabilities.',
        inputSchema: { type: 'object', properties: {} },
        execute: () => {
          const editors = client.listEditors()
          return {
            source: client.source,
            editors: editors.slice(0, 100),
            truncated: editors.length > 100
          }
        }
      }),
      tool({
        name: 'prosemirror_inspect',
        description:
          'Read evidence for an explicit editor/session. Query parameters include document from/to, transaction id, transactions afterId/beforeId/applicationStatus, contribution id or events afterId/name.',
        inputSchema: inspectSchema,
        execute: (args) => client.query(parseInspectRequest(args))
      }),
      tool({
        name: 'prosemirror_read',
        description:
          'Read another query at the exact point returned by an earlier inspection. Expired points require a new inspection.',
        inputSchema: {
          type: 'object',
          required: ['point', 'query'],
          properties: {
            point: { type: 'object' },
            query: inspectSchema.properties.query,
            limits: { type: 'object' }
          }
        },
        execute: (args) => client.read(parseReadRequest(args))
      }),
      tool({
        name: 'prosemirror_check',
        description:
          'Evaluate a semantic expectation. Set completeness to value for current state or capture when complete trace evidence is required. Declare requiredEvidence paths for known nested evidence wrappers before comparing their values. This does not verify browser rendering.',
        inputSchema: {
          type: 'object',
          required: ['request', 'assertion'],
          properties: {
            request: inspectSchema,
            assertion: {
              type: 'object',
              required: ['predicate', 'completeness'],
              properties: {
                path: { type: 'array', maxItems: 64, items: { type: ['string', 'integer'] } },
                requiredEvidence: {
                  type: 'array',
                  maxItems: 32,
                  items: { type: 'array', maxItems: 64, items: { type: ['string', 'integer'] } }
                },
                completeness: { enum: ['value', 'capture'] },
                predicate: {
                  type: 'object',
                  required: ['kind'],
                  properties: {
                    kind: { enum: ['equals', 'contains', 'at-least', 'exists'] },
                    expected: {}
                  }
                }
              }
            }
          }
        },
        execute: (args) => {
          const input = expectObject(args)
          expectFields(input, ['request', 'assertion'])
          return evaluateProseMirrorInspection(
            client.query(parseInspectRequest(input.request)),
            parseAssertion(input.assertion)
          )
        }
      })
    ]
  }
}

export function installProseMirrorChromeBridge(
  client: ProseMirrorInspectionClient,
  options: {
    readonly target?: EventTarget
    readonly inspector?: {
      traceChromeToolCall<T>(name: string, input: unknown, execute: () => T): T
      exposeChromeTools?(tools: readonly { name: string; description: string }[]): {
        markDiscovered(): void
        remove(): void
      }
    }
  } = {}
): () => void {
  const host = options.target ?? globalThis.window
  if (!host) throw new Error('A browser event target is required.')
  const catalogue = createProseMirrorAgentTools(client)
  const { inspector } = options
  const group = inspector
    ? {
        ...catalogue,
        tools: catalogue.tools.map((tool) => ({
          ...tool,
          execute: (input: unknown) =>
            inspector.traceChromeToolCall(tool.name, input, () => tool.execute(input))
        }))
      }
    : catalogue
  const exposure = inspector?.exposeChromeTools?.(
    catalogue.tools.map(({ name, description }) => ({ name, description }))
  )
  const discover = (event: Event): void => {
    if (!('respondWith' in event) || typeof event.respondWith !== 'function') return
    event.respondWith(group)
    exposure?.markDiscovered()
  }
  host.addEventListener('devtoolstooldiscovery', discover)
  return () => {
    host.removeEventListener('devtoolstooldiscovery', discover)
    exposure?.remove()
  }
}
