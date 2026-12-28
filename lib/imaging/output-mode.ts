/** Session upload / NINA OutputMode (PomfretAstro.OutputMode). */

import type { ImagingSequenceTemplate } from '@/lib/imaging/sequence-template'

export type ImagingOutputMode = 'raw_zip' | 'accepted_raw' | 'none'

export const IMAGING_OUTPUT_MODES: ImagingOutputMode[] = ['raw_zip', 'accepted_raw', 'none']

/** Uploaded when DSO Accepted Raw grading finds zero valid lights. */
export const ZERO_VALID_FRAMES_FILE_NAME = 'pomfret-zero-valid-frames.json'

/** Uploaded when Accepted Raw grading could not run or failed (no raw zip fallback). */
export const FRAME_EVALUATION_FAILED_FILE_NAME = 'pomfret-frame-evaluation-failed.json'

export type ImagingSessionSignalCode = 'no_valid_frames' | 'frame_evaluation_failed'

export function imagingSessionSignalFromObjectKey(objectKey: string): ImagingSessionSignalCode | null {
  const name = objectKey.trim().split('/').pop() ?? ''
  if (name === ZERO_VALID_FRAMES_FILE_NAME) return 'no_valid_frames'
  if (name === FRAME_EVALUATION_FAILED_FILE_NAME) return 'frame_evaluation_failed'
  return null
}

export function isZeroValidFramesObjectKey(objectKey: string): boolean {
  return imagingSessionSignalFromObjectKey(objectKey) === 'no_valid_frames'
}

export function isImagingOutputMode(value: unknown): value is ImagingOutputMode {
  return value === 'raw_zip' || value === 'accepted_raw' || value === 'none'
}

/** Legacy queue rows may still carry stacked_master; treat as raw_zip. */
export function parseImagingOutputMode(value: unknown): ImagingOutputMode {
  if (value === 'none') return 'none'
  if (value === 'accepted_raw') return 'accepted_raw'
  if (value === 'stacked_master') return 'raw_zip'
  return 'raw_zip'
}

export function normalizeQueueOutputMode(
  value: unknown,
  sequenceTemplate: ImagingSequenceTemplate
): ImagingOutputMode {
  const mode = parseImagingOutputMode(value)
  if (sequenceTemplate === 'dso') {
    if (mode === 'none') return 'raw_zip'
    return mode
  }
  if (mode === 'accepted_raw') return 'raw_zip'
  return mode
}

export function outputModeLabel(mode: ImagingOutputMode | undefined | null): string {
  if (mode === 'none') return 'None'
  if (mode === 'accepted_raw') return 'Accepted Raw'
  return 'Raw'
}