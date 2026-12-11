import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'

const output = new URL('../public/report-loader/', import.meta.url)
const loader = readFileSync(new URL('../src/report-loader/report-loader.mjs', import.meta.url))
const digest = createHash('sha256').update(loader).digest('hex').slice(0, 16)
const filename = `report-loader-${digest}.mjs`
const zipPackage = import.meta.resolve('@zip.js/zip.js/package.json')

mkdirSync(output, { recursive: true })
for (const name of readdirSync(output)) {
  if (name !== filename && /^report-loader-[a-f0-9]{16}\.mjs$/.test(name))
    unlinkSync(new URL(name, output))
}
copyFileSync(new URL('dist/zip-no-worker-inflate.min.js', zipPackage), new URL('zip.min.js', output))
copyFileSync(new URL('LICENSE', zipPackage), new URL('zip-LICENSE.txt', output))
writeFileSync(new URL(filename, output), loader)
