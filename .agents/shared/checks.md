# Checks perform-task must run before committing

Shared by `.agents/skills/perform-task/SKILL.md`. Read `AGENTS.md`'s "Known baseline
issues" section first — lint and types are expected to be clean, so anything red is a
regression; `bun run build` is the one check with an environment-dependent baseline.

## Package manager

`bun.lock` is the committed lockfile and it is the **only** source of truth for versions.
CI uses `bun install --frozen-lockfile`, so local installs must be bun too — issue #36.

**Everything npm is refused by design — including `npx` and `npm run`, not just
`npm install`.** `package.json` carries
`devEngines.packageManager = { name: "bun", onFail: "error" }`, and npm evaluates it before
`install`, `ci`, `run` *and* its own runner, so `npm install`, `npm ci`, `npm run <script>`
and `npx <anything>` all abort with `EBADDEVENGINES`. This is deliberate, not an obstacle to
work around: with caret ranges and no committed `package-lock.json`, npm re-resolves to the
newest matching versions and your `node_modules` silently stops matching what CI and
production build from. Do not "fix" that with `--no-save` pins — the next npm command reverts
them. `npx --force` does downgrade the error to a warning and will run; that is the exact
door #36 came in through, so don't.

Install bun with `npm install -g bun` (an officially documented method). A global install is
not blocked by the guard, so the bootstrap works. Once installed, the
`package.json` scripts work as written — `dev`/`build`/`start`/`lint` all shell out to
**`bunx`**, and `build`'s `NODE_OPTIONS='…' bunx next build` prefix is POSIX-shell syntax;
bun's own shell handles it on Windows. CI is unaffected either way: there bun is already
installed and no workflow calls npm.

**The guard needs npm ≥ 10.9.0**, where `devEngines` was introduced (npm/cli 4d57928,
#7766). An older npm ignores the field silently and the version drift comes back with no
warning — `package.json` has **no `engines.npm`** to fall back on, so on such a machine check
the version by hand: `bunx next --version` must equal the `next` entry in `bun.lock`.

## 1. Install (only if needed)

```bash
bun install --frozen-lockfile
```

Skip if `node_modules` already matches `package.json`/`bun.lock`. Before making any claim
about build behaviour, confirm you are on the locked version — `bunx next --version` must
equal the `next` version in `bun.lock`.

In a fresh worktree the browser for the locked Playwright is usually missing too:

```bash
bunx playwright install chromium   # first run only; e2e fails with "Executable doesn't exist at..."
```

## 2. Lint + type-check

```bash
bun run lint
bunx tsc --noEmit
```

Both must be clean — the 9
`react-hooks/set-state-in-effect` errors and the 2 TS2345 in
`src/app/api/video-stream/route.ts` that used to be the baseline are gone (`8a922af` #12,
`4370e29` #11). A red run is your diff, not a known exception. The current baseline for both
is **0 errors**.

**One false red is known.** A `TS2307` raised inside `.next/dev/types/validator.ts` or
`.next/types/validator.ts` for a route file that no longer exists (seen with
`src/app/api/route.js` after #155) is a stale build artifact, not your diff: the validator
is generated from the route tree of the *last* build, so a checkout that was not rebuilt
after the route was deleted keeps importing it. Run `bun run build` and re-run
`bunx tsc --noEmit`; if the error disappears, it was never in the source. Do not "fix" it
by editing `.next` or `tsconfig.json`.

## 2a. Telegram plugin smoke (only when you touch the plugin)

```bash
bun run test:plugin-smoke
```

`bunx tsc --noEmit` does **not** cover `.opencode/plugins/*.js` (`tsconfig.json` matches
`**/*.ts(x)`), so for changes to the Telegram bridge plugin this script is the only check
that exercises the opencode v2 plugin API: event names, the `data` payload, peer-worktree
filtering, and the single-bot guard. It needs no `node_modules`, no network and no
credentials - it builds a throwaway fake bridge in the temp directory, so plain
`node scripts/telegram-autostart-smoke.mjs` works too. Run it whenever you touch
`.opencode/plugins/telegram-autostart.js` or `scripts/telegram-autostart-smoke.mjs`.

## 3. Build

```bash
bun run build
```

Needs no outbound network since A0.4: fonts are bundled in `src/app/fonts/` and loaded by
`next/font/local`, so the old Google Fonts fetch at build time is gone. If the build fails
in a sandbox, treat it as a code or environment defect - see the baseline note in
`AGENTS.md`.

## 4. Smoke test

```bash
bun run test:e2e        # or: bunx playwright test — NOT `npm run test:e2e`
```

**This works locally** — the single canonical baseline is **`82 passed`, ~1.1 min**
(2026-12-07, 27 specs in `tests/e2e/`). `playwright.config.ts` runs with **`retries: 2`**
against `baseURL: http://localhost:3100`; a retry reuses the warm dev server, so an
occasional cold-machine flake does not have to fail the run. The long-standing "don't
run it on Andrew's laptop" note was wrong twice over:

- `baseURL` was `http://127.0.0.1:3100`, and Next 16 refuses to serve dev resources
  (client chunks, HMR socket) to origins missing from `allowedDevOrigins`. The server
  answered HTML fine — so a screenshot looked healthy — but the page never hydrated and
  every card selector timed out. Fixed in `fb9a0f2` (#13): `localhost`.
- The first assertion failure came from Playwright's `expect.timeout` default of 5 s,
  which the config's `timeout` does *not* touch. Raised to 15 s.

**The flake is not fully gone.** On a cold machine the first run still fails now and then:
15 s is much better than 5 s but not always enough, and the underlying slowness of that
first run is still undiagnosed. `#13` is closed (root cause fixed; the CI decision is
recorded in `.github/workflows/ci.yml` and ADR-0003) and no longer tracks this: treat a step-4
flake as a known limitation to note, not as a number to raise again.

Two operational notes:

- **Never pass `PLAYWRIGHT_BASE_URL=http://127.0.0.1:...`** — it overrides `baseURL` and
  reinstates the bug above. Any other host is fine; omit the variable to get the default.
- **Don't start `next dev` by hand for this.** `playwright.config.ts`'s `webServer` boots
  `bunx next dev -p 3100` itself, and `reuseExistingServer` is on outside CI so it won't
  fight your dev server on 3000. Next 16 fails with `Another next dev server is already
  running` if the folder already has a live dev server, which kills the run before it
  starts. Cold start costs ~1 min of compile time, which is why `webServer.timeout` is
  120 s.

First run on a machine: `bunx playwright install chromium`. When a task changes
gallery, lightbox, or navigation behavior, extend `tests/e2e/gallery.smoke.spec.ts` (or add
a new spec under `tests/e2e/`) to cover it, rather than writing a one-off manual check that
leaves no regression coverage behind.

## 5. Visual check (UI-visible changes only)

For any change a user would actually see, take a screenshot and look at it —
`page.screenshot()` in a throwaway Playwright script, saved under `.agents-runs/<task-id>/`
(gitignored), is fine for this. "The build succeeded" and "the smoke test passed" are not
evidence the UI looks right; look at the pixels before calling the task done.

## Done means

Steps 2–3 pass (3 may fall back per above, with that fallback stated in the result); step 4
passes — and only a UI change additionally needs step 5 — or the task file records a
specific, honest blocker instead of a task marked done on a failing check. A change to
`.opencode/plugins/telegram-autostart.js` also means step 2a passes.

## Cleanup after a task

`git worktree remove` refuses to run while ignored artifacts (`.next`, `node_modules`) sit in
the worktree, and `git worktree prune` clears only the metadata — the directory survives and
later looks like a stray copy of the project. After removing a worktree, verify the path is
actually gone (`[ -e <path> ] || echo gone`); if it is still there, delete the directory
(`rm -rf <path>`). On 2026-11-18, on the old Windows checkout, nine empty `1pg_gall-<task>/`
folders with a leftover `.next` were found exactly this way.
