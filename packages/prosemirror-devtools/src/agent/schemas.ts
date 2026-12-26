import type { InspectionQuery } from '../inspection/types'

const targetSchema = {
  type: 'object',
  required: ['sourceId', 'editorId', 'sessionId', 'generation'],
  additionalProperties: false,
  properties: {
    sourceId: { type: 'string' },
    editorId: { type: 'string' },
    sessionId: { type: 'string' },
    generation: { type: 'integer', minimum: 0 }
  }
}

export const queryFields = {
  document: { from: { type: 'integer', minimum: 0 }, to: { type: 'integer', minimum: 0 } },
  selection: {},
  transactions: {
    afterId: { type: 'integer', minimum: 0 },
    beforeId: { type: 'integer', minimum: 0 },
    applicationStatus: { enum: ['applied', 'filtered', 'unknown'] }
  },
  transaction: { id: { type: 'integer', minimum: 0 } },
  contributions: {},
  contribution: { id: { type: 'string' } },
  capabilities: {},
  events: { afterId: { type: 'integer', minimum: 0 }, name: { type: 'string' } },
  decorations: {},
  nodeViews: {},
  schema: {},
  plugins: {}
} satisfies Record<InspectionQuery['kind'], Readonly<Record<string, unknown>>>

export const requestSchema = {
  type: 'object',
  required: ['target', 'query'],
  additionalProperties: false,
  properties: {
    target: targetSchema,
    at: {
      oneOf: [
        {
          type: 'object',
          required: ['kind'],
          properties: { kind: { const: 'current' } },
          additionalProperties: false
        },
        {
          type: 'object',
          required: ['kind', 'id'],
          properties: {
            kind: { const: 'transaction' },
            id: { type: 'integer', minimum: 0 },
            phase: { enum: ['before', 'after'] }
          },
          additionalProperties: false
        }
      ]
    },
    query: { type: 'object', required: ['kind'], properties: { kind: { type: 'string' } } },
    limits: { type: 'object' }
  }
}
