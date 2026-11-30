import test from 'node:test'
import assert from 'node:assert/strict'
import catalog from '../../data/catalog.json' with { type: 'json' }
import seeds from '../../data/missions.json' with { type: 'json' }

test('catalog IDs are unique across families and optical fractions are bounded', () => {
  const parts = [...catalog.cpus, ...catalog.radiators, ...catalog.coatings, ...catalog.links, ...catalog.otherParts]
  assert.equal(new Set(parts.map(x => x.id)).size, parts.length)
  for (const coating of catalog.coatings) {
    for (const x of [coating.solarAbsorptivity, coating.irEmissivity]) assert.ok(x >= 0 && x <= 1)
  }
})

test('tutorial is unscored and the six active windows exclude recovery', () => {
  assert.deepEqual(seeds.missions.map(m => m.id), [0, 1, 2, 3, 4, 5, 6])
  assert.equal(seeds.missions[0].targetTokens, null)
  assert.deepEqual(seeds.missions.map(m => m.activeS), [900, 3600, 3600, 10800, 10800, 10800, 16200])
  for (const m of seeds.missions.slice(1)) assert.ok(m.targetTokens > 0 && m.grantCredits > 0)
})
