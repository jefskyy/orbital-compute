import { inspectDesign } from '../construction/assembly.ts'
import type { AssemblyStock } from '../construction/editor.ts'
import type { CraftDesign } from '../construction/contracts.ts'
import { FirstLightAttempt, FlightClock, firstLight, modes } from '../game/first-light.ts'
import type { Mode } from '../game/contracts.ts'

const number = (value: number, maximumFractionDigits = 1) =>
  value.toLocaleString('en-US',{maximumFractionDigits})
const time = (seconds: number) => Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')

function schematic(canvas: HTMLCanvasElement, design: CraftDesign) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const {parts} = inspectDesign(design)
  const cells = [...parts.values()].flatMap(p=>p.cells)
  const points = [...cells,...design.routes.flatMap(r=>r.path)]
  const left = Math.min(...points.map(p=>p[0])), top = Math.min(...points.map(p=>p[1]))
  const width = Math.max(...points.map(p=>p[0]))-left+1, height = Math.max(...points.map(p=>p[1]))-top+1
  const scale = Math.min(50,(canvas.width-30)/width,(canvas.height-30)/height)
  const x = (col:number) => (canvas.width-width*scale)/2+(col-left)*scale
  const y = (row:number) => (canvas.height-height*scale)/2+(row-top)*scale
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.font = 'bold '+Math.floor(scale/3)+'px monospace'
  ctx.textAlign = 'center'
  for (const part of parts.values()) for (const [col,row] of part.cells) {
    ctx.fillStyle = part.def.kind==='cpu'?'#ad4d16':part.def.kind==='radiator'?'#136583':'#485969'
    ctx.fillRect(x(col)+1,y(row)+1,scale-2,scale-2)
    ctx.fillStyle='#fff'
    ctx.fillText(part.def.kind==='radiator'?'RAD':part.def.kind.toUpperCase(),x(col)+scale/2,y(row)+scale*0.75)
  }
  ctx.strokeStyle='#b5e16b'
  ctx.lineWidth=3
  for (const route of design.routes) {
    ctx.beginPath()
    route.path.forEach(([col,row],i)=>{
      if (i===0) ctx.moveTo(x(col)+scale/2,y(row)+scale/2)
      else ctx.lineTo(x(col)+scale/2,y(row)+scale/2)
    })
    ctx.stroke()
  }
}

export function reviewFlight(assembly: HTMLElement, stock: AssemblyStock) {
  const attempt = new FirstLightAttempt(stock.design)
  const {massKg,warnings} = inspectDesign(stock.design,firstLight.massCapKg)
  const clock = new FlightClock()
  const panel = document.createElement('section')
  panel.className='mission'
  assembly.hidden=true
  assembly.inert=true
  assembly.after(panel)
  let frame = 0
  let deployment = 0
  let lastDraw = -Infinity
  const element = <T extends HTMLElement>(id:string) => panel.querySelector<T>('#'+id)!
  const heading = () => panel.querySelector<HTMLElement>('h1')!.focus()
  function back() {
    cancelAnimationFrame(frame)
    clearTimeout(deployment)
    document.removeEventListener('visibilitychange',visibility)
    panel.remove()
    assembly.hidden=false
    assembly.inert=false
    assembly.querySelector<HTMLElement>('#review')!.focus()
  }
  function visibility() {
    if (!document.hidden || attempt.finished) return
    attempt.pause()
    clock.resetAnchor()
    if (panel.querySelector('#pause')) draw()
  }
  document.addEventListener('visibilitychange',visibility)
  panel.innerHTML = `<header><h1 tabindex="-1">Preflight review</h1><strong>First Light</strong></header>
    <p id="manifest"></p><p id="warning"></p><canvas width="480" height="205" aria-label="Spacecraft layout"></canvas>
    <p>Initial temperature 20 °C. Hardware locks on deployment. Workload can change during flight.</p>
    <div class="controls"><button id="deploy">Deploy spacecraft</button><button id="back">Return to assembly</button></div>`
  element('manifest').textContent = stock.design.components.length+' parts · '+stock.design.routes.length+' thermal links · '+
    number(massKg,2)+' / '+firstLight.massCapKg+' kg · '+stock.credits+' credits remaining'
  element('warning').textContent = warnings.join(' · ') || 'Structure and thermal routes validated.'
  schematic(panel.querySelector('canvas')!,stock.design)
  element('back').onclick=back
  element('deploy').onclick=()=>{
    panel.innerHTML=`<header><h1 tabindex="-1">Deploying spacecraft</h1><strong>First Light</strong></header>
      <p>Entering the dark orbital window.</p><progress class="deploy-progress" aria-label="Deployment"></progress>
      <p><button id="skip">Skip deployment</button></p>`
    heading()
    element('skip').onclick=start
    deployment=window.setTimeout(start,1500)
  }
  heading()

  function start() {
    clearTimeout(deployment)
    panel.innerHTML=`<header><h1 tabindex="-1">Mission operations</h1><strong>First Light</strong></header>
      <p id="status" role="status"></p><progress id="progress" aria-label="Mission duration"></progress>
      <div class="instruments"><section><h2>Spacecraft</h2><canvas width="480" height="205" aria-label="Installed hardware and routed links"></canvas>
      <p id="craft-description"></p></section><section><h2>Mission telemetry</h2><dl>
      <dt>Simulated time</dt><dd id="time"></dd><dt>Useful tokens</dt><dd id="tokens"></dd>
      <dt>Throughput / demand</dt><dd id="throughput"></dd><dt>Total electrical load</dt><dd id="load"></dd>
      <dt>Net infrared rejection</dt><dd id="ir"></dd></dl></section></div>
      <div class="controls"><label for="workload">Fleet workload</label><select id="workload"></select>
      <button id="pause">Pause for planning</button></div><p id="queued"></p>
      <h2>Hardware telemetry</h2><div class="readings"><table><thead><tr>
      <th>Component</th><th>Temperature</th><th>Requested / actual</th><th>Useful tokens/s</th><th>Limits</th>
      </tr></thead><tbody></tbody></table></div>`
    const selector=element<HTMLSelectElement>('workload')
    for (const [mode,fraction] of Object.entries(modes)) selector.add(new Option(mode+' · '+fraction*100+'%',mode))
    selector.onchange=()=>{attempt.command(selector.value as Mode);draw()}
    element('pause').onclick=()=>{
      if (attempt.paused && !document.hidden) attempt.resume()
      else attempt.pause()
      clock.resetAnchor()
      draw()
    }
    if (document.hidden) attempt.pause()
    element<HTMLProgressElement>('progress').max=firstLight.activeS
    schematic(panel.querySelector('canvas')!,stock.design)
    element('craft-description').textContent=stock.design.components.length+' installed parts · '+stock.design.routes.length+' conductive links'
    heading()
    draw()
    frame=requestAnimationFrame(loop)
  }
  function loop(now:number) {
    clock.frame(now,attempt)
    if (attempt.finished) { debrief(); return }
    if (now-lastDraw>=200) { draw(); lastDraw=now }
    frame=requestAnimationFrame(loop)
  }
  function draw() {
    const readings=attempt.readings()
    const temperatures=attempt.temperatures()
    const t=attempt.state.elapsedS
    element('status').textContent=attempt.paused?'Planning pause · time and compute suspended':
      clock.delayed?'Active · playback limited by device speed':'Active · continuous darkness'
    element('queued').textContent=attempt.planned ? 'On resume: '+attempt.planned : 'Applied workload: '+attempt.mode
    element('pause').textContent=attempt.paused?'Resume mission':'Pause for planning'
    element('time').textContent=time(t)+' / '+time(firstLight.activeS)
    element('tokens').textContent=number(attempt.tokens,2)+' / '+number(firstLight.targetTokens)
    element('throughput').textContent=number(readings.reduce((s,r)=>s+r.tokensPerS,0),2)+' / '+firstLight.demandTokensPerS+' tokens/s'
    element('load').textContent=number(readings.reduce((s,r)=>s+r.actualW,0))+' / '+firstLight.capW+' W'
    element('ir').textContent=number(attempt.netIRW())+' W'
    element<HTMLProgressElement>('progress').value=t
    const body=panel.querySelector('tbody')!
    body.replaceChildren()
    attempt.setup.graph.ids.forEach((id,i)=>{
      const r=readings.find(cpu=>cpu.nodeId===id)
      const row=body.insertRow()
      for (const value of [attempt.setup.nodeOwners[i]!, number(temperatures[i]!-273.15)+' °C',
        r?number(r.requestedW)+' / '+number(r.actualW)+' W':'—',r?number(r.tokensPerS,2):'—',
        r ? r.reasons.join(', ') || 'None' : '—']) row.insertCell().textContent=value
    })
  }
  function debrief() {
    const met=attempt.tokens>=firstLight.targetTokens && !attempt.failure
    panel.innerHTML=`<header><h1 tabindex="-1">Mission debrief</h1><strong>First Light</strong></header>
      <h2 id="outcome"></h2><p id="score"></p><dl id="balance"></dl><p id="limits"></p>
      <p>Playtest result. Recovery scoring and campaign payouts are provisional. Returning to assembly restores your launch resources.</p>
      <button id="retry">Return to assembly</button>`
    element('outcome').textContent=attempt.failure?'Safety stop':met?'Token target met':'Token target missed'
    element('score').textContent=number(attempt.tokens,2)+' useful tokens / '+number(firstLight.targetTokens)+' target · '+time(attempt.state.elapsedS)+' simulated'
    const l=attempt.ledger
    for (const [label,value] of [
      ['CPU heat generated',number(l.generatedJ)+' J'],['Net infrared rejected',number(l.emittedJ-l.backgroundJ)+' J'],
      ['Stored energy change',number(l.deltaStoredJ)+' J'],['Energy balance residual',l.residualJ.toExponential(2)+' J'],
      ['Assembly credits remaining',number(stock.credits)+' cr'],['Credits paid this playtest','0 cr'],
    ]) {
      const name=document.createElement('dt'), detail=document.createElement('dd')
      name.textContent=label!; detail.textContent=value!
      element('balance').append(name,detail)
    }
    element('limits').textContent=attempt.failure || 'Observed limits: '+([...attempt.limits].join('; ') || 'none')
    element('retry').onclick=back
    heading()
  }
}
