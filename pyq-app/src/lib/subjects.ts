import type { CSSProperties } from 'react'

/**
 * A colour identity per subject. Used for card edges, chips and rings so a subject is recognisable
 * at a glance. It always appears next to the subject's name, never as the only cue.
 * History subjects share one hue, as they are studied together.
 */
const HUE: Record<string, string> = {
  'history-ancient': '#b45309',
  'history-medieval': '#b45309',
  'history-modern': '#b45309',
  'art-culture': '#be185d',
  polity: '#1d4ed8',
  geography: '#0f766e',
  economy: '#6d28d9',
  environment: '#15803d',
  'science-tech': '#0369a1',
  'current-ir': '#b91c1c',
  comprehension: '#1d4ed8',
  reasoning: '#6d28d9',
  numeracy: '#b45309',
  'data-interpretation': '#0f766e',
  'decision-making': '#be185d',
}

const MONOGRAM: Record<string, string> = {
  'history-ancient': 'An',
  'history-medieval': 'Me',
  'history-modern': 'Mo',
  'art-culture': 'Cu',
  polity: 'Po',
  geography: 'Ge',
  economy: 'Ec',
  environment: 'En',
  'science-tech': 'Sc',
  'current-ir': 'CA',
  comprehension: 'RC',
  reasoning: 'LR',
  numeracy: 'Nu',
  'data-interpretation': 'DI',
  'decision-making': 'DM',
}

export function subjectHue(id: string): string {
  return HUE[id] ?? '#1b6b4a'
}

export function subjectMonogram(id: string): string {
  return MONOGRAM[id] ?? id.slice(0, 2)
}

/** Sets --subj on an element; the stylesheet derives washes and readable text shades from it. */
export function subjectStyle(id: string): CSSProperties {
  return { '--subj': subjectHue(id) } as CSSProperties
}

export type Heat = 0 | 1 | 2 | 3

export const HEAT_LABEL: Record<Heat, string> = {
  0: 'Rarely asked',
  1: 'Asked regularly',
  2: 'Asked often',
  3: 'Asked most',
}
