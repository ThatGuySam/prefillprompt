import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { checkReadme } from '../scripts/check-readme.mjs'

function readRepositoryFile(path: string) {
    return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

describe('runtime and workflow contracts', () => {
    it('declares the Node range required by the frozen toolchain', () => {
        checkReadme(readRepositoryFile)
    })

    it('enables pnpm before setup-node attempts to restore its cache', () => {
        for (const path of [
            '.github/workflows/ci.yml',
            '.github/workflows/update-model-catalog.yml',
        ]) {
            const workflow = readRepositoryFile(path)
            const enablePnpm = workflow.indexOf('run: corepack enable')
            const cache = workflow.indexOf('cache: pnpm')
            const setupNode = workflow.lastIndexOf('uses: actions/setup-node@', cache)

            assert.ok(enablePnpm >= 0, `${path} must enable pnpm`)
            assert.ok(cache > setupNode && setupNode >= 0, `${path} must set up Node with a pnpm cache`)
            assert.match(workflow.slice(setupNode, cache), /^uses: actions\/setup-node@[a-f0-9]{40}\b/)
            assert.ok(enablePnpm < setupNode, `${path} must enable pnpm before restoring the cache`)
        }
    })

    it('runs the complete launch check for pull requests and main', () => {
        const workflow = readRepositoryFile('.github/workflows/ci.yml')

        assert.match(workflow, /pull_request:/)
        assert.match(workflow, /push:/)
        assert.match(workflow, /- main/)
        assert.match(workflow, /run: pnpm check/)
    })
})
