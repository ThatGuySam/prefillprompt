import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

export function checkReadme(readRepositoryFile) {
    const packageJson = JSON.parse(readRepositoryFile('package.json'))
    const pinnedNode = readRepositoryFile('.node-version').trim()
    const readme = readRepositoryFile('README.md')

    assert.equal(packageJson.engines?.node, '^22.13.0 || >=24.0.0')
    assert.equal(pinnedNode, '22.24.0')
    assert.ok(readme.includes(`pins Node ${pinnedNode}`))
    assert.match(
        readme,
        /requires Node 22\.13 or newer within the Node 22 release line, or Node 24 and newer/,
    )
    assert.doesNotMatch(readme, /requires Node 22 or newer/)
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url)
    checkReadme(path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
