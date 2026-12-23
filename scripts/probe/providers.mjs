// Statuses that mean the provider understood the request and rejected our URL.
const brokenLinkStatuses = new Set([400, 404, 410, 414])
const botCheckStatuses = new Set([403, 429])
const attempts = 3
const retryDelayMs = 1_000

// "fetch failed" says nothing; the reason is on the innermost error.cause.
export function describeError(error) {
    if (!(error instanceof Error)) {
        return String(error)
    }
    let cause = error.cause
    while (cause?.cause) {
        cause = cause.cause
    }
    const reason = cause?.code || cause?.message
    return reason ? `${error.message} (${reason})` : error.message
}

// Throws when the link itself looks wrong. Returns { warn } when the provider
// could not be reached or would not answer us, which says nothing about our app.
export async function checkProvider(url, get, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
    // fetch reports a malformed URL like a network error, so reject it first.
    const { href } = new URL(url)
    let response
    for (let attempt = 1; !response; attempt++) {
        try {
            response = await get(href)
        }
        catch (error) {
            if (attempt === attempts) {
                return { warn: `unreachable after ${attempts} attempts: ${describeError(error)}` }
            }
            await wait(retryDelayMs * attempt)
        }
    }
    const { status } = response
    if (brokenLinkStatuses.has(status)) {
        throw new Error(`${url} returned ${status}`)
    }
    if (botCheckStatuses.has(status)) {
        return { warn: `${status} (bot check; reachability only, parameters unverified)` }
    }
    if (status === 408 || status >= 500) {
        return { warn: `${status} (provider unavailable)` }
    }
}
