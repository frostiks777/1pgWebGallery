# MEMORY.md — Состояние проекта «Photo Gallery»

> **Роль: current.** Дата обновления — **2026-12-02**; версия **1.11.1**, `main @ 0fed2e1`
> (тег `v1.11.1` на том же коммите). Источник фактов: `git log`/`git worktree list`,
> GitHub-трекер, прогоны проверок 2026-12-02.
> История и причины решений — [docs/history/2026.md](docs/history/2026.md);
> архитектурные решения — [docs/adr/](docs/adr/README.md); разборы и планы —
> [docs/architecture/](docs/architecture/); глоссарий — [CONTEXT.md](CONTEXT.md).
>
> Долговременная память разделена: этот файл — только current/reference, датированный
> журнал — в `docs/history/`. Ничего не удалено: история перенесена с причинами.

## Где мы сейчас (2026-12-02)

- **Версия 1.11.1** (тег `v1.11.1`, release-please PR #257), `main @ 0fed2e1` =
  `origin/main` — на этом коммите сняты факты ниже.
- **Стек:** Next.js 16.1.3 (App Router, Turbopack) + React 19 + Tailwind 4, `webdav`,
  `sharp`, Radix/shadcn в `src/components/ui/`, framer-motion, lucide. Демо-режим
  (без `WEBDAV_*`) — дефолт checkout и режим smoke-тестов. Unit-тестов нет — только
  Playwright e2e. 14 API-роутов, 17 env-переменных.
- **Релизы 1.10.0–1.11.1 (2026-12-02):**
  - 1.10.0 — раскладки `Justified` и `Editorial`, `Bento`/`Wave` скрыты из панели (#247);
  - 1.11.0 — `Justified` по умолчанию, исправлено переполнение рядов (#249); видимых
    раскладок шесть: `masonry`, `honeycomb`, `minimalism`, `album`, `justified`, `editorial`;
  - 1.11.1 — security-находки #251–#254 одним PR #255 (auth `video-transcode`,
    `PHOTOS_DIR` в delete, trusted proxy IP + лимит на `/api/auth`, ограничение
    `opencode-triage`) и release-please PR #257.
- **Что уже в проде (План A + 1.7–1.11):** пресет миниатюры 450/q60/effort4; три
  согласованных кэша (`v=4-<mtime>` в URL, ключ `-v4` с mtime источника, `.thumbs-v2`
  с mtime в имени файла); локальные шрифты (сборка без сети); один PROPFIND на листинг;
  JSON-кэш листинга 30 с со SWR; очередь sharp (2 пайплайна + 20 ожидающих);
  `/api/health` с проверкой WebDAV и Telegram-алертом по cron; фокус-точка кропа
  (`.data/focus`, `/api/focus`, `--thumb-focus`); ночной HEVC → H.264 в `.data/transcoded`;
  ленивые раскладки и `Lightbox` (стартовый JS `/` −45,1 KB gz).
- **Трекер:** агентский бэклог M0–M3 закрыт, **0 открытых issue/PR по коду и фичам**.
  #204 — COMPLETED (план закрытия бэклога); #184 — NOT_PLANNED (он-деманд HEVC-транскод
  отклонён — владелец поставил системный кодек); #30/#55/#60/#76 закрыты; #251–#254
  закрыты PR #255; #119/#13/#143/#202/#178/#59/#223 и другие закрыты ранее. Единственное
  открытое на 2026-12-02 — план актуализации документации #258–#266 (трекер
  [#266](https://github.com/frostiks777/1pgWebGallery/issues/266); #264 — эта задача).
- **Прод:** https://ap-p-g.duckdns.org/ — одна Ubuntu-машина; деплой `v1.11.1` (`0fed2e1`) —
  success, `/api/health` — 200 `{"status":"ok","webdav":"ok"}`. Бокс ~823 МБ RAM, 1 ядро
  (по записям ADR-0006/плана A; в комментарии #55 от 2026-12-02 видно 922/1830 МБ —
  **уточнить**, см. «Открытые решения»).
- **Worktrees (`git worktree list`):** основной `/home/andrew/github/1pgWebGallery`
  (`main`); `/home/andrew/github/1pgWebGallery-sec-251` — ветка
  `fix/security-251-opencode-triage` влита в PR #255 (`defd1c4` в `main`), копия чистая,
  снимается в фазе 2; detached-копия из пула Kilo
  (`~/.local/share/kilo/worktree-pool/…/roasted-motorcycle`, `84d5dec`) — не наша,
  удаляет владелец.
- **Следующий шаг:** фаза 2 — чистка legacy-файлов и git-хвостов (список — в #266),
  снятие worktree/веток `sec-251` и `docs/memory-*`, `git fetch --prune`. Только по явному
  подтверждению владельца.

## Проверки (baseline 2026-12-02)

| Проверка | Результат |
|---|---|
| `bun run lint` | **0 ошибок**; линт блокирующий в `ci.yml` (с 2026-10-15, ADR-0003) и в `deploy.yml` (#154) |
| `bunx tsc --noEmit` | **0 ошибок** (на `.next` от той же сборки; см. ловушку ниже) |
| `bun run build` | **успех**, Next.js **16.1.3** = `bun.lock`; сеть не нужна (шрифты локальные, A0.4) |
| `bun run test:e2e` | **72 passed** (2026-12-02, **1,4 мин**; Playwright сам поднимает `next dev` на :3100) |
| Lighthouse, аудит `46794899633` | perf **89/100**, a11y **100/100**, best-practices **96/100**, SEO **n/a** (намеренный `noindex`) |
| `bun run test:plugin-smoke` | **12/12 PASS** (2026-10-15; историческое число, с тех пор не перепрогонялся) |

- `npm`/`npx` в репозитории запрещены (`EBADDEVENGINES`, #36, ADR-0005): только
  `bun run`/`bunx`, установка — `bun install --frozen-lockfile`.
- `tests/e2e/` — 21 спека; каноническое число и порядок прогона — в
  [.agents/shared/checks.md](.agents/shared/checks.md) (шаг 4), не в этом файле.
- Ловушка устаревшего `.next`: ложные TS2307 после удаления маршрута лечатся
  `bun run build` перед `tsc`; правило — в [.agents/shared/checks.md](.agents/shared/checks.md).
- `bun run build` на залоченном Next 16.1.3 не даёт Turbopack-предупреждений о tracing (#7);
  «11 baseline warnings» из старых доков — артефакт npm-дрейфа (#36), не возвращать.
- `next dev` переписывает `next-env.d.ts` (свап `.next/types` → `.next/dev/types` плюс
  `root-params`) — это не часть изменения, не коммитить.
- Аудит Lighthouse считает `scripts/lighthouse-summary.mjs`, пороги perf 70 / a11y 90 /
  bp 80; SEO из порогов исключён (#93) — индексацию не включать, `noindex` намеренный.
- e2e остаётся локальным (в CI не возвращаем, #13 закрыт); остаточный флак первого прогона
  на холодной машине — известное ограничение, не лечить увеличением таймаута.

## Инфраструктура

- **Прод:** Ubuntu, ~823 МБ RAM / 1 ядро (уточнить), https://ap-p-g.duckdns.org/.
  Сервер **никогда** не запускает `next build` — это была причина повторных OOM.
- **Деплой:** `git push` в `main` → [.github/workflows/deploy.yml](.github/workflows/deploy.yml)
  собирает standalone на раннере GitHub и делает `rsync --delete` в `DEPLOY_PATH`, затем
  рестарт `photo-gallery` systemd unit. `.env.local` (симлинк) и `.data` живут **вне**
  release-каталога — `rsync --delete` их не трогает. Одноразовая настройка сервера —
  [DEPLOYMENT.md](DEPLOYMENT.md) §10. Ночной прогрев HEVC → H.264 (systemd timer/cron) —
  снаружи приложения, §9.6: маршрут сам себя не планирует, потому что standalone держит
  `webdav` внутри серверного бандла.
- **SSH:** `pgagent@95.81.124.37:22333` (порт 22 закрыт), хост `vds2952713.my-ihor.ru`.
  Рабочий ключ — `~/.ssh/id_rsa` (`adm@PC-189`, RSA,
  `SHA256:QbpHY0NkoQarAVJWnDr+kbCgULh50qZMx5Gi64MP9w4`; проверено 2026-10-26,
  `uid=1000(pgagent)`). В sudoers только `NOPASSWD: /usr/local/sbin/pg-cleanup`;
  `sudo -n true` не проходит — read-only диагностика доступна, записи (nginx, journald)
  выполняет владелец. Ключ `~/.ssh/id_ed25519_1pg_prod` (PR #90) на этой машине
  отсутствует; `1pg-agent-readonly` сервер принимает, затем отвечает `Permission denied`.
- **Логи:** юнит пишет в journald (`StandardOutput=journal`/`StandardError=journal`,
  `SyslogIdentifier=photo-gallery`, #60/PR #245), journald persistent — вывод приложения
  виден в `journalctl -u photo-gallery` (`DEPLOYMENT.md` §7). `journald-limit.conf`
  (`SystemMaxUse`) и `logrotate-photo-gallery.conf` — в репозитории, применяет владелец.
- **Health:** `/api/health` публичный (проверка WebDAV, без bearer-токена); проба
  `.github/workflows/health.yml` раз в 15 минут с Telegram-алертом. Внешний uptime-сервис
  не заводим (решение владельца 2026-11-16): остаточный риск — падение самого Actions.
- **AI-цикл:** `ai/inbox.md` → `.agents/skills/{process-inbox,perform-task,continue}` →
  `ai/tasks/<date>/<slug>/`; крупные фичи и баги — GitHub Issues (ADR-0002). Процессные
  скиллы: `interview → plan → ponytail → tdd → verify → commit-push`. На практике inbox-пайплайн
  не использовался — работа шла через issue; механика доступна, но не дефолтный путь.
- **Скиллы:** **89** каталогов в `.agents/skills/`; `skills-lock.json` — 38 записей
  mattpocock (lock, а не полный manifest). Загружаются по `description` из frontmatter.
- **GitHub Actions:** четыре воркфлоу с агентом (`/oc`, триаж, авторевью, аудит) —
  ADR-0004; провайдер OpenRouter, ключ `OPENROUTER_API_KEY`, модель — Variable
  `OPENCODE_MODEL` без префикса провайдера. PR от бота авторевью пропускает.
- **Конфиг агента:** `opencode.jsonc` — локальная модель по умолчанию
  `opencode-go/deepseek-v4.1-flash` (подписка OpenCode Go), субагенты модель не пинят и
  наследуют родительскую; там же permissions агентов и MCP.
- **Память/доки:** `CONTEXT.md` — глоссарий; этот файл — состояние; `docs/adr/` — решения;
  `docs/architecture/` — разборы и планы; `docs/history/2026.md` — датированный журнал;
  [.agents/shared/checks.md](.agents/shared/checks.md) — чек-чейн.

## Открытые решения владельца

- **A1.10b — метрики nginx:** отдельный `access_log` для `/api/images` и `/api/photos`
  с `$upstream_response_time` и `$upstream_cache_status`. Issue не заведён; без него
  perf-регрессии и зависания upstream не видны. Ops-задача, требует записи на сервере.
- **Бокс 2 ГБ / 2 ядра** — q2 из [разбора rewrite-vs-fix](docs/architecture/2026-11-12-rewrite-vs-fix.md):
  дешевле любой архитектурной правки, снимает давление памяти и удваивает пропускную
  способность sharp. Статус **уточнить**: записи говорят 823 МБ / 1 ядро, а комментарий
  #55 от 2026-12-02 показывает 922/1830 МБ (похоже на 2 ГБ).
- **Vitest:** unit-тестов нет, `tdd` идёт через e2e-спеки. Добавление фреймворка — отдельная
  нерешённая задача; нужно до крупной новой логики (разбор §9 rewrite-vs-fix).
- **Branch protection `main`** — отсутствует. ADR-0004 называет её надёжной защитой от
  прямого пуша; включение — в настройках репозитория (владелец).
- **Удаление legacy-файлов — фаза 2** (после актуализации документации): `INSTALL.md` +
  `install.sh`, `MIGRATION.md`, `CHECKLIST.md`, `PERFORMANCE.md`, `ai/inbox.md` +
  `ai/tasks/`, `.claude/rules/security.md`, `.claude/settings.json`, `.cursor/rules/*`,
  `.cursor/commands/security-audit.md`, `.devcontainer/`, `Obsidian_Theme/BRIEF*.md`,
  `apply-design{,-v2}`, `.agents-runs/`; git-ветки `docs/memory-*`/`fix/security-*`,
  worktree `1pgWebGallery-sec-251`. Только с подтверждением владельца.

## Ключевые решения

| ADR | Решение |
|---|---|
| [0001](docs/adr/0001-record-architecture-decisions.md) | Ведём ADR в `docs/adr/` |
| [0002](docs/adr/0002-hybrid-task-tracking.md) | Гибридный трекинг: `ai/tasks` + GitHub Issues |
| [0003](docs/adr/0003-ci-lint-and-build.md) | CI: lint (с 2026-10-15 блокирующий) + build, без e2e |
| [0004](docs/adr/0004-agent-workflows-in-github-actions.md) | Агент в Actions: `/oc`, триаж, ревью, аудит |
| [0005](docs/adr/0005-bun-only-package-manager.md) | bun — единственный пакетный менеджер, npm запрещён через `devEngines` |
| [0006](docs/adr/0006-video-poster-pipeline.md) | Постер из видео — файл на диск, первый ключевой кадр ffmpeg |

## API событий opencode v2 (проверено на v2.0.29 замером, не по памяти)

Дорого переоткрывается, поэтому фиксирую отдельно. Схемы: тег `v2.0.29`,
`packages/schema/src/{event,session-event,session-status-event,session-error,location}.ts`;
живой поток снимался временным пробник-плагином во время настоящего `opencode run`.

- Payload события — **`data`**, а не v1-`properties`:
  `{ id, created, type, durable, location?, data }`. Чтение `event.properties` даёт
  `undefined` (тихий отказ, а не ошибка).
- `session.error` в v2 **не существует**. Ошибка выполнения — `session.execution.failed`,
  текст в `data.error: SessionError.Error` = `{ type, message, status?, response? }`.
- `session.idle` живой, но помечен `// deprecated`. Завершение — durable
  `session.execution.succeeded`; `session.execution.interrupted` несёт
  `data.reason: "user" | "shutdown" | "superseded" | "inactivity"` (на `user` уведомлять
  не надо — человек у клавиатуры).
- У `session.execution.*` **нет поля `location`** — только `{ sessionID }`. Чужие worktree
  отсекаются через `ctx.session.get({ sessionID })` → `Session.Info.location.directory`
  (с кэшем и TTL для отрицательных вердиктов). `session.created` несёт `location` в `data`,
  но только для сессий, родившихся после подписки плагина — долгоживущие так не поймать.
- Замер на этой машине: сессия сообщает **каталог worktree** (= `ctx.location.directory`),
  а `ctx.location.project.canonical` указывает на **главный checkout** — соседний worktree.
  Сравнивать надо с `directory`, canonical в «свои» добавлять нельзя.
- Поток `/api/event` **volatile by contract** («a slow consumer overflows and fails the
  stream»), поэтому `await` в цикле `for await` допустим только для тех типов, которые
  плагин реально обрабатывает; остальное обязано отбрасываться без ожидания.
- Плагин грузится лениво и может догрузиться уже после рождения своей сессии —
  «неизвестная сессия» обязана пропускаться (fail-open), иначе уведомления замолчат совсем.

## Грабли, стоившие времени

- **fail2ban на sshd: `maxretry 5`, `bantime 10m`.** Бан выглядит как `Connection refused`
  (в jail REJECT, а не DROP), поэтому «порт упал» легко спутать с «sshd сломался». Признак:
  80/443 живы, а `/dev/tcp/<host>/22333` даёт RST. Правило: к прод-SSH — **одна попытка
  за раз**, без параллельного перебора user×key. Снять бан:
  `sudo fail2ban-client set sshd unbanip <IP>`.
- **PR-воркфлоу не запускаются, пока ветка конфликтует с `main`.** GitHub не создаёт merge
  ref, и на коммите оказывается **0 check-suites** — при этом `gh pr checks` пишет
  «no checks reported», а не «конфликт». Диагноз — `gh pr view <N> --json
  mergeable,mergeStateStatus`: `CONFLICTING`/`DIRTY`. Лечение — `git merge origin/main`
  в ветку и пуш.
- **`opencode-review.yml` (авторевью) идёт до 20 минут** и на мелких правках легко уходит
  в несколько раундов «мелочей». Стоимость цикла стоит учитывать заранее.
- **`npx` в этом репозитории не работает** (`EBADDEVENGINES`, #36): проверять только
  `bun run lint`, `bunx tsc --noEmit`, `bun run build`, `bun run test:e2e`,
  `bun run test:plugin-smoke`. Прогоны на npm-дереве измеряют не то дерево, что CI и прод.
- **Холодный старт e2e** иногда даёт флак первого прогона (#13 закрыт, остаток — известное
  ограничение): не лечить ещё одним увеличением таймаута, причина медленного старта
  не разобрана.
