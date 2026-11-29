import test from 'node:test'
import assert from 'node:assert/strict'
import { saved, graph } from './preflight.fixture.ts'
import catalog from '../../data/catalog.json' with { type: 'json' }

test('preflight JSON retains independent resource and energy records with resolvable IDs', () => {
  const copy = JSON.parse(JSON.stringify(saved))
  assert.deepEqual(copy, saved)
  const launch = copy.snapshot.restartFrom
  const part = launch.resources.craft.components[0]
  assert.ok(catalog.cpus.some(cpu => cpu.id === part.catalogId))
  assert.equal(graph.nodes[0].componentId, part.instanceId)
  assert.deepEqual(Object.keys(launch.initial.energyJByNode), graph.nodes.map(n => n.id))
  launch.resources.credits = 0
  assert.equal(copy.campaign.missionEntry.credits, 700)
})
