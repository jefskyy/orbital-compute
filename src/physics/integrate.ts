import type { EnergyLedger, ThermalState } from './contracts.ts'
import { finite, positive } from './material.ts'
import { graphRates, prescribe } from './rates.ts'
import type { CompiledGraph, ThermalForcing } from './rates.ts'

export interface ForcingInterval {
  readonly untilS: number // absolute simulated time; forcing applies up to this boundary
  readonly forcing: ThermalForcing
}

export interface StepOptions {
  readonly maxStepS?: number
  readonly toleranceK?: number // Euler/Heun energy discrepancy divided by sensible capacity
}

type MutableLedger = { -readonly [K in keyof EnergyLedger]: EnergyLedger[K] }
interface NodeLedger extends MutableLedger {
  conductionInJ: number
}
const zeroLedger = (): NodeLedger => ({
  generatedJ: 0, absorbedJ: 0, emittedJ: 0, backgroundJ: 0,
  conductionInJ: 0, deltaStoredJ: 0, residualJ: 0,
})

function stabilityLimit(graph: CompiledGraph, temperatures: readonly number[]) {
  let limit = Infinity
  for (const [i, law] of graph.laws.entries()) {
    const slope = graph.sumG[i]! + 4 * graph.emission[i]! * temperatures[i]! ** 3
    if (slope > 0) limit = Math.min(limit, 0.5 * law.minCapacityJPerK / slope)
  }
  return limit
}

// Locate the first plateau endpoint in the proposed energy increment. Re-evaluate
// Heun at the shortened time; never move energy directly onto a boundary.
function phaseStepFraction(graph: CompiledGraph, start: readonly number[], end: readonly number[],
  elapsed: number, step: number) {
  let first = 1
  for (const [i, law] of graph.laws.entries()) {
    for (const boundary of law.boundariesJ) {
      const a = start[i]!
      const b = end[i]!
      const roundoff = 32 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b), Math.abs(boundary))
      if (boundary > Math.min(a, b) + roundoff && boundary < Math.max(a, b) - roundoff) {
        const part = (boundary - a) / (b - a)
        if (elapsed + step * part > elapsed) first = Math.min(first, part)
      }
    }
  }
  return first
}

export function advanceThermal(graph: CompiledGraph, initial: ThermalState,
  intervals: readonly ForcingInterval[], options: StepOptions = {}) {
  const maxStep = positive(options.maxStepS ?? 1, 'maximum step s')
  const tolerance = positive(options.toleranceK ?? 0.01, 'local tolerance K')
  let time = finite(initial.elapsedS, 'initial time')
  if (time < 0) throw new RangeError('Negative elapsed time')
  if (Object.keys(initial.energyJByNode).length !== graph.ids.length) throw new RangeError('Node energy count mismatch')
  const initialJ = graph.ids.map((id, i) => {
    if (!Object.hasOwn(initial.energyJByNode, id)) throw new RangeError('Missing node energy for ' + id)
    const energy = finite(initial.energyJByNode[id]!, 'initial energy J')
    positive(graph.laws[i]!.temperatureK(energy), 'initial temperature K')
    return energy
  })
  let energy = initialJ
  const perNode = graph.ids.map(zeroLedger)
  let acceptedSteps = 0
  let rejectedSteps = 0
  let phaseSplits = 0
  let smallestStepS = Infinity

  for (const { untilS, forcing } of intervals) {
    if (finite(untilS, 'event time') <= time) throw new RangeError('Event times must increase')
    const load = prescribe(graph, forcing)
    let proposed = maxStep
    const duration = untilS - time
    let elapsed = 0
    while (elapsed < duration) {
      const a = graphRates(graph, energy, load)
      const step = Math.min(proposed, stabilityLimit(graph, a.temperatures), duration - elapsed)
      if (!(elapsed + step > elapsed) || acceptedSteps + rejectedSteps >= 1_000_000) {
        throw new RangeError('Thermal integration cannot advance within its numerical step budget')
      }
      const predicted = energy.map((e, i) => e + step * a.watts[i]!)
      const valid = (e: number, i: number) => {
        const k = graph.laws[i]!.temperatureK(e)
        return Number.isFinite(e) && Number.isFinite(k) && k > 0
      }
      if (!predicted.every(valid)) {
        proposed = step / 2
        rejectedSteps++
        continue
      }
      const b = graphRates(graph, predicted, load)
      const corrected = energy.map((e, i) => e + step * (0.5 * a.watts[i]! + 0.5 * b.watts[i]!))
      let errorK = 0
      for (const [i, law] of graph.laws.entries()) {
        errorK = Math.max(errorK, Math.abs(corrected[i]! - predicted[i]!) / law.minCapacityJPerK)
      }
      if (!corrected.every(valid) || errorK > tolerance || step > stabilityLimit(graph, b.temperatures)) {
        proposed = step / 2
        rejectedSteps++
        continue
      }
      const portion = phaseStepFraction(graph, energy, corrected, elapsed, step)
      if (portion < 1) {
        proposed = step * portion
        rejectedSteps++
        phaseSplits++
        continue
      }
      for (const [i, ledger] of perNode.entries()) {
        const x = a.rates[i]!
        const y = b.rates[i]!
        ledger.generatedJ += step * x.generatedW // prescribed constant within this interval
        ledger.absorbedJ += step * x.absorbedW
        ledger.backgroundJ += step * x.backgroundW
        ledger.emittedJ += step * (0.5 * x.emittedW + 0.5 * y.emittedW)
        ledger.conductionInJ += step * (0.5 * x.conductionInW + 0.5 * y.conductionInW)
      }
      energy = corrected
      elapsed = step === duration - elapsed ? duration : elapsed + step
      smallestStepS = Math.min(smallestStepS, step)
      acceptedSteps++
      proposed = Math.min(maxStep, errorK < tolerance / 4 ? step * 2 : step)
    }
    time = untilS
  }
  const total = { generatedJ: 0, absorbedJ: 0, backgroundJ: 0, emittedJ: 0, deltaStoredJ: 0, residualJ: 0 }
  const external = (l: EnergyLedger) => l.generatedJ + l.absorbedJ + l.backgroundJ - l.emittedJ
  for (const [i, l] of perNode.entries()) {
    l.deltaStoredJ = energy[i]! - initialJ[i]!
    l.residualJ = l.deltaStoredJ - (external(l) + l.conductionInJ)
    total.generatedJ += l.generatedJ
    total.absorbedJ += l.absorbedJ
    total.emittedJ += l.emittedJ
    total.backgroundJ += l.backgroundJ
    total.deltaStoredJ += l.deltaStoredJ
  }
  total.residualJ = finite(total.deltaStoredJ - external(total), 'system residual J')
  const state: ThermalState = { elapsedS: time, energyJByNode: Object.fromEntries(graph.ids.map((id, i) => [id, energy[i]!])) }
  return { state, ledger: total, nodeLedger: Object.fromEntries(graph.ids.map((id, i) => [id, perNode[i]!])),
    diagnostics: { acceptedSteps, rejectedSteps, phaseSplits, smallestStepS: acceptedSteps ? smallestStepS : 0 } }
}
