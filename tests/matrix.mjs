import { readdirSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import manifest from '../package.json' with { type: 'json' }

const versions = new Set()
for (const host of readdirSync('tests/hosts').sort()) {
  const entry = `./tests/hosts/${host}/register.mjs`
  if (!existsSync(entry)) continue
  const require = createRequire(new URL(`./hosts/${host}/package.json`, import.meta.url))
  const version = require('@deepseek-ai/dsh-llm-pi-ai/package.json').version
  assert.equal(version, require('./package.json').devDependencies['@deepseek-ai/dsh-llm-pi-ai'])
  assert(require('semver').satisfies(version, manifest.engines.dsh))
  for (const [name, range] of Object.entries(manifest.peerDependencies)) {
    if (name.startsWith('@deepseek-ai/dsh-')) assert(require('semver').satisfies(version, range), name)
  }
  versions.add(version)
  console.log(`DSH ${version}`)
  const run = spawnSync(process.execPath, ['--import', entry, '--test', 'tests/*.test.mjs'], {stdio:'inherit'})
  if (run.error) throw run.error
  if (run.status !== 0) process.exit(run.status ?? 1)
}
for (const n of [1,2,3,4,5]) assert(versions.has(`0.3.0-rc.${n}`))
for (const n of [1,2]) assert(versions.has(`0.4.0-rc.${n}`))
for (const n of [1,2]) assert(versions.has(`0.4.1-alpha.${n}`))
