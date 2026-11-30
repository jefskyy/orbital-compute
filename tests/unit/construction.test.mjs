import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog} from '../../src/construction/catalog.ts'
import {pose} from '../../src/construction/geometry.ts'
import {compileDesign,inspectDesign} from '../../src/construction/assembly.ts'
import {quoteLink} from '../../src/construction/routes.ts'
import {placedPart,AssemblyEditor,reserveLink} from '../../src/construction/editor.ts'
import {isolated,parallel,around,direct} from '../fixtures/construction.mjs'

test('rotating a two-cell radiator transforms its footprint, ports, segment and normal together', () => {
  const part=placedPart('r','radiator-compact',[4,5],90)
  const p=pose(part,catalog.get(part.catalogId))
  assert.deepEqual(p.cells,[[5,5],[4,5]])
  assert.deepEqual(p.thermal.find(t=>t.id==='west').cell,[5,5])
  assert.equal(p.thermal.find(t=>t.id==='west').side,'north')
  const report=inspectDesign({components:[{...part,mountCatalogId:'articulation',coatingByFace:{west:'white'}}],routes:[]})
  assert.deepEqual(report.graph.surfaces[0].segmentM,[[1.5,1.25],[1,1.25]])
  assert.equal(report.graph.surfaces[0].outwardUnitNormal[1],-1)
  assert.equal(report.graph.surfaces[0].areaM2,0.125)
  assert.equal(report.graph.surfaces[0].irEmissivity,0.9)
  assert.equal(report.massKg,1.25)
  assert.equal(report.hardwareCredits,248)
})

test('structural and build limits gate launch independently of conductive warnings', () => {
  const core=placedPart('c','core',[0,0])
  const design=(...parts)=>({components:[core,...parts],routes:[]})
  assert.throws(()=>compileDesign(design(placedPart('x','frame',[0,0]))),/collision/)
  assert.throws(()=>compileDesign(design(placedPart('x','frame',[18,0]))),/outside/)
  assert.throws(()=>compileDesign(design(placedPart('x','frame',[0.5,0]))),/outside/)
  assert.throws(()=>compileDesign(design(placedPart('x','frame',[1,1]))),/structurally disconnected/)
  assert.throws(()=>compileDesign(design(placedPart('x','core',[1,0]))),/one permanent core/)
  assert.throws(()=>compileDesign(parallel,3.9),/mass exceeds/)
  assert.throws(()=>compileDesign(parallel,NaN),/mass cap/)
  const fill=(count,id)=>design(...Array.from({length:count},(_,i)=>placedPart('p'+i,id,[(i+1)%18,Math.floor((i+1)/18)])))
  assert.equal(compileDesign(fill(60,'cpu-micro')).nodes.length,60)
  assert.throws(()=>compileDesign(fill(61,'cpu-micro')),/60 thermal nodes/)
  assert.doesNotThrow(()=>compileDesign(fill(199,'frame')))
  assert.throws(()=>compileDesign(fill(200,'frame')),/200 occupied/)
  assert.throws(()=>compileDesign({...parallel,routes:Array(121).fill(direct)}),/120 links/)
  assert.equal(inspectDesign(isolated).warnings.length,2)
  assert.equal(inspectDesign(parallel).warnings.length,0)
  assert.throws(()=>compileDesign(design(placedPart('c','frame',[1,0]))),/Duplicate instance/)
})

test('routes require exposed compatible ports, distinct paths and ordered orthogonal segments', () => {
  const reject=(routes,re)=>assert.throws(()=>inspectDesign({...isolated,routes}),re)
  reject([direct,{...direct,id:'second'}],/port already used/)
  reject([{...direct,to:{instanceId:'core',portId:'east'}}],/Unknown thermal port/)
  reject([{...around,path:[[2,2],[2,1],[4,0],[3,1],[3,2]]}],/orthogonal/)
  reject([{...around,path:[[2,2],[2,1],[2,0],[2,1],[3,1],[3,2]]}],/loops/)
  reject([{...around,path:[[2,2],[2,3],[3,3],[3,2]]}],/port faces/)
  reject([{...around,path:[[2,2],[2,1],[1,1],[1,2],[1,3],[2,3],[3,3],[3,2],[3,1],[3,2]]}],/hardware/)
  const defs=new Map(catalog)
  const rad=defs.get('radiator-compact')
  defs.set(rad.catalogId,{...rad,thermalPorts:rad.thermalPorts.map(port=>({...port,connectorType:'other'}))})
  assert.throws(()=>compileDesign(parallel,Infinity,defs),/Incompatible/)
  const cross={...around,id:'cross',from:{instanceId:'cpu',portId:'south'},to:{instanceId:'rad',portId:'east'},
    path:[[2,2],[2,3],[1,3],[0,3],[0,2],[0,1],[1,1],[2,1],[3,1],[4,1],[4,2],[3,2]]}
  reject([around,cross],/crosses another/)
  for(const n of [0,13]) assert.throws(()=>quoteLink('copper',n),/1–12/)
  assert.deepEqual(quoteLink('aluminum',12),{lengthM:3,massKg:12*0.1,credits:240,conductanceWPerK:5/12})
})

test('inventory, reserved credits, invalid edits and undo/redo are atomic', () => {
  const initial={design:isolated,credits:180,storedParts:[],spareSegments:{}}
  const editor=new AssemblyEditor(initial)
  assert.equal(reserveLink(initial,'copper',3).availableCredits,45)
  assert.equal(editor.current.credits,180)
  editor.commit({kind:'route',route:around})
  assert.equal(editor.current.credits,45)
  const paid=editor.current
  assert.throws(()=>editor.commit({kind:'route',route:around}),/Insufficient credits/)
  assert.equal(editor.current,paid)
  editor.commit({kind:'unroute',id:'around'})
  assert.equal(editor.current.spareSegments.copper,3)
  editor.commit({kind:'route',route:around})
  assert.deepEqual(editor.current,paid)
  editor.undo();editor.undo();editor.undo()
  assert.deepEqual(editor.current,initial)
  editor.redo()
  assert.deepEqual(editor.current,paid)
  assert.throws(()=>editor.commit({kind:'store',id:'cpu'}),/Remove attached/)
  editor.undo()
  editor.commit({kind:'store',id:'cpu'})
  editor.commit({kind:'place',part:placedPart('cpu','cpu-micro',[2,2],90)})
  assert.equal(editor.current.credits,180)
  assert.equal(editor.current.storedParts.length,0)
  assert.throws(()=>editor.commit({kind:'store',id:'core'}),/removable/)
  editor.redo()
  assert.equal(editor.current.design.routes.length,0)
})
