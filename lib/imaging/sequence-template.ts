export type ImagingSequenceTemplate =
  | 'dso'
  | 'variable_star'
  | 'exoplanet'
  | 'asteroid_occultation'

export function imagingSequenceTemplate(value: unknown): ImagingSequenceTemplate {
  if (value === 'variable_star' || value === 'exoplanet' || value === 'asteroid_occultation') {
    return value
  }
  return 'dso'
}

/** Variable-star NINA template (also used for exoplanet). */
export function usesVariableStarSequenceTemplate(
  kind: ImagingSequenceTemplate | string | null | undefined
): boolean {
  return kind === 'variable_star' || kind === 'exoplanet'
}
