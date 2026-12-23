// Preloaded into scripts/probe/run.mjs by test/probe-providers.test.ts. Replaces
// fetch so the probe never touches the network. PROBE_STUB is JSON:
// { appStatus?: number, providers: { [host]: number | string } }, where a number
// is a response status and a string is the cause code of a failed fetch.
import process from 'node:process'
import { errorCases, redirectCases, roundTripPrompt } from '../../scripts/probe/cases.mjs'

const { appStatus, providers } = JSON.parse(process.env.PROBE_STUB)
const providerIds = ['chatgpt', 'claude', 'gemini', 'perplexity']
const byProvider = value => Object.fromEntries(providerIds.map(id => [id, value]))
const search = query => new URLSearchParams(query).toString()

// Retry delays are not under test here.
const realSetTimeout = globalThis.setTimeout
globalThis.setTimeout = (run, _ms, ...rest) => realSetTimeout(run, 0, ...rest)

function app(url) {
    if (appStatus) {
        return new Response(null, { status: appStatus })
    }
    if (url.pathname === '/api/models') {
        return Response.json({
            catalog: byProvider(['model']),
            capabilities: byProvider('text'),
            aliases: [{ id: 'latest' }, { id: 'latest-fast' }, { id: 'latest-reasoning' }],
        })
    }
    if (url.pathname !== '/api/prompt') {
        return new Response('PrefillPrompt')
    }
    const query = url.searchParams.toString()
    const failure = errorCases.find(testCase => search(testCase.query) === query)
    if (failure) {
        return Response.json({ data: { code: failure.code } }, { status: failure.status })
    }
    const location = redirectCases.find(testCase => search(testCase.query) === query)?.location
        ?? `https://claude.ai/new?${search({ q: roundTripPrompt })}`
    return new Response(null, { status: 307, headers: { location, 'cache-control': 'private, no-store' } })
}

globalThis.fetch = async (input) => {
    const url = new URL(input)
    if (url.hostname === 'app.test') {
        return app(url)
    }
    const outcome = providers[url.hostname]
    if (typeof outcome === 'number') {
        return new Response(null, { status: outcome })
    }
    throw new TypeError('fetch failed', { cause: Object.assign(new Error('stub'), { code: outcome ?? 'UNSTUBBED' }) })
}
