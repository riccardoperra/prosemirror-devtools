import { reportInspectorFailure } from '../report-failure'

export type RestoreMethod = () => void

const prototypeMethodFlags = { configurable: true, enumerable: false, writable: true } as const

/**
 * Temporarily defines an own method on an object, shadowing a method normally inherited from its
 * prototype. Returns `null` when the property cannot be shadowed and restored safely. Otherwise
 * returns a function that restores the exact previous property shape.
 *
 * This uses descriptors rather than assignment so inherited methods remain inherited after
 * cleanup, existing own descriptors retain their flags, and frozen/non-configurable objects can
 * safely fall back to unobserved behavior. Restoration is conditional: if application code
 * replaces the shadow while dispatching, that newer value is preserved.
 */
export function shadowMethod(
  target: object,
  property: PropertyKey,
  value: unknown
): RestoreMethod | null {
  const originalDescriptor = Object.getOwnPropertyDescriptor(target, property)
  const cannotRestoreSafely =
    originalDescriptor !== undefined &&
    (originalDescriptor.configurable === false || !('value' in originalDescriptor))
  if (cannotRestoreSafely) return null
  const replacementDescriptor: PropertyDescriptor = originalDescriptor
    ? { ...originalDescriptor, value }
    : { ...prototypeMethodFlags, value }

  try {
    Object.defineProperty(target, property, replacementDescriptor)
  } catch {
    return null
  }

  return () => {
    const currentDescriptor = Object.getOwnPropertyDescriptor(target, property)
    const replacedByApplication =
      !currentDescriptor || !('value' in currentDescriptor) || currentDescriptor.value !== value
    if (replacedByApplication) return
    try {
      if (originalDescriptor) {
        Object.defineProperty(target, property, originalDescriptor)
      } else {
        Reflect.deleteProperty(target, property)
      }
    } catch (error) {
      reportInspectorFailure(`Could not restore ${String(property)}`, error)
    }
  }
}
