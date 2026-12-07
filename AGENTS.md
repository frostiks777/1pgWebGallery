<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Photo Gallery — project guide for AI agents

Single-maintainer project (Andrew). Read this completely before touching code.

## What this is

Self-hosted single-page photo gallery. Photos come from WebDAV (Nextcloud/ownCloud/Yandex.Disk/Box);
with no `WEBDAV_*` env set it serves the bundled demo photos in `public/demo-photos/`. That demo mode
is the default for this checkout and the mode the smoke tests run in. Six visible collage layouts
(Masonry, Honeycomb, Minimal, Album, Justified, Editorial — Bento and Wave are hidden from the
switcher but their components remain), a lightbox, hide/delete/cover/panorama management, optional
password gate. Production is a single Ubuntu box at https://ap-p-g.duckdns.org/ — no staging.

Next.js 16 (App Router, Turbopack) + React 19 + Tailwind 4, `webdav` client, `sharp`, Radix/shadcn
in `src/components/ui/`, framer-motion, lucide. There is **no unit-test framework** — only
Playwright e2e smoke tests.

## Commands (verified 2026-12-02)

**bun is required.** Install it with `npm install -g bun` (an officially documented method).

```bash
bun run dev                  # dev server on :3000
bun run build                # production build
bun run lint                 # ESLint
bun run test:e2e             # Playwright e2e; unified baseline in .agents/shared/checks.md
bunx tsc --noEmit            # no script for this one
```

`dev`, `build`, `start` and `lint` in `package.json` shell out to **`bunx`**; `test:e2e` runs
`playwright test` and `test:plugin-smoke` runs plain `node`, still through `bun run <script>`.
`build`'s `NODE_OPTIONS='…'` prefix is POSIX-shell syntax — bun's own shell handles it on Windows,
verified.

**Everything npm is refused, including `npx` and `npm run`** — not just `npm install`.
`devEngines` is evaluated before `install`, `ci`, `run`, and npm's runner (`npx`) validates it
too, so `npx eslint .` aborts with `EBADDEVENGINES`. That is the intended state, not a broken
checkout. `npx --force` downgrades the error to a warning and does work — do not use it as a
workaround; it is the exact door #36 came in through.

`bun.lock` is the committed lockfile, it is the **only** source of truth for versions, and CI
uses `bun install --frozen-lockfile` — so install locally with `bun install --frozen-lockfile`.
Issue #36: caret ranges + no committed `package-lock.json` meant npm silently installed a
different tree than CI and prod — a "green" local build then measured the wrong Next, and a
Playwright minor bump demanded a browser build that was not in the local cache.

Corollary for this file: **before asserting anything about build behaviour, check
`bunx next --version` against `bun.lock`.** A claim measured on a drifted tree is worthless.

### Checks every change goes through

Ordered gate: **lint → typecheck → build → e2e**, details in `.agents/shared/checks.md`.

- `bun run lint` — must not report a *new* error (baseline below).
- `bun run build` — **no outbound network needed since A0.4**: fonts are bundled in
  `src/app/fonts/` and loaded by `next/font/local`, so the old Google Fonts fetch (and its
  build-time HTTPS requirement) is gone. If the build fails in a sandbox, it is a code or
  environment defect, not a missing font download. Do **not** add `"browserslist"` (especially
  dynamic queries like `last 2 Safari versions`) to `package.json`: Next.js 16.1.3 already defaults
  to `MODERN_BROWSERSLIST_TARGET` (`chrome 111`, `edge 111`, `firefox 111`, `safari 16.4`), while
  `last 2 Safari versions` resolves to `safari 26.x`, which makes Turbopack/SWC fall back to ES5
  and miscompile `??` into an undeclared `_ref` (`a933d36`). "Dynamic filesystem access causes tracing of the whole project" warnings do **not** occur on the version CI and prod build from (Next 16.1.3, per `bun.lock`) — the "11 baseline warnings" these docs used to list were an artifact of `npm` resolving a different Next (#36). On a newer Next inside the `^16.1.1` range they do appear; then annotate the `fs.*Sync` call with `/*turbopackIgnore: true*/` **on its argument** rather than letting tracing balloon the bundle. Note the flip side: an annotated path stops being swept into the bundle for free, so anything the app must ship at runtime (e.g. `public/logo.svg`) has to be named in `outputFileTracingIncludes` in `next.config.ts`.
- `bun run test:e2e` — **работает локально**: канонический baseline — **82 passed, ~1.1 мин**
  (2026-12-07, 27 спек в `tests/e2e/`); единственный источник числа — `.agents/shared/checks.md`
  (шаг 4). Playwright: `retries: 2`, `baseURL: http://localhost:3100`. Прежний провал «таймаут
  30 с, а приложение живое» был не в тестах, а в `playwright.config.ts`: `baseURL` был
  `http://127.0.0.1:3100`, а Next 16 не пускает dev-ресурсы (клиентские чанки, HMR-сокет) с
  origin, которого нет в `allowedDevOrigins`. HTML отдавался, JS не грузился — селекторы карточек
  упирались в таймаут; `localhost` плюс `expect.timeout: 15_000` это чинят (параметр `timeout`
  ограничивает тест, а ассерты живут по своему дефолту в 5 с). **Флак при этом закрыт не
  полностью:** на холодной машине первый прогон всё ещё изредка падает — первопричина
  медленного старта не разобрана; `retries: 2` переиспользует тёплый dev-сервер, но это не
  гарантия. #13 закрыт (корневая причина устранена, решение по CI зафиксировано), остаток —
  известное ограничение, см. `.agents/shared/checks.md`. Не лечи его ещё одним увеличением
  таймаута.
  `playwright.config.ts` boots its own `bunx next dev -p 3100` (`reuseExistingServer` вне
  CI, так что он не мешает твоему dev-серверу на 3000); другой адрес — через
  `PLAYWRIGHT_BASE_URL`, но **не** `127.0.0.1` — это вернёт тот же баг. НЕ поднимай
  `next dev` ради проверки: Next 16 падает с `Another next dev server is already running`,
  если в папке уже есть живой dev-сервер, и `test:e2e` не стартует. Подробности —
  `.agents/shared/checks.md` шаг 4. **Extend `tests/e2e/` rather than hand-rolling a
  check** for anything gallery/lightbox/navigation shaped.
- `eslint.config.mjs` turns off a very large set of rules (`exhaustive-deps`, `no-img-element`,
  all the `@typescript-eslint/*` strictness ones, `no-console`…). A clean lint run is a weak signal
  here — don't treat it as proof the change is correct.
- `next dev` **rewrites `next-env.d.ts`** (swaps `.next/types/routes.d.ts` for `.next/dev/types/…`
  and adds a `root-params` import). That churn is not part of your change; don't commit it.

## Layout & data flow

- `src/app/page.tsx` — the entire gallery page: folder/photo state, every fetch, layout switching.
- `src/components/gallery/` — six visible layouts (`masonry`, `honeycomb`, `minimalism` — chip
  "Minimal", `album`, `justified`, `editorial`; `LAYOUT_CHIPS` in `GalleryChrome.tsx`), plus
  `PhotoCard.tsx`, `Lightbox.tsx`, `GalleryChrome.tsx`, `types.ts` (`Photo` carries an optional
  `videoPath`), barrel `index.ts`. Bento and Wave are hidden from the switcher but their components
  and dynamic imports are kept; the default layout is `justified` — `createStoredStore` falls
  back to it when `localStorage` is empty or invalid and uses it for the server snapshot
  (`server: 'justified'` in `src/app/page.tsx`); `VALID_OBSIDIAN_MODES` only validates a
  stored value.
- `src/app/api/*/route.ts` — 16 routes: `photos`, `folders`, `images` (+ `images/generate` for the
  batch thumbnail job), `photos/delete`, `hidden`, `panoramas`, `covers`, `focus` (per-photo crop
  focus derived from a thumbnail), `auth`, `auth/totp`, `auth/passkey`, `health` (public WebDAV
  probe), `webdav/test`, `video-stream`, `video-transcode` (nightly HEVC→H.264 batch).
- `src/lib/` — `webdav.ts` (client + listing), `videoExt.ts`, `ffmpeg.ts`, `auth.ts`, `dir-meta.ts`,
  `focus.ts`, `transcodePaths.ts`.
- `src/proxy.ts` — **not** `middleware.ts`; Next.js 16 renamed the file and the export. It
  rate-limits `/api/:path*` (in-memory, env `API_RATE_LIMIT`/`API_RATE_WINDOW`, plus a tighter
  `API_AUTH_RATE_LIMIT` on `POST /api/auth`) and enforces the optional `API_SECRET_TOKEN` bearer
  token. Exceptions: **GET `/api/images` is exempt from the rate limit** (one page pulls dozens of
  thumbnails; POST `/api/images/generate` is still limited), and **`/api/health` is public — no
  bearer token required**, though the rate limit does apply to it. A new API route inherits the
  rate limit and the token check automatically unless explicitly exempted.
- `Obsidian_Theme/` — standalone design-mockup HTML/JSX, never imported or compiled, excluded from
  eslint. A visual reference only; don't wire it into the app.

### `.data/`: owner state vs derived caches

`CACHE_DIR` defaults to `<cwd>/.data`. It mixes two things that must not be treated alike:

- **Owner state** — `.data/dir-meta/<sanitized-dir>.json`: hidden photos, panorama marks and up to
  3 covers per folder (`src/lib/dir-meta.ts`). This is the user's own settings; wiping it silently
  resets the gallery.
- **Derived caches** — `focus/` (per-photo crop points, `src/lib/focus.ts`), `transcoded/` (cached
  HEVC→H.264 copies, `src/lib/transcodePaths.ts`), the flat `*.webp` thumbnails directly in `.data`
  (`src/lib/localThumbCache.ts`), and the 30 s `listing/` folder cache. These are reproducible and
  can be regenerated.

The whole directory is gitignored, and on the server it lives *outside* `release/` precisely so
`rsync --delete` can't destroy the owner state.

### Videos

- Playback/preview is **native `<video>` streaming** through `src/app/api/video-stream/route.ts`
  (true byte-range proxy in WebDAV mode, 307 to the static file in demo mode). ffmpeg is not
  involved in playback. An earlier ffmpeg-generated WebP "trailer" approach was deliberately deleted
  — don't reintroduce it.
- ffmpeg is used for **two** things: extracting a poster frame (`src/lib/ffmpeg.ts`, always from the
  first keyframe — `POSTER_AT_SECONDS = 0`) and the **offline nightly HEVC→H.264 batch**
  (`/api/video-transcode`). ffmpeg/ffprobe are optional: if missing, video posters silently degrade
  to a placeholder and the app logs a loud warning; the nightly batch needs them installed.
- `withFfmpegSlot` is a single **server-wide serialization queue** because the prod box has 1 CPU
  core. Any new ffmpeg work must go through it, or that guarantee breaks.
- HEVC → H.264 is an **offline nightly batch**, not an on-request transcode: 4K Main10 takes
  minutes per clip on one core (measured: 438 s for a 13 s clip), so a viewer would wait. On-demand
  transcoding was measured and rejected in #184 (NOT_PLANNED on 2026-12-02: the owner installed a
  system HEVC codec in the browser; guests without it get the download link).
  `src/app/api/video-transcode/route.ts` writes results under `.data/transcoded`, and
  `/api/video-stream` serves the cached copy transparently. The job does not schedule itself —
  a systemd timer or cron posts to the route (`DEPLOYMENT.md`); it is a route rather than a
  standalone script because the standalone build keeps `webdav` inside the server bundle.
- A photo gains `videoPath` when a same-stem video sits next to it (e.g. `IMG_1.jpg` + `IMG_1.mp4`).
  A video with no companion photo is listed as a photo whose "image" is the extracted poster,
  capped by `VIDEO_PREVIEW_MAX_MB` (default 300).

## Conventions an agent would otherwise miss

- **All user-facing strings are Russian** — `aria-label`s, tooltips, sort options, `window.confirm`
  prompts. Keep new UI text in Russian; the e2e specs select on it (`getByLabel('Закрыть')`).
- Card/element classes and CSS variables are `obs-`-prefixed (`.obs-photo-card`, `--obs-muted`) —
  the Playwright specs depend on that class name.
- `.env.example` lists all **19** environment variables the app reads, including
  `WEBDAV_LOGON_PASSWORD`, `AUTH_RP_ID`/`AUTH_ORIGIN` (optional WebAuthn overrides; empty →
  derived from the request Host), `API_SECRET_TOKEN`, `API_RATE_LIMIT`, `API_AUTH_RATE_LIMIT`
  (default 10, the separate per-IP throttle for `POST /api/auth` in `src/proxy.ts`), `API_RATE_WINDOW`,
  `API_RATE_MAP_MAX`, `WEBDAV_COLOCATED_CACHE`, `COLOCATED_THUMBS_DIR`, `CACHE_DIR`,
  `VIDEO_PREVIEW_MAX_MB`, and the three timeout vars.
- `telegram-bot/` is a **personal, mostly-local** helper (bot bridge for approvals/notifications, zero
  deps, own `package.json`). Its scripts and `README.md` are tracked; **its state is gitignored** —
  `.env` (real bot token), `inbox.jsonl`/`outbox.jsonl`/`decisions.jsonl` (the maintainer's chat id,
  his messages, and git status of unrelated private projects) and the `.bot.pid`/`.bot.lock` runtime
  artifacts. Never `git add -A` here and never let the token reach a commit. The plugin at
  `.opencode/plugins/telegram-autostart.js` (also tracked) autostarts `bot.mjs` as a singleton —
  it must stay one process, since a second poller on the same token makes Telegram answer 409 and
  splits the update stream between them — and reports `session.execution.succeeded`
  / `.interrupted` ("Агент закончил") and `session.execution.failed` ("Ошибка сессии").
  События v2 несут полезную нагрузку в `data`, а не в v1-`properties`, и у `session.execution.*`
  нет поля `location` — только `sessionID`; поэтому чужие worktree отсекаются через
  `ctx.session.get({sessionID}).location.directory` с кэшем (механизм появился в #50,
  в #42 был только фильтр по `event.location`, который на v2 ничего не отсекал). Первый
  резолв каждой сессии логируется, поэтому изменение формы location видно в логе.
- `.claude/rules/security.md` and `.cursor/rules/00-security.mdc` are generic corporate-DLP
  boilerplate copied from a template, not project policy. `.devcontainer/` likewise references a
  `pre-commit` install that has no config in this repo — there are no git hooks to satisfy.

### Комментарии в коде

Комментарий объясняет **почему**, а не **что**. Строка `// создаём массив` пересказывает код и
тратит внимание читателя; ценность несут причина решения и внешнее ограничение — баг во внешнем
API, лимит провайдера, требование бизнеса, сознательно выбранный «простой» вариант. Такой
комментарий переживает границу сессии (контекст агента между запусками не сохраняется) и
останавливает «улучшения»: exponential backoff вместо фиксированной задержки, batch покрупнее,
«лишняя» проверка, parallel вместо sequential.

- Пиши и проси комментарии формулировкой **«причины решений и ограничения, влияющие на
  реализацию»** — просьба «добавь комментарии» по умолчанию даёт пересказ кода.
- Сгенерированный комментарий — **черновик**: он может приписать коду мотивы, которых не было, а
  неверный комментарий хуже отсутствующего. Сверяй с `git log`/`blame` и тестами, не додумывай.
- Причина не излагается в 1–2 предложениях — это сигнал упростить код, а не писать эссе.
- Язык кода и комментариев — английский (весь `src/`); русский живёт в UI-строках.
- Чужой «почему»-комментарий при правке соседнего кода сохраняй: это реконструкция причины, а не
  мусор. Устаревший — поправь по факту, осознанно.

Приёмы, формулировки и существующие «почему» этого репозитория — `docs/agents/code-comments.md`.

## Deployment

`git push` to `main` → `.github/workflows/deploy.yml` builds the standalone bundle on GitHub's
runners and rsyncs it (`--delete`) to the `DEPLOY_PATH` secret, then restarts the `photo-gallery`
systemd unit. Lint there is blocking, same as `ci.yml` (ADR-0003). The **server never runs `next build`** — that was
the cause of repeated OOM kills on its ~800MB RAM. `DEPLOY_PATH` must be a dedicated release dir
that owns nothing durable: `.env.local` (a symlink back to the real file) and `.data` must stay
outside it. One-time server setup: `DEPLOYMENT.md` §10.

An AI session cannot reach that server; the loop below ends at "committed to git", and CI or Andrew
gets it live from there.

## AI-assisted development cycle

Task tracking is hybrid: small mechanical work → `ai/inbox.md` → `ai/tasks/<date>/<slug>/`
(`task.md` + `state.yaml`), driven by `process-inbox` / `perform-task` / `continue`; large work →
GitHub Issue first. All state lives in this repo's own git history. **The inbox/task pipeline has
not been used in this repo in practice** — `git log` over `ai/tasks/` shows only the initial
scaffolding, `ai/tasks/` holds no task directories today, and real work went through issues; treat
the mechanics below as available, but not the default path.

### Один checkout на сессию — это больше не так

Раньше правило звучало как «no worktrees, single maintainer, single checkout». С 2026-10-13
одновременно работают несколько агентов, и общий checkout оказался источником реальных
противоречий: агент переключает ветку под другим, `git status` показывает чужую работу,
`git checkout` вырывает ветку из-под соседа. **Каждый агент работает в своём worktree.**

| Путь | Ветка | Кто |
|---|---|---|
| `/home/andrew/github/1pgWebGallery` | `main` | Основной checkout: мержи, правки в `main`, чтение |
| `/home/andrew/github/1pgWebGallery-<slug>` | `feat/...` | Task-worktree под задачу (`<repo>-<slug>`); удаляется после мержа |

`git worktree list` сейчас показывает и чужие копии: `1pgWebGallery-sec-251` (ветка влита, PR #255
закрыт) и detached-копию пула Kilo — не переключай в них ветки и не удаляй их.

Правила, которые это влечёт:

- **Перед началом работы выясни, где ты.** `git worktree list` в корне репозитория показывает
  все рабочие копии и ветки. Не начинай правки, не убедившись, что текущий checkout — твой.
- **Никогда не делай `git checkout` в чужом worktree.** Это и есть та поломка, от которой
  правило защищает.
- **Ветку нельзя занять в двух worktree одновременно** — git не даст. Освободи её честным
  `git checkout main`, потом `git worktree add <путь> <ветка>`.
- **Новый worktree = новый checkout = нужен `install`.** `node_modules` не копируется:
  ~680 МБ и несколько минут на `bun install --frozen-lockfile`. Для правки документации
  установка не нужна.
- `.env.local` и `.data` в новый worktree **не переносятся и не должны**: `.env.local`
  gitignored, `.data` — состояние владельца конкретного деплоя.
- **Состояние задачи — в git, а не в каталоге.** Правило «claim/lease machinery отсутствует»
  остаётся в силе: кто первый занял ветку, тот и работает, и это видно в
  `git worktree list`.

### Уборка после задачи

Задача заканчивается не на мерже, а на чистом `git worktree list`: после мержа PR
не должно остаться хвостов — worktree, ветки, временных файлов.

- `git worktree remove <путь>` — только свой worktree; если остались ignored-артефакты
  (`.next`, `node_modules`), удалить каталог целиком. Копию, удалённую вручную, снимает
  `git worktree prune`.
- `git branch -d <ветка>` для локальной; `git push origin --delete <ветка>` для remote.
  Ветку, которая не влита, удалять только с подтверждением владельца (`-D` — осознанно).
- `git fetch --prune` — чтобы `origin/*` не показывал уже удалённые ветки.
- Удалить временные файлы проверки: скрипты, фикстуры, `test-results`,
  `tsconfig.tsbuildinfo`, сгенерированные `.data`-файлы. **Не удалять** `.data/dir-meta`,
  `.env.local` и состояние `telegram-bot/` — это состояние владельца, а не мусор.
- Проверить `git worktree list`, `git branch -vv`, `git status`: остаются `main` и активная
  задача; в отчёте перечислить, что удалено.

Открытый PR — исключение: его worktree живёт до мержа. Ветку release-please можно удалять
после мержа релизного PR — бот пересоздаст её к следующему релизу.

If the inbox pipeline is used:

- Route first: a large feature or bug (public API/UX, `.data` format, > ~2 files) goes to a
  GitHub Issue instead — see `## Agent behavior`. The inbox/task queue is for small, mechanical work.
  An approved plan is not an exception: it is split into atomic issues **before** the first
  edit, one issue per verifiable change (`## Agent behavior` → «One issue, one change»).
- Note what needs doing in `ai/inbox.md`, in your own words.
- `.agents/skills/process-inbox/SKILL.md` → task dirs under `ai/tasks/<date>/<slug>/`
  (`task.md` + `state.yaml`).
- `.agents/skills/perform-task/SKILL.md` → implements exactly one task: change, self-review the full
  diff against `## Acceptance`, run `.agents/shared/checks.md`, commit, mark done or honestly blocked.
  Inside a task, run the process skills in order: `interview` → `plan` → (`ponytail`) → (`tdd`) →
  `verify` → `commit-push` (see `## Agent skills`).
- `.agents/skills/continue/SKILL.md` → drains the queue (in-progress → oldest `todo` → process inbox).
- `git log`/`blame` over `ai/tasks/` is the record of what the AI did and why.

## Agent skills

89 skill directories live in `.agents/skills/` — project process skills plus upstream sets
(mattpocock/skills, tech-leads-club and others). `skills-lock.json` only pins **38** of them, all
`source: mattpocock/skills`; it is **not** a full manifest of the directory. Skills are loaded by
the `skill` tool through their `description` frontmatter. Only `.agents/skills/` is used — not
`.opencode/skills/` or `.claude/skills/`.

Project process skills, in the order they run:

`interview` → `plan` → (`ponytail` before new deps/abstractions) → (`tdd` when applicable) →
`verify` → `commit-push`.

- `interview` — 3–7 clarifying questions before non-trivial work; don't guess requirements.
- `plan` — numbered, individually verifiable steps before code.
- `ponytail` — prove a new dependency/abstraction is needed before adding it.
- `tdd` — write a failing e2e spec first (`tests/e2e/`). **There is no unit-test framework in this
  repo**, so the project `tdd` skill is adapted to that; adding Vitest is a separate, undecided task.
- `verify` — runs the chain from `.agents/shared/checks.md` and reports exact results.
- `commit-push` — staging rules, Conventional Commits, push.
- `telegram-bridge` — personal Telegram approvals (see `## Notifications`).

To add a skill: create `.agents/skills/<name>/SKILL.md` with YAML frontmatter (`name` must
equal the directory name, `description` is the trigger). `apply-design` and
`apply-design-v2` are inherited from the course project and do not apply here — they carry a
banner saying so; delete them in the cleanup phase.

## Агент в GitHub Actions

Тот же opencode работает не только в этом терминале: GitHub App `opencode-agent`, ключ
OpenRouter в секрете `OPENROUTER_API_KEY`. Решения —
`docs/adr/0004-agent-workflows-in-github-actions.md`.

**Имя переменной окружения — не то же, что имя секрета.** Провайдер `openrouter` читает ключ
только из `OPENROUTER_API_KEY`; секрет с другим именем он молча не увидит. Поэтому в воркфлоу
стоит `OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}`.

**Ключ должен быть обычным `sk-or-v1-…`, а не management/provisioning.** Management-ключ
проходит `GET /api/v1/key` (`200`, `is_management_key: true`), но `/chat/completions` отвечает
`401 User not found`: это ключ API управления ключами, инференс он не делает. Симптом в логе —
ровно `401 User not found`; это не «ключа нет» и не «модель недоступна».

**Провайдер в CI — OpenRouter (`openrouter/*`), а не Google AI Studio.** Причина — квота:
бесплатный тир Google даёт flash-моделям **5 RPM и 20 запросов в сутки**; агентская сессия
делает десятки вызовов, один прогон аудита выедает суточный лимит и получает «retry in 11h24m».
flash-lite (15 RPM) проходит, но это качественный потолок. Платный ключ OpenRouter снимает и
RPM, и суточный потолок. Локальные сессии это не затрагивает: в `opencode.jsonc` по умолчанию
`opencode-go/deepseek-v4.1-flash` (подписка OpenCode Go).

**Модель в CI задаётся переменной репозитория `OPENCODE_MODEL`**
(Settings → Secrets and variables → Actions → Variables) и записывается там **без префикса
провайдера** — воркфлоу подставляют `openrouter/` сами. Значение —
`deepseek/deepseek-v4-flash`. Идентификатор датированный, не `-latest`: на алиасах Google уже
видели, как алиас переезжает под тем же именем (в переменной `3.7`, в ошибке `3.8`). Строкой
в воркфлоу модель не задаётся: провайдер отключает модели, и переключение не должно требовать
правки четырёх файлов.

Субагенты (`explore`, `general`) свою модель в `opencode.jsonc` намеренно не задают и наследуют
модель родительской сессии. Пин вида `opencode/...` внутри субагента пережил бы смену провайдера
и уронил бы прогон уже после того, как основная модель починена.

**`OPENCODE_MODEL_SHORT` больше нет** (PR #112). Сплит «сильная модель на короткие сессии,
слабая на длинные» существовал только ради квоты Google; с платным ключом одна переменная
обслуживает все четыре воркфлоу.

| Файл | Событие | Что делает |
|---|---|---|
| `opencode.yml` | `issue_comment` / `pull_request_review_comment` | ручной вызов: комментарий с `/oc` или `/opencode` |
| `opencode-triage.yml` | `issues: opened` | комментарий с разбором новой задачи |
| `opencode-review.yml` | `pull_request` (opened/synchronize/reopened/ready_for_review) | замечания к PR |
| `opencode-audit.yml` | `schedule` (`17 6 * * *`) + `workflow_dispatch` | `eslint`/`tsc` + Lighthouse → issue; `scripts/lighthouse-summary.mjs` |

Что из этого важно агенту, работающему в терминале:

- **Новые issue уже разбирает `opencode-triage.yml`.** Перед своим разбором посмотри
  комментарий агента в задаче; твой разбор — дополнение, а не дубль.
- **PR открывается человеком → авторевью отработает само.** Комментарии агента в PR — часть
  процесса, а не ошибка; отвечай на них по существу.
- **PR от агента (`pull_request.user.type == 'Bot'`) авторевью пропускает** — сознательно,
  чтобы агент не ревьюил себя и не жег минуты Actions.
- **Аудит считает каждую ошибку линтера и типов новой находкой** (baseline пустой:
  `bun run lint` и `bunx tsc --noEmit` чистые). Исключение, которое аудиту не по делу:
  e2e — в аудите он не запускается (ему нужны Chromium и поднятый `next dev`, а в CI это
  дорого и нестабильно), хотя локально e2e работает (`.agents/shared/checks.md`).
- **Пуш в `main` деплоит прод.** Ветку с агентными изменениями открывать через PR, мержат его
  руками.
- Прогоны и их логи — вкладка Actions; ссылку на конкретный run можно сразу разбирать с
  `gh run view <id> --log`.

## Hygiene of context window

- **Two-iteration rule:** if the same check (`bun run lint` / `bunx tsc --noEmit` /
  `bun run test:e2e` / `bun run build`) is still red after two consecutive fix attempts:
  (1) state in one sentence why the current approach is wrong, (2) state an alternative in one
  sentence, (3) ask the user via `ask_user_question` which way to go.
- If the dialog has grown and progress is zero, propose `/compact` or a fresh session with
  pointers to `AGENTS.md`, `MEMORY.md`, `CONTEXT.md`, `docs/adr/`.
- Files are the only durable context between sessions: `AGENTS.md`, `MEMORY.md`, `CONTEXT.md`,
  `docs/`. Anything not written there is lost on the next `/compact`.

## Long-term memory

- `MEMORY.md` (root) — project state between sessions; update it when the stack changes, a
  critical fix lands, an ADR is accepted, or check results change.
- `CONTEXT.md` (root) — domain glossary; use its vocabulary in issues, commits, code and UI text.
- `docs/adr/` — one ADR per hard-to-reverse decision. `docs/adr/README.md` holds the index and
  the "when not to write one" rules; template is `docs/adr/template.md`.
- Before a large task: read `MEMORY.md`, then the relevant ADR. After: update `MEMORY.md` and
  add an ADR if the decision is architectural.

## Safety gates

- **Read-only in production:** if the environment is production/staging (`NODE_ENV=production`,
  explicit deploy target), only reads are allowed — `git log`, file reads, `curl` against the
  running service. No writes to remote repos, no migrations, no deletions outside the release dir.
- **Human-in-the-loop:** force-push, `git reset --hard`, rewriting `MEMORY.md`, deleting ADRs,
  changing `.github/workflows/*`, or anything touching the production server require an explicit
  user request — show the command and consequences first.
- **Destructive operations** (`rm -rf`, `rsync --delete`, wiping `.data/`) — show a dry-run or
  diff and wait for confirmation. `.data/` holds owner state, not just cache.
- **Secrets:** never write tokens/passwords into code or commits; `.env.local` stays gitignored;
  the Telegram bot token lives only in `telegram-bot/.env`.

## Notifications (Telegram; Windows toast is Windows-only)

Notify the user in three cases (never "just because"):
1. **A decision is needed** — the agent hit a question/choice/blocker and is waiting
   (`ask_user_question`, ambiguity, a check still red after two iterations).
2. **A successful release** — push done, CI/deploy went green, task finished and pushed.
3. **Завершение задачи** — работа, о которой просил владелец, доведена до конца: одна
   короткая строка «что сделано», даже если это не релиз. Молчаливое «готово» в чате
   без отбивки владелец читает как «агент ещё работает» или «агент забыл».

**DSH не поднимает opencode-плагин автозапуска**, поэтому автоматических отбивок в
DSH-сессиях нет: агент отправляет её сам, из корня репозитория —
`node telegram-bot/notify.mjs "…" "…"`. Мост читает `TELEGRAM_PROXY` из
`telegram-bot/.env`: прямой маршрут до `api.telegram.org` не работает, без прокси
отправка падает в `000` и ничего не доходит.

Channels (either or both, same three cases):

- **Telegram — the working channel on this Linux machine.** `.agents/skills/telegram-bridge/SKILL.md`
  (`node telegram-bot/notify.mjs "…" "…"`); the bridge reads `TELEGRAM_PROXY` from
  `telegram-bot/.env`.
- **Windows toast — Windows only.** On Windows:
  `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/notify.ps1 "Title" "Text"`
  The script must stay UTF-8 **with BOM** (PowerShell 5.1 breaks Cyrillic otherwise) and uses
  the WinRT `Windows.UI.Notifications` type, which only `powershell.exe` 5.1 can project —
  `pwsh` 7 fails on it. This checkout runs on Linux, so the toast is not available here; it is
  kept for the Windows machine.

Keep messages short, in Russian, no secrets.

## Agent behavior

- **Task routing (hybrid):** small, mechanical work → `ai/inbox.md` → `ai/tasks/` (see
  `## AI-assisted development cycle`). Large features and bugs, or anything touching the public
  API, top-level UI behavior, or the `.data` format → GitHub Issue first (`gh issue create`,
  labels from `docs/agents/triage-labels.md`); put `(#NN)` in the commit message as a
  cross-reference and put `Closes #NN` on its own line in the PR body — GitHub closes the
  issue when the PR is merged, and shows the PR as linked on the issue. `(#NN)` alone never
  closes anything. Single-line mechanical fixes may skip both.
- **One issue, one change.** Once a plan is approved, split it into **atomic issues** before
  writing any code: one issue per independently verifiable change, then implement them one at
  a time. A plan phase or a "scope" is not a work unit — it is an ordering. Bundling a whole
  scope into one branch is how review findings get merged unaddressed: #53 shipped two
  blockers that only surfaced as #74, after the merge.
  An atomic issue states one sentence of "what changes", one behaviour, and a check that can
  go red. If the work grows past the issue's stated scope, stop and open a follow-up issue
  instead of widening the PR. One PR closes one issue (`Closes #NN` in the PR body).
- Run the checks from `.agents/shared/checks.md` before committing; a red check caused by your
  diff means the task is not done.
- Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`); never commit `package-lock.json`
  (it is not a lockfile for this repo — `bun.lock` is, and npm may not even run), `bun.lock`
  changes that came from an npm-era install, `next-env.d.ts` churn, `.data/`, or
  `telegram-bot/` state.
- All user-facing strings stay Russian; the e2e specs select on them.
- `git push` to `main` deploys to production — don't push without a green local verify.

## Known baseline issues (verified 2026-12-07 — not caused by your change)

- `bun run lint` — **0 ошибок**. Прежние 9 `react-hooks/set-state-in-effect` починены коммитом
  `8a922af` (#12) — эффекты перестроены, правило не подавлено. `continue-on-error` у шага
  Lint в `ci.yml` снят 2026-10-15, линт в CI блокирующий (ADR-0003).
- `bunx tsc --noEmit` — **0 ошибок**: прежние 2 TS2345 в `src/app/api/video-stream/route.ts`
  починены коммитом `4370e29` (#11).
- `bun run test:e2e` — **зелёный локально**: **82 passed, ~1.1 мин** (2026-12-07; 27 спек в
  `tests/e2e/`). Прежний блокер «не гоняем на ноутбуке» снят: причина была в `baseURL:
  127.0.0.1` вместо `localhost` (#13, закрыт). Остаточный флак первого прогона на холодной
  машине — известное ограничение, записано в `.agents/shared/checks.md`; в CI e2e не возвращаем.
- `bun run build` — **no outbound HTTPS needed** since A0.4 (fonts are local). It emits **no**
  Turbopack tracing warnings on the locked Next 16.1.3 (#7); the "11 baseline warnings" were an
  npm-drift artifact (#36) — don't reinstate them as a baseline.
