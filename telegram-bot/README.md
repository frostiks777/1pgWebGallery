# Telegram-мост (личное, вне основного проекта)

Живёт в `telegram-bot/`. Скрипты и этот README — в git; состояние (`.env`, `inbox.jsonl`,
`outbox.jsonl`, `decisions.jsonl`, `.bot.pid`, `.bot.lock`) — в `.gitignore`, в репозиторий не попадает.
Основной проект не тронут: ноль новых зависимостей.

## 1. Создай бота (2 мин)

1. В Telegram открой `@BotFather` → `/newbot` → получи `TELEGRAM_BOT_TOKEN`.
2. Напиши боту любое сообщение, затем узнай свой `chat_id`:
   `https://api.telegram.org/bot<TOKEN>/getUpdates` → `message.chat.id`.
3. Скопируй `.env.example` в `.env`, вставь оба значения (Windows — `copy .env.example .env`,
   Linux/macOS — `cp .env.example .env`):
   ```
   copy .env.example .env
   ```

## 2. Запуск

```powershell
cd telegram-bot
node bot.mjs        # мост для согласований (long-polling)
node setup-menu.mjs # один раз: зарегистрировать кнопку «Меню» в клиенте
node notify.mjs "Заголовок" "Текст"              # простая отправка
node notify.mjs "Вопрос?" "Делаем X?" --id q123  # с кнопками ✅/⛔
node notify.mjs "Заголовок" "Текст" --dry-run     # показать в консоли, не отправляя
node reply.mjs "Текст ответа"                    # ответ пользователю
node unread.mjs                                  # что осталось без ответа
```

В тексте поддерживается `**жирный**` — Telegram получает это как `<b>`.

Для запуска моста без консоли (только Windows): двойной клик по `telegram-bot\start-bot.bat`.
На Linux/macOS запускай `node bot.mjs` из `telegram-bot/`.
Без заполненного `.env` отправка молча пропускается (exit 0).

### Если Telegram не открывается напрямую

В РФ прямой маршрут до `api.telegram.org` режется: TCP проходит, TLS — нет
(`curl` отдаёт `000`), а через локальный xray тот же запрос отвечает `200`.
Поэтому в `.env` есть `TELEGRAM_PROXY`:

```env
TELEGRAM_PROXY=http://127.0.0.1:10809
```

`notify.mjs`, `reply.mjs` и `bot.mjs` читают его сами и перезапускают себя с
`HTTP(S)_PROXY` и `NODE_USE_ENV_PROXY=1` (флаг Node 24+; на Node 20/22 прокси не
применится, скрипт предупредит об этом). Пустое значение — прежний прямой маршрут.
Перезапусти бота после правки: Windows — `taskkill /PID <pid из .bot.pid> /F`,
Linux/macOS — `kill <pid из .bot.pid>`, затем `node bot.mjs`.

## 3. Автозапуск и автоуведомления (opencode и DSH)

`.opencode/plugins/telegram-autostart.js` работает сам при старте opencode — и в GUI, и в CLI:

- поднимает `telegram-bot/bot.mjs` отдельным процессом;
- шлёт уведомления в Telegram по событиям сессии: `session.execution.succeeded`
  («✅ Агент закончил»), `session.execution.interrupted` («⏸ Агент остановлен»),
  `session.execution.failed` («❌ Ошибка сессии»). Это события API opencode v2; устаревший
  `session.idle` и несуществующий в v2 `session.error` плагин не слушает;
- уведомление содержательное: задача (title сессии), worktree, ветка, последний
  коммит, список изменённых файлов, выдержка из последнего ответа агента,
  длительность, модель, токены, стоимость, число вызовов инструментов;
- антиспам: не чаще одного уведомления в минуту на сессию и тип события.

| Переменная в `.env` | Что делает |
|---|---|
| `TELEGRAM_NOTIFY=on` | автоуведомления включены (читают плагины opencode и DSH, не скрипты моста) |
| `TELEGRAM_NOTIFY=off` (по умолчанию) | только ручные `notify.mjs` / `reply.mjs` |

- Только в этом репозитории (project-level plugin, opencode грузит `.opencode/plugins/` сам).
- В worktree `.env` не копируется (это состояние владельца): плагин opencode ищет `.env` в
  основном checkout (`project.canonical`) и переиспользует его мост, а свой worktree
  остаётся фильтром peer-сессий — уведомления шлёт только своя сессия.
- DSH не загружает `.opencode/plugins/`; для галереи есть глобальный локальный плагин
  `~/.dsh/local-plugins/dsh-telegram-notify` (подключён через `~/.dsh/cordis.patch.yml`).
  Он слушает `session/event` (`turn/end`) и шлёт через `telegram-bot/notify.mjs` только
  сессии, чей git common-dir — `.git` этого репозитория (main checkout и его worktrees);
  сессии других проектов и субагенты игнорируются. Проверка:
  `node ~/.dsh/local-plugins/dsh-telegram-notify/smoke.mjs`.
- Если `telegram-bot/bot.mjs` или `.env` нет — плагин молча ничего не делает.
- Защита от дублей: pid в `telegram-bot/.bot.pid` + проверка живости процесса.
- Остановить: Windows — `taskkill /PID <число из .bot.pid> /F`; Linux/macOS —
  `kill <число из .bot.pid>`.

## 4. Как агент согласует без компа

1. Агент: `node telegram-bot/notify.mjs "Нужно решение" "Делаем X?" --id q123`
2. Ты в Telegram: жмёшь ✅/⛔ или пишешь `/approve q123` / `/deny q123`.
3. Агент читает `telegram-bot/decisions.jsonl` (последняя строка) и действует.
4. Команды с телефона: `/ping`, `/status` (ветка + коммит + грязные файлы), `/help`.

## 5. Свободные вопросы (не команды)

1. Ты пишешь боту обычный текст → он попадает в `inbox.jsonl`.
2. Агент сам не просыпается: при следующем контакте запускает `node telegram-bot/unread.mjs`.
3. Ответ дублируется через `node telegram-bot/reply.mjs "текст"` (пишется в `outbox.jsonl`).

## 6. Файлы-мост

- `inbox.jsonl` — всё входящее (сообщения и нажатия кнопок).
- `decisions.jsonl` — только решения `{at, by, qid, decision}`.
- `outbox.jsonl` — что агент уже отправил в ответ.
- `.bot.pid` — pid запущенного бота (для защиты от дублей).
- Всё это создаётся автоматически и в git не идёт.

## 7. Безопасность

- Whitelist: отвечает только `TELEGRAM_ALLOWED_CHAT_ID`, чужие чаты молча игнорятся.
- Токен только в `telegram-bot/.env` (не в коде, не в git).
- Секреты (пароли, `ADMIN_PASSWORD`) в чат не слать.
