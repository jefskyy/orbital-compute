export interface AssessmentAttempt {
  readonly checkpoint: 'A' | 'B' | 'C'
  readonly simulatedIntervalS: readonly [number, number]
  readonly sourceIds: readonly string[]
  readonly givens: readonly { readonly name: string; readonly value: number; readonly unit: string }[]
  readonly responses: readonly { readonly name: string; readonly value: number; readonly unit: string }[]
  readonly explanation: string
}
