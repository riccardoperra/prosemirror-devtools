type SafeScalar = string | number | boolean | null

export type SafeMetadata = Readonly<Record<string, SafeScalar>>

const maximumMetadataFields = 24
const maximumMetadataTextLength = 120

const gestureFieldsOfInputEvents = [
  'type',
  'code',
  'altKey',
  'ctrlKey',
  'metaKey',
  'shiftKey',
  'repeat',
  'button',
  'buttons',
  'isComposing',
  'inputType',
  'defaultPrevented'
]

export function describeError(error: unknown): string {
  try {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  } catch {
    return 'Unprintable thrown value'
  }
}

function toSafeScalar(field: unknown): SafeScalar | undefined {
  if (field === null || typeof field === 'boolean') return field
  if (typeof field === 'number') return Number.isFinite(field) ? field : undefined
  if (typeof field === 'string') return field.slice(0, maximumMetadataTextLength)
  return undefined
}

function readScalarIsolatedFromApplication(read: () => unknown): SafeScalar | undefined {
  try {
    return toSafeScalar(read())
  } catch {
    return undefined
  }
}

function collectScalars(fields: readonly string[], read: (field: string) => unknown): SafeMetadata {
  const result: Record<string, SafeScalar> = {}
  for (const field of fields.slice(0, maximumMetadataFields)) {
    const scalar = readScalarIsolatedFromApplication(() => read(field))
    if (scalar !== undefined) result[field] = scalar
  }
  return result
}

function hasStringType(value: unknown): value is object {
  try {
    return (
      typeof value === 'object' && value !== null && typeof Reflect.get(value, 'type') === 'string'
    )
  } catch {
    return false
  }
}

export function dataPropertyMetadata(value: unknown): SafeMetadata {
  if (!value || typeof value !== 'object') return {}
  let fields: readonly string[]
  try {
    fields = Object.keys(value)
  } catch {
    return {}
  }
  return collectScalars(fields, (field) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, field)
    return descriptor && 'value' in descriptor ? descriptor.value : undefined
  })
}

export function eventMetadata(args: readonly unknown[]): SafeMetadata {
  const event = args.find(hasStringType)
  return event
    ? collectScalars(gestureFieldsOfInputEvents, (field) => Reflect.get(event, field))
    : {}
}
