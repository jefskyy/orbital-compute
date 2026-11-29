import type { ThermalMaterial } from './contracts.ts'

export const referenceK = 273.15

export function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(label + ' must be finite')
  return value
}

export function positive(value: number, label: string): number {
  if (finite(value, label) <= 0) throw new RangeError(label + ' must be positive')
  return value
}

export function fraction(value: number, label: string): number {
  if (!(value >= 0 && value <= 1)) throw new RangeError(label + ' must lie in [0, 1]')
  return value
}

// A material law can be reused for every stage without recalculating plateau endpoints.
export function materialLaw(material: ThermalMaterial) {
  const pcm = material.kind === 'pcm' ? material : undefined
  const mass = pcm ? positive(pcm.massKg, 'massKg') : 1
  const solidCapacity = positive(material.kind === 'sensible' ? material.capacityJPerK :
    mass * positive(material.solidCpJPerKgK, 'solidCpJPerKgK'), 'solid capacity')
  const liquidCapacity = pcm ? positive(mass * positive(pcm.liquidCpJPerKgK, 'liquidCpJPerKgK'), 'liquid capacity') : solidCapacity
  const meltK = pcm ? positive(pcm.meltK, 'meltK') : referenceK
  const solidEndJ = finite(solidCapacity * (meltK - referenceK), 'solid endpoint')
  const latentJ = pcm ? positive(mass * pcm.latentJPerKg, 'latent capacity') : 0
  const liquidStartJ = finite(solidEndJ + latentJ, 'liquid endpoint')
  if (pcm && liquidStartJ <= solidEndJ) throw new RangeError('Unresolvable latent interval')

  function temperatureK(energyJ: number): number {
    if (!pcm || energyJ < solidEndJ) return referenceK + energyJ / solidCapacity
    if (energyJ <= liquidStartJ) return meltK
    return meltK + (energyJ - liquidStartJ) / liquidCapacity
  }
  function meltFraction(energyJ: number): number | null {
    if (!pcm) return null
    if (energyJ <= solidEndJ) return 0
    if (energyJ >= liquidStartJ) return 1
    return (energyJ - solidEndJ) / latentJ
  }
  function energyAtK(temperature: number, fractionAtMelt = 0): number {
    positive(temperature, 'temperature K')
    fraction(fractionAtMelt, 'fraction at melt')
    if (fractionAtMelt !== 0 && (!pcm || temperature !== meltK)) {
      throw new RangeError('Specify a melt fraction only on the plateau')
    }
    if (!pcm || temperature < meltK) return finite(solidCapacity * (temperature - referenceK), 'energy J')
    if (temperature === meltK) return finite(solidEndJ + fractionAtMelt * latentJ, 'energy J')
    return finite(liquidStartJ + liquidCapacity * (temperature - meltK), 'energy J')
  }
  return {
    minCapacityJPerK: Math.min(solidCapacity, liquidCapacity),
    boundariesJ: pcm ? [solidEndJ, liquidStartJ] : [],
    temperatureK, energyAtK, meltFraction,
  }
}
