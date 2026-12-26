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

function scope(args) {
    let range
    if (args.length === 1 && args[0] === '--staged')
        range = ['--cached']
    else if (args.length === 2 && args[0] === '--base' && /^[a-f0-9]{40}$/.test(args[1]))
        range = [args[1], 'HEAD']
    else return 'full'

    // A rename must expose the deleted path. Unknown modes, oversized or
    // incomplete diffs and missing history all require the full suite.
    const git = ['diff', '--no-relative', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none', '--no-renames']
    const diff = spawnSync('git', [...git, '--raw', '-z', ...range, '--'], { encoding: 'utf8', maxBuffer: 1024 * 1024, timeout: 30_000 })
    if (diff.error || diff.status !== 0 || !diff.stdout)
        return 'full'
    const fields = diff.stdout.split('\0')
    if (fields.pop() !== '' || fields.length % 2 !== 0)
        return 'full'
    for (let i = 0; i < fields.length; i += 2) {
        if (!/^:(?:100644|000000) (?:100644|000000) [0-9a-f]+ [0-9a-f]+ [AMD]$/.test(fields[i]))
            return 'full'
        if (!prose(fields[i + 1]))
            return 'full'
    }

    const check = spawnSync('git', [...git, '--check', ...range, '--'], { stdio: ['ignore', 2, 2], timeout: 30_000 })
    if (check.error || check.status !== 0)
        process.exit(1)
    return 'docs'
}

console.log(scope(process.argv.slice(2)))
