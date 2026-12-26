import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { checkReadme } from './check-readme.mjs'

const scope = execFileSync(process.execPath, ['scripts/ci-scope.mjs', '--staged'], { encoding: 'utf8' }).trim()
if (scope === 'docs') {
    // A later worktree edit must not hide a broken README in the index.
    checkReadme(path => execFileSync('git', ['show', `:${path}`], { encoding: 'utf8' }))
}
else {
    execFileSync('pnpm', ['check'], { stdio: 'inherit' })
}
