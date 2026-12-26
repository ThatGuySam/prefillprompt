import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { describe, it } from 'node:test'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const workflow = read('.github/workflows/ci.yml')
const steps = workflow.slice(workflow.indexOf('        steps:\n')).split(/\n {12}- /).slice(1)

function step(name: string): string {
    const found = steps.find(text => text.startsWith(`name: ${name}\n`))
    assert.ok(found, `CI must have a "${name}" step`)
    return found
}

// Runs the real shell from the workflow against a stand-in classifier.
function route(classifier: string) {
    const root = mkdtempSync(join(tmpdir(), 'ci-routing-'))
    try {
        const output = join(root, 'output')
        mkdirSync(join(root, 'scripts'))
        writeFileSync(join(root, 'scripts/ci-scope.mjs'), classifier)
        writeFileSync(output, '')
        const script = step('Choose check scope').split('run: |\n')[1]
        const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
            cwd: root,
            encoding: 'utf8',
            env: { ...process.env, BASE: 'base sha', GITHUB_OUTPUT: output },
        })
        return { status: result.status, output: readFileSync(output, 'utf8') }
    }
    finally {
        rmSync(root, { recursive: true, force: true })
    }
}

describe('ci check routing', () => {
    it('passes a recognized scope to later steps', () => {
        for (const scope of ['docs', 'full'])
            assert.deepEqual(route(`console.log('${scope}')`), { status: 0, output: `scope=${scope}\n` })
    })

    it('passes the base as one argument', () => {
        const classifier = `console.log(process.argv[2] === '--base' && process.argv[3] === 'base sha' ? 'docs' : 'full')`
        assert.equal(route(classifier).output, 'scope=docs\n')
    })

    it('fails the job when the classifier fails or prints anything else', () => {
        for (const classifier of [
            `console.log('docs'); process.exit(1)`,
            `console.log('')`,
            `console.log('docs\\nfull')`,
            `throw new Error('broken')`,
        ]) {
            const result = route(classifier)
            assert.notEqual(result.status, 0, classifier)
            assert.equal(result.output, '', classifier)
        }
    })

    it('always starts the check job with the history the classifier needs', () => {
        assert.match(workflow, /\n {4}check:\n/)
        assert.doesNotMatch(workflow, /paths(?:-ignore)?:|\n {8}if:|continue-on-error/)
        assert.match(step('Check out repository'), /fetch-depth: 0/)
        assert.match(
            step('Choose check scope'),
            /BASE: \$\{\{ github\.event\.pull_request\.base\.sha \|\| github\.event\.before \}\}/,
        )
    })

    it('skips full checks only for the docs scope', () => {
        for (const name of ['Enable pnpm', 'Restore pnpm cache', 'Install dependencies', 'Run launch checks'])
            assert.match(step(name), /\n\s+if: steps\.scope\.outputs\.scope != 'docs'\n/)

        const contract = step('Check documented runtime contract')
        assert.match(contract, /\n\s+if: steps\.scope\.outputs\.scope == 'docs'\n/)
        assert.match(contract, /run: node scripts\/check-readme\.mjs/)
        assert.doesNotMatch(step('Set up Node'), /\n\s+cache:/)
        assert.match(step('Set up Node'), /package-manager-cache: false/)
        assert.match(step('Restore pnpm cache'), /\n\s+cache: pnpm/)
    })

    it('keeps the docs contract test free of installed packages', () => {
        const imports = [...read('scripts/check-readme.mjs').matchAll(/from '([^']+)'/g)]
        assert.ok(imports.length > 0)
        for (const [, source] of imports)
            assert.match(source, /^node:/)
    })

    it('never lets one main push cancel the check of another', () => {
        for (const file of [workflow, read('.github/workflows/guardrails.yml')]) {
            assert.match(
                file,
                /group: (?:ci|guardrails)-\$\{\{ github\.event_name == 'pull_request' && github\.ref \|\| github\.run_id \}\}/,
            )
        }
    })

    it('leaves guardrails and scheduled jobs unrouted', () => {
        for (const name of ['guardrails', 'probe', 'update-model-catalog'])
            assert.doesNotMatch(read(`.github/workflows/${name}.yml`), /ci-scope/)
    })
})

describe('staged checks in a clean checkout without dependencies', () => {
    it('checks indexed prose, keeps public assets and mixed changes on the full path', () => {
        const root = mkdtempSync(join(tmpdir(), 'ci-index-'))
        const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
        const run = (command: string, ...args: string[]) => spawnSync(command, args, {
            cwd: root,
            encoding: 'utf8',
            env: { ...env, PATH: `${root}:${env.PATH}`, GIT_CONFIG_GLOBAL: '/dev/null' },
        })
        const git = (...args: string[]) => {
            const result = run('git', ...args)
            assert.equal(result.status, 0, result.stderr)
            return result.stdout.trim()
        }
        const commit = () => git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'fixture')
        const scope = (base: string) => run(process.execPath, 'scripts/ci-scope.mjs', '--base', base)
        const check = () => run(process.execPath, 'scripts/check-staged.mjs')
        try {
            mkdirSync(join(root, 'scripts'))
            mkdirSync(join(root, 'public'))
            for (const path of ['README.md', '.node-version', 'package.json', 'scripts/ci-scope.mjs', 'scripts/check-staged.mjs', 'scripts/check-readme.mjs'])
                writeFileSync(join(root, path), read(path))
            writeFileSync(join(root, 'pnpm'), '#!/bin/sh\ntest "$1" = check && exit 17\n', { mode: 0o755 })
            git('init', '-q')
            git('add', 'README.md', '.node-version', 'package.json', 'scripts')
            commit()
            const base = git('rev-parse', 'HEAD')
            const readme = join(root, 'README.md')
            writeFileSync(readme, 'Missing runtime contract\n')
            git('add', 'README.md')
            writeFileSync(readme, `${read('README.md')}\nUpdated.\n`)
            assert.notEqual(check().status, 0)
            git('add', 'README.md')
            writeFileSync(readme, 'Missing runtime contract\n')
            assert.equal(check().status, 0)
            assert.notEqual(run(process.execPath, 'scripts/check-readme.mjs').status, 0)
            symlinkSync('scripts/check-readme.mjs', join(root, 'link.mjs'))
            assert.notEqual(run(process.execPath, 'link.mjs').status, 0)
            commit()
            assert.equal(scope(base).stdout.trim(), 'docs')
            assert.equal(scope('0'.repeat(40)).stdout.trim(), 'full')
            writeFileSync(readme, 'Trailing whitespace  \n')
            git('add', 'README.md')
            commit()
            assert.equal(scope(base).status, 1)
            writeFileSync(join(root, 'public/robots.txt'), 'User-agent: *\n')
            git('add', 'public/robots.txt')
            assert.match(check().stderr, /pnpm check/)
            commit()
            assert.equal(scope(base).stdout.trim(), 'full')
        }
        finally {
            rmSync(root, { recursive: true, force: true })
        }
    })
})
