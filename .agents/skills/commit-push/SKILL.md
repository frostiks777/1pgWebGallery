---
name: commit-push
description: Use when the user asks to commit and push changes — «сделай коммит и пуш», «коммит + пуш», «закоммить», «запушь», «залей изменения», «commit», «push». Runs project checks, stages only intended files, writes a Conventional Commits message, commits and pushes.
---

# Commit & Push

Workflow для коммита и пуша в этом репозитории (Next.js/TypeScript, Conventional Commits).

## 1. Проверки перед коммитом

```bash
git status --short
git diff
git log --oneline -10
```

Затем прогнать чек-чейн из `.agents/shared/checks.md` в порядке **lint → typecheck → build → e2e**
и починить проблемы до коммита:

```bash
bun run lint        # 0 ошибок
bunx tsc --noEmit   # 0 ошибок
bun run build       # сеть не нужна: шрифты локальные (next/font/local, A0.4)
bun run test:e2e    # для gallery/lightbox/navigation; baseline 72 passed, ~1.4 мин (2026-12-02)
```

Пропускать проверки можно только по явной просьбе пользователя.

## 2. Стейджинг

- Стейджить только конкретные файлы: `git add <paths>`; `git add -A` — только если все изменения относятся к одной задаче.
- Никогда не коммитить: секреты, `.env*` (кроме `.env.example`), `node_modules/`, `.next/`, `.data/`, `package-lock.json` (gitignored — коммитится `bun.lock`), state `telegram-bot/` (`*.jsonl`, `.env`, `.bot.pid`/`.bot.lock`).
- `next-env.d.ts` перезаписывается `next dev` (другие пути типов) — этот churn не часть изменения, не коммитить.
- Если изменений несколько логических — делать отдельные коммиты, по одному на изменение.

## 3. Сообщение коммита

Conventional Commits, тип на английском, описание краткое и в повелительном наклонении:

- `feat(gallery): add bento layout cover editing`
- `fix(api): handle WebDAV 404 for missing thumbnails`
- `chore(skills): add verify skill`
- `docs:`, `refactor:`, `test:` — по смыслу

Задача, пришедшая из GitHub Issue (гибридный трекинг, см. `AGENTS.md`), указывает номер в сообщении: `fix: ... (#42)` — это перекрёстная ссылка, она ничего не закрывает. Закрывает issue closing-ключевое слово `Closes #42` отдельной строкой в теле PR: GitHub закрывает issue сам при мержаже PR в дефолтную ветку. Без PR (task-флоу, `ai/tasks`) закрытие ручное: `gh issue close <n> --comment "<хеш>"`.

## 4. Коммит и пуш

```bash
git commit -m "<type>: <описание>"
git push
```

- Не амендить, не пропускать хуки, не делать force-push без явной просьбы.
- Если у ветки нет upstream: `git push -u origin <branch>`.

## 5. Отчёт

Сообщить: хеш и текст каждого коммита, ветку, результат пуша. Если пуш не удался — показать ошибку и не повторять force-варианты.

## Важное для этого репозитория

- `git push` в `main` запускает **деплой** (`deploy.yml`: lint+build на раннере + rsync на VPS), а
  не `ci.yml`: тот срабатывает только на `pull_request` в `main` (#8), чтобы не собирать push
  дважды. Пуш = релиз, не делай его вслепую.
- Историю ведём по Conventional Commits — от этого зависит release-please.
- `git add -A` в этом репо особенно опасен: `telegram-bot/` держит состояние с чужими приватными данными (см. `AGENTS.md`).
