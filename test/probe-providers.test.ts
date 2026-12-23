import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import process from 'node:process'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkProvider, describeError } from '../scripts/probe/providers.mjs'

const url = 'https://provider.test/?q=probe'
async function noWait() {}

function networkError(code: string) {
    return new TypeError('fetch failed', { cause: Object.assign(new Error('socket'), { code }) })
}

// Plays the outcomes in order and repeats the last one.
function fakeGet(...outcomes: (number | Error)[]) {
    const calls: string[] = []
    async function get(target: string) {
        const outcome = outcomes[Math.min(calls.length, outcomes.length - 1)]!
        calls.push(target)
        if (outcome instanceof Error) {
            throw outcome
        }
        return new Response(null, { status: outcome })
    }
    return { calls, get }
}

describe('provider check', () => {
    for (const status of [200, 302, 307]) {
        it(`passes on ${status}`, async () => {
            assert.equal(await checkProvider(url, fakeGet(status).get, noWait), undefined)
        })
    }

    for (const status of [403, 408, 429, 500, 503]) {
        it(`warns on ${status} without retrying`, async () => {
            const { calls, get } = fakeGet(status)
            assert.match((await checkProvider(url, get, noWait))!.warn, new RegExp(`^${status} `))
            assert.equal(calls.length, 1)
        })
    }

    for (const status of [400, 404, 410, 414]) {
        it(`fails on ${status}`, async () => {
            await assert.rejects(checkProvider(url, fakeGet(status).get, noWait), new RegExp(`returned ${status}`))
        })
    }

    it('retries a network error, then warns with the cause code', async () => {
        const { calls, get } = fakeGet(networkError('ECONNRESET'))
        const outcome = await checkProvider(url, get, noWait)
        assert.equal(outcome!.warn, 'unreachable after 3 attempts: fetch failed (ECONNRESET)')
        assert.equal(calls.length, 3)
    })

    it('passes when a retry succeeds', async () => {
        const { calls, get } = fakeGet(networkError('ECONNRESET'), 200)
        assert.equal(await checkProvider(url, get, noWait), undefined)
        assert.equal(calls.length, 2)
    })

    it('still fails when a retry reveals a broken link', async () => {
        await assert.rejects(checkProvider(url, fakeGet(networkError('ECONNRESET'), 404).get, noWait), /returned 404/)
    })

    it('warns on a timeout and names it', async () => {
        const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError')
        assert.match((await checkProvider(url, fakeGet(timeout).get, noWait))!.warn, /aborted due to timeout/)
    })

    it('fails on a malformed URL without requesting it', async () => {
        const { calls, get } = fakeGet(200)
        await assert.rejects(checkProvider('not a url', get, noWait), /Invalid URL/)
        assert.equal(calls.length, 0)
    })
})

describe('error descriptions', () => {
    it('name the innermost cause, by code or else by message', () => {
        const aborted = new DOMException('Request was cancelled.', { cause: networkError('UND_ERR_ABORTED').cause } as never)
        assert.equal(describeError(new TypeError('fetch failed', { cause: aborted })), 'fetch failed (UND_ERR_ABORTED)')
        assert.equal(describeError(new TypeError('fetch failed', { cause: new Error('bad port') })), 'fetch failed (bad port)')
        assert.equal(describeError(new Error('status: expected 200 but got 503')), 'status: expected 200 but got 503')
    })
})

const reachable = {
    'chatgpt.com': 200,
    'claude.ai': 200,
    'gemini.google.com': 200,
    'www.perplexity.ai': 200,
}

function runProbe(stub: { appStatus?: number, providers: Record<string, number | string> }) {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const { status, stdout, stderr } = spawnSync(process.execPath, [
        '--import',
        './test/helpers/probe-fetch-stub.mjs',
        'scripts/probe/run.mjs',
        '--providers',
        '--base',
        'https://app.test',
    ], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, NUXT_PUBLIC_PROMPT_SAFETY: 'false', PROBE_STUB: JSON.stringify(stub) },
    })
    assert.equal(stderr, '')
    return { status, stdout }
}

describe('probe exit code', () => {
    it('is 0 when everything answers', () => {
        const { status, stdout } = runProbe({ providers: reachable })
        assert.equal(status, 0, stdout)
        assert.match(stdout, / 0 warnings, 0 failed/)
    })

    it('is 0 with a warning when one provider is unreachable', () => {
        const { status, stdout } = runProbe({ providers: { ...reachable, 'gemini.google.com': 'ECONNRESET' } })
        assert.equal(status, 0, stdout)
        assert.match(stdout, /WARN {2}\[provider\] gemini .*ECONNRESET/)
        assert.match(stdout, / 1 warnings, 0 failed/)
    })

    it('is 1 when one provider says the link is gone', () => {
        const { status, stdout } = runProbe({ providers: { ...reachable, 'claude.ai': 410 } })
        assert.equal(status, 1, stdout)
        assert.match(stdout, /FAIL {2}\[provider\] claude .*410/)
        assert.match(stdout, / 1 failed/)
    })

    it('is 1 when every provider is unreachable, whatever the reason', () => {
        const { status, stdout } = runProbe({
            providers: {
                'chatgpt.com': 403,
                'claude.ai': 503,
                'gemini.google.com': 'ENOTFOUND',
                'www.perplexity.ai': 'ECONNRESET',
            },
        })
        assert.equal(status, 1, stdout)
        assert.match(stdout, /FAIL {2}\[provider\] at least one provider is reachable/)
        assert.match(stdout, / 4 warnings, 1 failed/)
    })

    it('is 1 when our own app is down and the providers are fine', () => {
        const { status, stdout } = runProbe({ appStatus: 503, providers: reachable })
        assert.equal(status, 1, stdout)
        assert.match(stdout, /FAIL {2}\[site\] home page renders/)
        assert.doesNotMatch(stdout, /FAIL {2}\[provider\]/)
    })
})
