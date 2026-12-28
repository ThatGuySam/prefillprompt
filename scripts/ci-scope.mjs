// Offline CI selector. Use --staged for local hooks or --base SHA in CI.
import { spawnSync } from 'node:child_process'
import process from 'node:process'

function prose(path) {
    if (/[\r\n\uFFFD]/.test(path))
        return false
    // Published assets and installable instructions have product contracts.
    if (/(?:^|\/)(?:public|static|assets|fixtures|__fixtures__|skills)\/|(?:^|\/)SKILL\.md$/i.test(path))
        return false
    if (/\.(?:md|markdown)$/i.test(path))
        return true
    if (!/\.txt$/i.test(path) || !/^(?:docs\/|\.github\/|[^/]+$)/i.test(path))
        return false
    if (/requirements|constraints/i.test(path))
        return false
    return !/(?:^|\/)(?:robots|engineering|meson_options|meson\.options|CMakeLists)\.txt$/i.test(path)
}

// Read the exact blobs from the diff, including the index for --staged.
// A change inside a fenced example need not touch either delimiter.
function examples(oid) {
    if (/^0+$/.test(oid))
        return ''
    const blob = spawnSync('git', ['cat-file', 'blob', oid], { encoding: 'utf8', maxBuffer: 1024 * 1024, timeout: 30_000 })
    if (blob.error || blob.status !== 0 || blob.stdout.includes('\0') || blob.stdout.includes('\uFFFD'))
        return null

    const lines = []
    let fence
    for (const line of blob.stdout.split(/\r\n?|\n/)) {
        if (!fence) {
            const opener = line.match(/^\s*(`{3,}|~{3,})/)
            if (!opener) {
                // Nested fences can depend on surrounding list or quote markup.
                if (/`{3,}|~{3,}/.test(line))
                    return null
                if (/^(?: {4}| {0,3}\t)/.test(line))
                    lines.push(line)
                continue
            }
            fence = opener[1]
        }
        else if (line.trim().startsWith(fence) && /^(?:`+|~+)$/.test(line.trim())) {
            fence = undefined
        }
        lines.push(line)
    }
    return fence ? null : lines.join('\n')
}

function scope(args) {
    let range
    if (args.length === 1 && args[0] === '--staged')
        range = ['--cached']
    else if (args.length === 2 && args[0] === '--base' && /^[a-f0-9]{40}$/.test(args[1]))
        range = [`${args[1]}^{commit}`, 'HEAD']
    else return 'full'

    // A rename must expose the deleted path. Unknown modes, oversized or
    // incomplete diffs and missing history all require the full suite.
    const git = ['diff', '--no-relative', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none', '--no-renames']
    const diff = spawnSync('git', [...git, '--raw', '--no-abbrev', '-z', ...range, '--'], { encoding: 'utf8', maxBuffer: 1024 * 1024, timeout: 30_000 })
    if (diff.error || diff.status !== 0 || !diff.stdout)
        return 'full'
    const fields = diff.stdout.split('\0')
    if (fields.pop() !== '' || fields.length % 2 !== 0)
        return 'full'
    let changedExample = false
    for (let i = 0; i < fields.length; i += 2) {
        const entry = fields[i].match(/^:(?:100644|000000) (?:100644|000000) ([0-9a-f]+) ([0-9a-f]+) [AMD]$/)
        const path = fields[i + 1]
        if (!entry || !prose(path))
            return 'full'
        if (!changedExample && /\.(?:md|markdown)$/i.test(path)) {
            const before = examples(entry[1])
            changedExample = before === null || before !== examples(entry[2])
        }
    }

    const check = spawnSync('git', [...git, '--check', ...range, '--'], { stdio: ['ignore', 2, 2], timeout: 30_000 })
    if (check.error || check.status !== 0)
        process.exit(1)
    return changedExample ? 'full' : 'docs'
}

console.log(scope(process.argv.slice(2)))
