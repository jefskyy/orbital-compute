import type { CraftDesign } from '../construction/contracts'
import type { EnergyLedger, SurfaceRates, ThermalGraph, ThermalState, Vec2 } from '../physics/contracts'
import type { AssessmentAttempt } from '../assessment/contracts'

export type Mode = 'standby' | 'eco' | 'standard' | 'performance' | 'boost'
export type Actuation =
  | { readonly kind: 'workload'; readonly cpuId: string; readonly mode: Mode }
  | { readonly kind: 'attitude'; readonly targetDeg: number }
  | { readonly kind: 'articulation'; readonly radiatorId: string; readonly targetDeg: number }
export type OperationalCommand = Actuation
  | { readonly kind: 'priority'; readonly cpuIds: readonly string[] }
  | { readonly kind: 'releaseOverride'; readonly control: Actuation }
export interface CommandEvent {
  readonly simulatedS: number
  readonly sequence: number
  readonly source: 'manual' | 'automation'
  readonly command: OperationalCommand
}
export type Trigger =
  | { readonly kind: 'temperature'; readonly nodeId: string; readonly thresholdK: number; readonly deadbandK: number; readonly direction: 'above' | 'below' }
  | { readonly kind: 'storage'; readonly nodeId: string; readonly fraction: number; readonly deadbandFraction: number; readonly direction: 'above' | 'below' }
  | { readonly kind: 'eclipse'; readonly transition: 'enter' | 'exit' }
export interface Rule {
  readonly id: string
  readonly trigger: Trigger
  readonly action: Actuation
  readonly dwellS: number
}
export interface MissionDefinition {
  readonly id: number
  readonly name: string
  readonly activeS: number
  readonly realActiveS: number
  readonly capW: number
  readonly grantCredits: number
  readonly massCapKg: number
  readonly unlockedCatalogIds: readonly string[]
  readonly initialK: number
  readonly profile: readonly { readonly startS: number; readonly illumination: number;
    readonly sunDirection: Vec2; readonly demandTokensPerS: number }[] // piecewise constant, starts at 0
  readonly scoring: null | { readonly targetTokens: number; readonly recoveryS: number;
    readonly energyToleranceJ: number; readonly meltToleranceFraction: number }
}

// Inventory lots preserve the amount actually paid, including supplied hardware.
export interface InventoryLot {
  readonly catalogId: string
  readonly quantity: number
  readonly unitPurchaseCredits: number
}
export interface Resources {
  readonly craft: CraftDesign
  readonly inventory: readonly InventoryLot[]
  readonly purchaseCreditsByInstance: Readonly<Record<string, number>>
  readonly credits: number
  readonly rules: readonly Rule[] // highest priority first, at most eight
}
export interface Preflight {
  readonly resources: Resources
  readonly initial: ThermalState
  readonly scoreAtLaunch: number
  readonly attitudeDeg: number
  readonly articulationDegById: Readonly<Record<string, number>>
  readonly initialModes: Readonly<Record<string, Mode>>
  readonly priority: readonly string[]
}
// Report records use simulated seconds, watts, joules and kelvin throughout.
export interface TelemetrySample {
  readonly simulatedS: number
  readonly recovery: boolean
  readonly attitudeDeg: number
  readonly articulationDegById: Readonly<Record<string, number>>
  readonly temperatureKByNode: Readonly<Record<string, number>>
  readonly energyJByNode: Readonly<Record<string, number>>
  readonly meltFractionByNode: Readonly<Record<string, number>>
  readonly surfaceRatesById: Readonly<Record<string, SurfaceRates>>
  readonly conductiveWByRoute: Readonly<Record<string, number>> // positive from → to
  readonly cpuById: Readonly<Record<string, {
    readonly requestedW: number
    readonly actualW: number
    readonly tokensPerS: number
    readonly limitReasons: readonly string[]
  }>>
}
export interface MissionReport {
  readonly missionId: number
  readonly design: CraftDesign
  readonly tokens: number
  readonly targetTokens: number | null
  readonly catalogVersion: string
  readonly graphAtLaunch: ThermalGraph
  readonly samples: readonly TelemetrySample[]
  readonly limitEvents: readonly { readonly simulatedS: number; readonly cpuId: string; readonly reason: string }[]
  readonly creditLedger: readonly { readonly reason: string; readonly deltaCredits: number }[]
  readonly earnedCredits: number
  readonly ledger: EnergyLedger
  readonly commands: readonly CommandEvent[]
  readonly assessments: readonly AssessmentAttempt[]
}
export interface CampaignState {
  readonly missionId: number
  readonly resources: Resources
  readonly missionEntry: Resources // after the one-time grant, before purchases
  readonly grantedMissionIds: readonly number[]
  readonly acceptedReports: readonly MissionReport[]
  readonly score: number
  readonly fractionalCredit: number
}
export type PhaseSnapshot =
  | { readonly phase: 'briefing' | 'assembly' | 'validation' | 'complete' }
  | { readonly phase: 'deployment' | 'active'; readonly restartFrom: Preflight }
  | { readonly phase: 'debrief'; readonly retryFrom: Preflight;
      readonly candidate: MissionReport; readonly outcome: 'success' | 'failure' }
export interface SavedGameV1 {
  readonly schemaVersion: 1
  readonly campaign: CampaignState
  readonly snapshot: PhaseSnapshot
}
