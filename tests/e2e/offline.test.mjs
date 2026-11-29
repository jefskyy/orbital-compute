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
    assert.equal(await page.locator('main').textContent(), 'Orbital Compute development scaffold')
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
