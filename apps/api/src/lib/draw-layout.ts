export const REFERENCE_LAYOUT_SETTING = 'referenceLayout';

/**
 * Draws created after the reference bracket layout was introduced carry this
 * marker. They route byes on their natural feeder side and must not be touched
 * by the old forced-blue bye normalizers.
 */
export function isReferenceLayout(
  settings: Record<string, unknown> | null | undefined,
): boolean {
  return settings?.[REFERENCE_LAYOUT_SETTING] === true;
}
