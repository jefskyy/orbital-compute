import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const file = new URL('../../dist/orbital-compute.html', import.meta.url)
let browser
before(async () => {
  const executablePath = process.env.CHROMIUM_PATH ||
    (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
  browser = await chromium.launch({ executablePath })
})
after(() => browser?.close())

async function checkDocument(load, expectedRequests) {
  const page = await browser.newPage({ offline: true })
  try {
    const requests = []
    const errors = []
    page.on('request', request => requests.push(request.url()))
    page.on('pageerror', error => errors.push(error.message))
    await load(page)
    assert.equal(await page.getByRole('heading',{level:1}).textContent(), 'Assembly bay')
    assert.deepEqual(requests, expectedRequests)
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

test('generated HTML executes offline without any subresource requests', async () => {
  const html = await readFile(file, 'utf8')
  await checkDocument(page => page.setContent(html), [])
})

test('Chromium opens the built file directly', async t => {
  try {
    await checkDocument(page => page.goto(file.href), [file.href])
  } catch (error) {
    if (!String(error).includes('net::ERR_BLOCKED_BY_ADMINISTRATOR')) throw error
    t.skip('Managed browser policy blocks file navigation. Direct-file behavior is unverified.')
  }
})

test('keyboard placement, drag/drop, route reservations and undo work in the offline assembly bay', async () => {
  const page = await browser.newPage({offline:true})
  try {
    await page.setContent(await readFile(file,'utf8'))
    const cell = (x,y) => page.locator('.grid button').nth(y*18+x)
    const tool = page.getByLabel('Tool',{exact:true})
    const ledger = () => page.locator('#ledger').textContent()
    await cell(8,6).focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    assert.match(await ledger(),/Available 1500 cr/)
    assert.match(await cell(9,6).getAttribute('aria-label'),/cpu-micro/)
    await page.getByLabel('Hardware').selectOption('buy:radiator-compact')
    await page.getByRole('button',{name:'Drag part'}).dragTo(cell(10,6))
    assert.match(await ledger(),/Available 1380 cr/)
    assert.match(await page.locator('#validation').textContent(),/no path/)
    await tool.selectOption('route')
    await page.getByLabel('Link',{exact:true}).selectOption('copper')
    await cell(9,6).click()
    await cell(9,5).click()
    assert.match(await ledger(),/Available 1335 cr · Reserved 45 cr/)
    await page.keyboard.press('Escape')
    assert.match(await ledger(),/Available 1380 cr · Reserved 0 cr/)
    for (const [x,y] of [[9,6],[9,5],[10,5],[10,6]]) await cell(x,y).click()
    assert.match(await ledger(),/Available 1245 cr/)
    assert.equal(await page.locator('#validation').textContent(),'Structure valid')
    await cell(9,6).click()
    await cell(10,6).click()
    assert.match(await ledger(),/Available 1200 cr/)
    const list = page.locator('#routes button')
    assert.equal(await list.count(),2)
    await list.last().click()
    assert.equal(await list.count(),1)
    await page.getByRole('button',{name:'Undo',exact:true}).click()
    assert.equal(await list.count(),2)
    await page.getByRole('button',{name:'Redo',exact:true}).click()
    assert.equal(await list.count(),1)
    await page.getByLabel('Hardware').selectOption('buy:cpu-standard')
    await page.getByRole('button',{name:'Rotate 90°'}).click()
    await cell(7,6).click()
    assert.match(await cell(7,7).getAttribute('aria-label'),/cpu-standard/)
    await cell(6,6).click()
    assert.match(await page.locator('#feedback').textContent(),/Insufficient credits/)
    await page.getByLabel('Hardware').selectOption('buy:frame')
    await cell(8,6).click()
    assert.match(await page.locator('#feedback').textContent(),/collision/)
  } finally { await page.close() }
})
