import { reviewFlight } from './flight.ts'
import { firstLight, allowedLinks, allowedParts, starterStock } from '../game/first-light.ts'
import {inspectDesign} from '../construction/assembly.ts'
import {catalog,links,offsets} from '../construction/catalog.ts'
import {add,adjacent,columns,inside,key,pose,rows} from '../construction/geometry.ts'
import {applyEdit,AssemblyEditor,placedPart,reserveLink} from '../construction/editor.ts'
import type {Cell,ComponentInstance} from '../construction/contracts.ts'

import type {Edit} from '../construction/editor.ts'

const main = document.querySelector('main')!
main.innerHTML = `<style>
*{box-sizing:border-box}body{margin:0;background:#101820;color:#edf2f5;font:16px system-ui,sans-serif}
main{max-width:75rem;margin:auto;padding:1.3rem}h1{font-size:2rem;margin:.3em 0}
header,.controls,.ledger{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap}
header{justify-content:space-between;border-bottom:2px solid #f76902}.controls{margin:1rem 0}
button,select{font:inherit;padding:.35em .55em}button,select,label{cursor:pointer}
button:focus-visible,select:focus-visible{outline:3px solid #f6be00;outline-offset:1px}
.grid{display:grid;grid-template-columns:repeat(18,minmax(1.7rem,1fr));max-width:62rem;border:1px solid #65757e}
.board{overflow-x:auto}.grid{position:relative;min-width:31rem}.grid svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}.grid button{padding:0;aspect-ratio:1.35;border:1px solid #475660;background:#172530;color:#f2f5f6;font:bold .8rem ui-monospace,monospace}
.grid .part{background:#344b5a}.grid .lane{background:#28474b;color:#b4e6eb}.grid .ghost{outline:2px dashed #f6be00;outline-offset:-3px}
.grid .cursor{box-shadow:inset 0 0 0 2px #e9eff2}.grid .draft{background:#71420f}
.ledger{font-variant-numeric:tabular-nums}output{display:block;margin:.6rem 0}p{margin:.55rem 0}
[hidden]{display:none!important}.mission progress{width:100%;accent-color:#f76902}.mission canvas{max-width:100%;background:#0b141c;border:1px solid #53616c}.instruments{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr));gap:1rem}.mission dl{display:grid;grid-template-columns:max-content auto;gap:.55rem 1rem}.mission dd{margin:0;font-variant-numeric:tabular-nums}.readings{overflow:auto}th,td{padding:.5rem;text-align:left;border-bottom:1px solid #465663}.mission h2{font-size:1.1rem}.mission button,#review{padding:.5rem .9rem}#review,#deploy{background:#ff9d4c;color:#14212a;border:0;font-weight:bold}.deploy-progress{max-width:24rem}@media(prefers-reduced-motion:reduce){.deploy-progress{visibility:hidden}}
</style><section id="assembly"><header><h1>Assembly bay</h1><strong>Orbital Compute</strong></header>
<h2>First Light</h2><p>Produce ${firstLight.targetTokens.toLocaleString('en-US')} useful tokens in darkness. You have 60 simulated minutes (2 minutes of active play), a 100 W power cap and a 12 kg mass limit.</p>
<p>Your supplied spacecraft is ready to fly. Keep it or revise it with your 700-credit grant.</p>
<button id="review">Review spacecraft</button>
<div class="controls"><label for="tool">Tool</label> <select id="tool"><option value="place">Place or move part</option><option value="route">Draw thermal route</option><option value="store">Store part</option><option value="unroute">Remove route</option></select>
<label for="hardware">Hardware</label> <select id="hardware"></select><button id="drag" draggable="true">Drag part</button><button id="turn">Rotate 90°</button>
<label for="link">Link</label> <select id="link"></select><button id="cancel">Cancel</button><button id="undo">Undo</button><button id="redo">Redo</button></div>
<p>Click a cell or use arrow keys and Enter. R rotates a part. Escape cancels. To route, select a part cell, trace adjacent cells, then select the destination port cell.</p>
<div class="ledger" id="ledger"></div><div class="board"><div class="grid" role="group" aria-label="Assembly grid"></div></div>
<output id="feedback" aria-live="polite"></output><p id="inspect"></p><p id="validation"></p><div id="routes" aria-label="Installed routes"></div></section>`
const byId = <T extends HTMLElement>(id:string) => document.getElementById(id) as T
const board = main.querySelector<HTMLElement>('.grid')!
const hardware = byId<HTMLSelectElement>('hardware'), tool = byId<HTMLSelectElement>('tool'), link = byId<HTMLSelectElement>('link')
const editor = new AssemblyEditor(starterStock())
let cursor: Cell = [8,6], rotation: ComponentInstance['rotationDeg'] = 0, serial = 1
let path: Cell[] = []
let message = ''
let report = inspectDesign(editor.current.design)
const overlay = document.createElementNS('http://www.w3.org/2000/svg','svg')
overlay.setAttribute('viewBox','0 0 18 14')
overlay.setAttribute('preserveAspectRatio','none')
overlay.setAttribute('aria-hidden','true')
board.append(overlay)
const cells: HTMLButtonElement[] = []
const cellButton = ([x,y]: Cell) => cells[y*columns+x]!
for (const id of links.keys()) if (allowedLinks.has(id)) link.add(new Option(id,id))
function options() {
  const selected = hardware.value
  hardware.replaceChildren()
  for (const [id,p] of catalog) if (id!=='core' && allowedParts.has(id)) hardware.add(new Option(id+' · '+p.priceCredits+' cr','buy:'+id))
  for (const p of editor.current.storedParts) hardware.add(new Option('Inventory · '+p.instanceId,'owned:'+p.instanceId))
  for (const p of editor.current.design.components) hardware.add(new Option('Move · '+p.instanceId,'owned:'+p.instanceId))
  if (Array.from(hardware.options).some(o => o.value===selected)) hardware.value=selected
}
options()
function selection() {
  const choice = hardware.value.slice(hardware.value.indexOf(':')+1)
  if (hardware.value.startsWith('buy:')) return placedPart(choice+'-'+serial,choice,cursor,rotation)
  const owned = [...editor.current.design.components,...editor.current.storedParts].find(p => p.instanceId===choice)!
  return {...owned,origin:cursor,rotationDeg:rotation}
}
function render() {
  const stock = editor.current
  report = inspectDesign(stock.design,firstLight.massCapKg)
  const choice = selection()
  const ghost = tool.value==='place' ? pose(choice,catalog.get(choice.catalogId)!).cells : []
  const lanes = new Map(stock.design.routes.flatMap(r => r.path.slice(1,-1).map(c => [key(c),r.id] as const)))
  let reservation = 0, pendingMass = 0, preview = ''
  try {
    if (tool.value==='place') {
      const candidate = applyEdit(stock,{kind:'place',part:choice})
      preview = 'Placement: '+(stock.credits-candidate.credits)+' cr'
    } else if (path.length>1) {
      const quote = reserveLink(stock,link.value,path.length-1)
      reservation = quote.reservedCredits
      pendingMass = quote.massKg
      preview = quote.lengthM+' m · '+quote.conductanceWPerK.toFixed(2)+' W/K'
    }
  } catch (e) { preview = String((e as Error).message) }
  for (let y=0;y<rows;y++) for (let x=0;x<columns;x++) {
    const cell: Cell=[x,y], name=key(cell), button=cellButton(cell), p=report.occupied.get(name)
    const lane = lanes.get(name)
    button.className = [p?'part':lane?'lane':'',name===key(cursor)?'cursor':'',
      ghost.some(g => key(g)===name)?'ghost':'',path.some(g => key(g)===name)?'draft':''].join(' ')
    button.tabIndex = name===key(cursor)?0:-1
    button.textContent = p ? ({cpu:'CPU',frame:'F',core:'C',storage:'S',radiator:'R',shield:'SH'}[p.def.kind]) : lane?'━':path.some(g=>key(g)===name)?'•':''
    button.setAttribute('aria-label','Cell '+name+' '+(p?.instance.instanceId ?? lane ?? 'empty'))
  }
  overlay.replaceChildren()
  for (const line of [...stock.design.routes.map(r=>r.path),path]) {
    const shape=document.createElementNS(overlay.namespaceURI!,'polyline')
    shape.setAttribute('points',line.map(([x,y])=>(x+0.5)+','+(y+0.5)).join(' '))
    shape.setAttribute('fill','none')
    shape.setAttribute('stroke',line===path?'#f6be00':'#84bd00')
    shape.setAttribute('stroke-width','0.09')
    overlay.append(shape)
  }
  byId('ledger').textContent = `Available ${stock.credits-reservation} cr · Reserved ${reservation} cr · Installed ${report.massKg.toFixed(2)} kg`+
    (pendingMass?' · Route +'+pendingMass.toFixed(2)+' kg':'')
  const p = report.occupied.get(key(cursor))
  const connections = stock.design.routes.filter(r => r.path.some(c=>key(c)===key(cursor)))
  byId('inspect').textContent = [key(cursor),p?.instance.instanceId,preview,p && 'Thermal ports here: '+
    (p.thermal.filter(port=>key(port.cell)===key(cursor)).map(port => port.id+' → '+port.side).join(', ')||'none'),
    connections.map(r=>r.id).join(', ')].filter(Boolean).join(' · ')
  byId('feedback').textContent = message
  byId('validation').textContent = [...report.errors,...report.warnings].join(' · ') || 'Structure valid'
}
function commit(edit: Edit) {
  editor.commit(edit)
  serial++
  path=[]
  options()
  routeList()
  message = 'Applied '+edit.kind
}
function activate(cell: Cell) {
  cursor=cell
  try {
    const p = report.occupied.get(key(cell))
    if (tool.value==='place') commit({kind:'place',part:selection()})
    else if (tool.value==='store') {
      if (!p) throw new Error('Select an installed part')
      commit({kind:'store',id:p.instance.instanceId})
    } else if (tool.value==='unroute') {
      const matches = editor.current.design.routes.filter(r=>r.path.some(c=>key(c)===key(cell)))
      if (matches.length!==1) throw new Error('Select a cell belonging to one route, or use the route list')
      commit({kind:'unroute',id:matches[0]!.id})
    } else if (!path.length) {
      if (!p?.thermal.some(port => key(port.cell)===key(cell))) throw new Error('Start at a thermal port cell')
      path=[cell]
      message='Select an adjacent cell in the port direction'
    } else {
      const last=path.at(-1)!
      if (!adjacent(last,cell)) throw new Error('Select an adjacent cell')
      const next=[...path,cell]
      reserveLink(editor.current,link.value,next.length-1)
      if (next.slice(0,-1).some(c => key(c)===key(cell))) throw new Error('A route cannot revisit a cell')
      if (p) {
        const start = report.occupied.get(key(path[0]!))!
        function endpoint(part: typeof start, at: Cell, neighbor: Cell) {
          const port=part.thermal.find(t => key(t.cell)===key(at) && key(add(at,offsets[t.side]))===key(neighbor))
          if (!port) throw new Error('No thermal port faces that direction')
          return {instanceId:part.instance.instanceId,portId:port.id}
        }
        commit({kind:'route',route:{id:'link-'+serial,linkCatalogId:link.value,path:next,
          from:endpoint(start,next[0]!,next[1]!),to:endpoint(p,cell,last)}})
      } else {
        if (editor.current.design.routes.some(r=>r.path.some(c=>key(c)===key(cell)))) throw new Error('Another route occupies this cell')
        path=next
        message='Continue tracing, or cancel to release reserved credits'
      }
    }
  } catch (e) { message=(e as Error).message }
  render()
}
function routeList() {
  const list=byId('routes')
  list.replaceChildren()
  for (const r of editor.current.design.routes) {
    const remove=document.createElement('button')
    remove.textContent='Remove '+r.id+' · '+r.from.instanceId+' → '+r.to.instanceId
    remove.onclick=()=>{commit({kind:'unroute',id:r.id});render()}
    list.append(remove)
  }
}
function rotate() { rotation=((rotation+90)%360) as typeof rotation; render() }
for (let y=0;y<rows;y++) for (let x=0;x<columns;x++) {
  const cell:Cell=[x,y], button=document.createElement('button')
  button.draggable=true
  button.ondragstart=e=>{
    const p=report.occupied.get(key(cell))
    if (!p) {e.preventDefault();return}
    tool.value='place';path=[];hardware.value='owned:'+p.instance.instanceId;rotation=p.instance.rotationDeg
    e.dataTransfer?.setData('text/plain','part')
  }
  button.onclick=()=>activate(cell)
  button.onpointerenter=()=>{cursor=cell;render()}
  button.ondragover=e=>{e.preventDefault();if(key(cursor)!==key(cell)){cursor=cell;render()}}
  button.ondrop=e=>{e.preventDefault();activate(cell)}
  button.onfocus=()=>{cursor=cell;render()}
  cells.push(button)
  board.append(button)
}
board.onkeydown=e=>{
  const moves: Record<string,Cell>={ArrowUp:[0,-1],ArrowRight:[1,0],ArrowDown:[0,1],ArrowLeft:[-1,0]}
  if (moves[e.key]) {
    e.preventDefault()
    const button=e.target as HTMLButtonElement
    const i=cells.indexOf(button)
    const next=add([i%columns,Math.floor(i/columns)],moves[e.key]!)
    if (inside(next)) cellButton(next).focus()
  } else if (e.key.toLowerCase()==='r') rotate()
}
function cancel() {path=[];message='Placement canceled';render()}
byId('assembly').onkeydown=e=>{if(e.key==='Escape')cancel()}
byId('drag').ondragstart=e=>{tool.value='place';path=[];e.dataTransfer?.setData('text/plain','part');render()}
byId('cancel').onclick=cancel
byId('turn').onclick=rotate
for (const action of ['undo','redo'] as const) byId(action).onclick=()=>{path=[];editor[action]();options();routeList();message=action;render()}
tool.onchange=link.onchange=()=>{path=[];message='';render()}
hardware.onchange=()=>{
  const owned=[...editor.current.design.components,...editor.current.storedParts].find(p=>'owned:'+p.instanceId===hardware.value)
  rotation=owned?.rotationDeg ?? 0;tool.value='place';path=[];message='';render()}
byId('review').onclick=()=>{
  try {
    if (path.length) throw new Error('Finish or cancel the draft route before deployment')
    reviewFlight(byId('assembly'),editor.current)
  } catch (error) {
    message=error instanceof Error ? error.message : 'Preflight failed'
    render()
  }
}
routeList()
render()
