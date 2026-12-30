# Critical and high dependency alerts, 30 December 2026

Status: triage done, no dependency changed. Next step: run the update below in a session that can install and build.

## Result

- The alert file holds 255 open alerts: 7 critical, 121 high, 96 medium, 31 low. They point at `pnpm-lock.yaml` and `package.json`, so a few advisories appear twice.
- **None of the 7 critical alerts is in the Worker bundle.** They sit in build, dev or test tooling.
- Of the 121 high alerts, 13 are in packages the Worker contains: `nuxt`, `h3`, `devalue`, `defu` and `@vue/server-renderer`. No reachable path was found for any of the 13.
- GitHub labels most of these "runtime" because `nuxt` is listed under `dependencies`. That label does not mean the code ships.
- The plan targets all 128 critical and high alerts while staying on Nuxt 3. The last group, 26 alerts, needs major-version overrides that may have to be dropped.

## Evidence and limits

- Source state: commit `8ed821a`. Resolved versions and parents come from its lockfile. Allowed ranges come from the installed `package.json` files.
- What ships: package paths in the source maps of the local `.output/server` build of 28 December, 17:58 local time. No commit has touched `src`, `public`, `nuxt.config.ts` or the dependency files since then.
- Reachability comes from reading code. Nothing was exploited or run, and the deployed Worker was not inspected.
- Registry and web lookups were refused in this session. Release dates, the new Nuxt 3.21 dependency tree and the current Wrangler pins are therefore **unknown**. The commands check them.
- "Fixed in" is the highest version needed to clear every critical and high alert for that package, taken from the alert file.

## In the production Worker

| Package | Alerts (all high) | Fixed in | Reachable? |
| --- | --- | --- | --- |
| `nuxt` 3.17.6 | 159, 162, 163 | 3.21.10 | No. These need the server island endpoint. The app has no server components, and the built route `/__nuxt_island/**` is an empty handler. |
| `nuxt` 3.17.6 | 125 | 3.21.7 | No. It bypasses middleware set in route rules, and this app sets none. See the related note below. |
| `h3` 1.15.3 | 41 | 1.15.5 | No path found. It concerns request body parsing. Neither API route reads a body. |
| `h3` 1.15.3 | 84 | 1.15.6 | No. The app sends no event streams, and `createEventStream` is absent from the build. |
| `devalue` 5.1.1 | 26, 42, 201 | 5.9.3 | No. These need hostile text passed to the parser. Nuxt parses only the payload of its own page, in the browser. |
| `devalue` 5.1.1 | 198, 244 | 5.9.3 | No. The app puts no shared memory in the payload, and `uneval` runs only on the site's own config. |
| `defu` 6.1.4 | 99 | 6.1.5 | No. The Worker merges route rules fixed at build time, not visitor input. |
| `@vue/server-renderer` 3.5.17 | 250 | 3.5.42 | No. It needs attacker-chosen attribute names. The templates use fixed names. |

Related medium alerts 235 and 261 have no Nuxt 3 fix listed. They say header route rules are skipped when the path's letter case differs. `/open` relies on such a rule for `no-store`, `noindex` and `no-referrer`. The page also sets the last two as meta tags, but `no-store` has no backup. Test `/OPEN` on a preview. If the header is missing, set it in server middleware as separate work.

## Build, dev and test tooling only

| Package | Critical | High | Fixed in | Where it comes from, and whether it is reachable |
| --- | --- | --- | --- | --- |
| `vite` 6.3.5 | 311 | 102, 257 | 6.4.6 | Dev server. Reachable only while `pnpm dev` runs. 311 needs the server exposed to the network, so do not use `--host` before updating. 257 is Windows only. |
| `@nuxt/devtools` 2.6.2 | 160 | | 3.3.1 | Not loaded. `devtools.enabled` is `false`. |
| `simple-git` 3.28.0 | 75, 255 | 107, 110, 253, 254 | 4.0.1 | DevTools only, not loaded. |
| `shell-quote` 1.8.3 | 122 | 140 | 1.9.0 | DevTools only, through `launch-editor`. Not loaded. |
| `launch-editor` 2.10.0 | | 204 | 2.14.2 | DevTools only. Windows issue. |
| `cross-spawn` 7.0.6 | 317 | 289, 303 | 7.1.1 | ESLint and `execa`. Windows only. CI is Linux. |
| `tar` 7.4.3 | 143 | 43, 45, 48, 53, 74, 76, 141, 150, 284, 292 to 301, 304, 305, 306 | 8.0.2 | `@vercel/nft` through `node-pre-gyp`, which uses it to pack or install native binaries. The Cloudflare build does neither. |
| `toml` 3.0.0 | | 176, 177, 208, 209, 210, 225 | 5.0.1 | Netlify tooling, not loaded for the Cloudflare preset. |
| `extract-zip` 2.0.1 | | 170, 184 | none listed | Netlify tooling, not loaded. |
| `@fastify/busboy` 3.1.1 | | 247, 248 | 3.2.1 | Netlify tooling, not loaded. |
| `zod` 3.25.75 | | 213 | 4.6.6 | Netlify tooling, not loaded. |
| `tmp` 0.2.3 | | 119 | 0.2.6 | Netlify tooling, not loaded. |
| `lodash-es` 4.17.21 | | 97 | 4.18.0 | Netlify tooling, not loaded. |
| `node-forge` 1.3.1 | | 36, 38, 91, 92, 93, 94, 224, 226, 227, 266, 267, 268, 271, 286, 326 | 1.4.6 | `listhen`, the local dev listener. Certificates matter only for HTTPS dev, which this repo does not use. |
| `undici` 7.28.0 | | 154, 189, 211, 217, 218, 220 | 7.30.1 | `miniflare`, used by `pnpm preview`. Local only. |
| `ws` 8.18.3, 8.21.0 | | 130, 291 | 8.23.0 | DevTools (8.18.3, not loaded) and `miniflare` (8.21.0, local only). |
| `sharp` 0.35.2 | | 186, 256 | 0.35.5 | `miniflare` image emulation. The app does not use it. |
| `brace-expansion` 2.0.2, 5.0.8 | | 147, 152, 158, 164, 236, 237, 238, 239 | 2.1.6, 5.0.11 | Glob patterns in lint and build tools. Patterns come from this repo. |
| `minimatch` 5.1.6, 9.0.5 | | 59, 60, 66, 67, 68, 69 | 5.1.8, 9.0.7 | Same. |
| `picomatch` 2.3.1, 4.0.2 | | 88, 100 | 2.3.2, 4.0.4 | Same. |
| `glob` 10.4.5 | | 35 | 10.5.0 | The flaw is in its command-line tool, which no script calls. |
| `nanoid` 3.3.11, 5.1.5 | | 167, 168, 169, 173, 175, 178 | 3.3.18, 5.1.16 | PostCSS (3.x) and DevTools (5.x). No outside input sets the size. |
| `postcss` 8.5.6 | | 148, 149 | 8.5.18 | Processes this repo's CSS at build time. |
| `svgo` 3.3.2 | | 73, 138, 183 | 3.3.5 | CSS minifier. Processes this repo's files. |
| `domutils` 3.2.2 | | 315, 321 | 4.1.0 | `svgo` through `css-select`. Same input. |
| `rollup` 4.44.2 | | 64 | 4.59.0 | Bundler. Inputs are this repo and its dependencies. |
| `serialize-javascript` 6.0.2 | | 72 | 7.0.3 | Passes minifier options inside the build. |
| `source-map-js` 1.2.1 | | 251 | 1.2.2 | Reads source maps at build time. |
| `browserslist` 4.25.1 | | 179, 180 | 4.28.7 | Reads the repo's browser targets at build time. |
| `flatted` 3.3.3 | | 82, 87 | 3.4.2 | ESLint cache file. |
| `lodash` 4.17.21 | | 104 | 4.18.0 | `archiver`. Its template function is not used here. |

## Smallest update set

| Change | Critical | High | Total |
| --- | --- | --- | --- |
| A. Update `nuxt` to 3.21.10 or later 3.x, and `vue` to 3.5.42 or later 3.x | 0 | 5 | 5 |
| B. Drop two packages this app never loads: `@nuxt/devtools` and Nitro's `@netlify/functions` | 4 | 23 | 27 |
| C. Refresh indirect packages inside ranges their parents already allow | 2 | 59 | 61 |
| D. Update `wrangler` within version 4 | 0 | 9 | 9 |
| E. Force three major versions: `tar` 8, `domutils` 4, `serialize-javascript` 7 | 1 | 25 | 26 |
| Total | 7 | 121 | 128 |

These are expected counts. D depends on what the newest eligible Wrangler pins. C and the final tree depend on what Nuxt 3.21 requires. New versions may carry alerts of their own, so the audit in step 6 decides.

Dropping DevTools also removes the option to turn it on without undoing the override. Dropping the Netlify package matters only if the site moves to Netlify.

## Commands, in order

Run them one at a time from the repo root on a clean `main`. The machine rules send installs, builds and tests through `mq2 submit --class CLASS -- COMMAND`. Take the class from the queue guide.

**1. Prepare.** Use Node 22.24.0 from `.node-version`, with `pnpm` available through Corepack.
- `git status --short` must print nothing.
- `git pull --ff-only`
- `corepack enable`

**2. Make the seven-day rule enforceable.** The pinned pnpm 10.12.4 has no release-age setting. From memory, pnpm added `minimumReleaseAge` in 10.16, so confirm that in the pnpm docs first. The unit is minutes, and 10080 is seven days.
- `npm view pnpm@10.16.1 version`
- `npm pkg set packageManager=pnpm@10.16.1`
- `printf '\nminimumReleaseAge: 10080\n' >> pnpm-workspace.yaml`
- `pnpm --version` must print 10.16.1.
- `npm view nuxt time --json | grep '"3.21.10"'` must show a date at least seven days old. Repeat for `vue` 3.5.42.

If an install reports that no version is old enough, wait. Do not lower the setting.

**3. Drop the unused packages (B).**
- `printf "\noverrides:\n  'nuxt>@nuxt/devtools': '-'\n  'nitropack>@netlify/functions': '-'\n" >> pnpm-workspace.yaml`

**4. Update the direct packages (A and D).**
- `pnpm add nuxt@^3.21.10 vue@^3.5.42`
- `pnpm add -D wrangler@^4`

**5. Refresh the indirect packages (C).**
- `pnpm update --depth Infinity h3 defu devalue vite rollup postcss nanoid source-map-js svgo browserslist picomatch minimatch brace-expansion glob cross-spawn node-forge flatted lodash tar`
- `git diff --stat` should list only `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml`. If step 5 adds these packages to `package.json`, undo that part.

**6. Check, in this order. Stop at the first failure.**
- `pnpm install --frozen-lockfile`
- `pnpm why @nuxt/devtools @netlify/functions extract-zip toml` should find nothing.
- `pnpm audit --audit-level high` should leave only group E, plus any Wrangler pins that lag.
- `pnpm check` runs lint, types, tests and the Cloudflare build.
- `grep -o '/__nuxt_island/[^}]*}' .output/server/chunks/nitro/nitro.mjs` should still show an empty handler.
- `pnpm preview`, then in a second terminal `pnpm probe --base http://localhost:8787`. Use the port the preview prints. Stop the preview afterwards.
- Open `/`, `/open?q=test` and `/handoff?q=test` on the preview. Check for console errors and hydration warnings.

**7. Commit the first part.** Stage only the three files, then run `pnpm check:staged`.
- `mq2 commit -m "fix(deps): clear critical and high alerts within Nuxt 3" -- package.json pnpm-workspace.yaml pnpm-lock.yaml`

**8. Try the major overrides (E) as a second commit.** Add these three lines under `overrides:` in `pnpm-workspace.yaml`, indented two spaces: `tar: ^8.0.2`, `domutils: ^4.1.0`, `serialize-javascript: ^7.0.3`.
- `pnpm install --no-frozen-lockfile`
- Repeat every check in step 6. The audit should now be clear.
- If the build fails, remove the line that caused it and keep the others. Without the `tar` override, step 5 still clears its critical alert and 9 of its 22 high alerts, if it reached 7.5.24.

**9. After the push.** Confirm the CI and Guardrails runs pass, then list what remains.
- `gh api --paginate 'repos/ThatGuySam/prefillprompt/dependabot/alerts?state=open&per_page=100' --jq '.[] | select(.security_advisory.severity == "critical" or .security_advisory.severity == "high") | [.number, .dependency.package.name] | @tsv'`

A push does not deploy. The production Worker keeps the old packages until Sam approves a rollout under `PROJECT.md`.

**Undo before committing:** `git restore package.json pnpm-workspace.yaml pnpm-lock.yaml`, then `pnpm install --frozen-lockfile`.

## Checkpoint

- Goal: clear the most critical and high alerts without a major framework migration.
- Changed paths: this note only.
- Remaining risk: Nuxt moves four minor versions, so its build output and dependency tree need the full check. The pnpm commands above have not been run.
- Decision: recommend steps 1 to 7 as one change and step 8 as a separate one.
