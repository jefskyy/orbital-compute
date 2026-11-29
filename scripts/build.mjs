import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'

const { outputFiles } = await build({
  entryPoints: ['src/rendering/main.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  write: false,
  legalComments: 'none',
})
if (outputFiles.length !== 1) throw new Error('Expected one inline JavaScript bundle')
const script = outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Orbital Compute</title><main></main><script>${script}</script></html>
`
await mkdir('dist', { recursive: true })
await writeFile('dist/orbital-compute.html', html)
