# 📖 Инструкция по развертыванию Photo Gallery на Ubuntu Server

## Содержание
1. [Подготовка сервера](#1-подготовка-сервера)
2. [Установка Node.js (только runtime)](#2-установка-nodejs-только-runtime)
3. [Клонирование и настройка проекта](#3-клонирование-и-настройка-проекта)
4. [Настройка WebDAV](#4-настройка-webdav)
5. [Настройка Nginx](#5-настройка-nginx)
6. [Настройка SSL](#6-настройка-ssl)
   - [6.5. Настройка Nginx кэширования](#65-настройка-nginx-кэширования-уже-в-nginxconf)
   - [6.6. Ротация логов](#66-ротация-логов-без-неё-диск-кончится)
7. [Настройка systemd](#7-настройка-systemd)
8. [Запуск и проверка](#8-запуск-и-проверка)
9. [Видео в галерее](#9-видео-в-галерее)
10. [CI/CD (GitHub Actions)](#10-cicd-github-actions)
11. [Мониторинг и health](#11-мониторинг-и-health)
12. [Защита периметра авторизации](#12-защита-периметра-авторизации-nginx-rate-limit--fail2ban-289)
    - [12.1. Nginx limit_req для /api/auth](#121-nginx-limit_req-для-apiauth-уже-в-nginxconf)
    - [12.2. Fail2Ban по журналу systemd](#122-fail2ban-по-журналу-systemd-photo-gallery)
    - [12.3. Аварийный сброс 2FA / Passkeys по SSH](#123-аварийный-сброс-2fa--passkeys-по-ssh)

---

## 1. Подготовка сервера

Сервер — **только runtime**: Next.js-бандл собирается на GitHub-раннере, а на VPS
`next build` и `bun install` не выполняются никогда (почему — §10). Поэтому на
сервере нужны Node.js (запустить присланный `server.js`), nginx, ffmpeg/ffprobe,
rsync и git; **bun на сервер не ставится**, он нужен только сборке на раннере.

### 1.1 Обновление системы
```bash
sudo apt update && sudo apt upgrade -y
```

### 1.2 Установка необходимых пакетов
```bash
sudo apt install -y curl git nginx certbot python3-certbot-nginx ffmpeg rsync
```
- `nginx` — reverse proxy, отдаёт статику и кэширует миниатюры (§5).
- `certbot` + `python3-certbot-nginx` — сертификат Let's Encrypt (§6).
- `ffmpeg` — постеры видео и ночной HEVC→H.264 транскод (§9). Без него для таких
  видео нет превью-картинки (запрос постера вернёт `501`), остальная галерея работает.
- `rsync` — им `deploy.yml` синхронизирует `release/` на сервер (§10).
- `git` — чекаут репозитория нужен для `setup-ci-deploy.sh`, `nginx.conf`,
  `photo-gallery.service` и `.env.local`; сам прод-код живёт в `release/`.

Sharp приезжает внутри standalone-бандла готовым бинарником (linux-x64, собран на
раннере), поэтому `build-essential`/`libvips-dev` на сервере не нужны.

### 1.3 Настройка firewall
```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
```

### 1.4 Лимит журнала systemd

Без него journald растёт без границы и однажды забивает диск прода (issue #60).
В репозитории лежит готовый `journald-limit.conf`:
```bash
sudo mkdir -p /etc/systemd/journald.conf.d
sudo cp journald-limit.conf /etc/systemd/journald.conf.d/limit.conf
sudo systemctl restart systemd-journald
```
`Storage=persistent`, `SystemMaxUse=200M`, `SystemMaxFileSize=50M`,
`RuntimeMaxUse=100M` — журнал ограничен 200 МБ, старые записи вытесняются.
Проверка: `journalctl --disk-usage`.

---

## 2. Установка Node.js (только runtime)

Серверу нужен только Node.js, чтобы запускать присланный `server.js`; сборки и
установки зависимостей на сервере нет. Версия — `>=20.9.0` (поле `engines` в
`package.json`); `npm`/`bun` на сервере не нужны.

### 2.1 Установка Node.js 20
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

### 2.2 Проверка установки
```bash
node --version   # должно показать v20.x.x (>=20.9.0)
```

---

## 3. Клонирование и настройка проекта

### 3.1 Создание директории для приложений
```bash
sudo mkdir -p /var/www/apps
sudo chown $USER:$USER /var/www/apps
```

### 3.2 Клонирование репозитория
```bash
cd /var/www/apps
git clone https://github.com/frostiks777/1pgWebGallery.git photo-gallery
cd photo-gallery
```

Этот чекаут — не прод-каталог: прод-код деплой кладёт в `release/` (§10).
`bun install` и `bun run build` здесь **не выполняются** — сборка идёт на раннере.

### 3.3 Создание файла конфигурации
```bash
cp .env.example .env.local
nano .env.local
```

Минимум для WebDAV:
```env
WEBDAV_URL=https://your-cloud.com/remote.php/dav/files/username/
WEBDAV_USERNAME=your-username
WEBDAV_PASSWORD=your-password-or-app-token
PHOTOS_DIR=/Photos

# Gallery access password (optional, gallery is open if not set)
WEBDAV_LOGON_PASSWORD=your-gallery-access-password
```

**Права.** `.env.local` содержит секреты, поэтому не `755` и не «как получилось»:
```bash
# группа www-data — чтобы сервис мог пройти через каталог проекта к release/
# и к самому .env.local (systemd читает EnvironmentFile как root, но Next.js
# на старте тоже ищет .env.local в cwd = release/)
sudo chgrp www-data /var/www/apps/photo-gallery
sudo chmod 750 /var/www/apps/photo-gallery

# сам файл с секретами — только владельцу
sudo chown www-data:www-data /var/www/apps/photo-gallery/.env.local
sudo chmod 600 /var/www/apps/photo-gallery/.env.local
```
Каталог `750` (не `755`: `chmod -R 755` на каталоге проекта раньше выставлял
`.env.local` на чтение всем), файл `600`. `CACHE_DIR` и `release/` создаются
скриптом настройки CI (§3.4) с нужными правами.

### 3.4 Разовая настройка CI/CD
Сервер готовится один раз скриптом из репозитория:
```bash
sudo bash setup-ci-deploy.sh
```
Он создаёт системного пользователя `deploy`, `release/`, `.data/` с нужными
правами, SSH-ключ для GitHub Actions, ставит `rsync` и systemd-юнит из
репозитория. Подробный разбор каждого шага и список секретов — §10.2.

### 3.5 Что дальше
Достаточно запушить в `main` — `deploy.yml` соберёт бандл на раннере, выложит его
в `release/` и перезапустит сервис (§10). Пока в `release/` нет `server.js` (до
первого деплоя), сервис не стартует — это ожидаемо.

> Сборка на сервере больше не выполняется, поэтому swap под `next build` здесь не
> нужен. Если сборка падает по памяти — это память раннера GitHub Actions, а не VPS.

---

## 4. Настройка WebDAV

### 4.1 Для Nextcloud
1. Войдите в Nextcloud
2. Перейдите в Settings → Security
3. Создайте App Password
4. Используйте App Password вместо основного пароля

**URL формат:**
```
https://your-nextcloud.com/remote.php/dav/files/USERNAME/
```

### 4.2 Для ownCloud
```
https://your-owncloud.com/remote.php/dav/files/USERNAME/
```

### 4.3 Для Yandex.Disk
```
WEBDAV_URL=https://webdav.yandex.com/
WEBDAV_USERNAME=your-email@yandex.com
WEBDAV_PASSWORD=your-password
```

### 4.4 Для Box.com
```
WEBDAV_URL=https://dav.box.com/dav/
```

---

## 5. Настройка Nginx

Конфиг не пишется руками и не копируется из этого документа: канонический файл —
**[`nginx.conf`](./nginx.conf)** в корне репозитория. Он уже учитывает пути `release/`
(а не git-чекаута), кэш миниатюр и cookie в ключе кэша. Ставится он скриптом:

### 5.1 Установка конфигурации
```bash
sudo bash setup-nginx.sh
```

Скрипт спрашивает домен, ставит nginx/logrotate при необходимости, подменяет
`your-domain.com` в `nginx.conf`, сначала поднимает временный HTTP-конфиг для выпуска
сертификата, затем устанавливает полный конфиг и настраивает `logrotate` (§6.6).
Он же создаёт каталог `/var/cache/nginx/images`.

### 5.2 Что важно знать о конфиге

Не редактируйте `/etc/nginx/sites-available/photo-gallery` вслепую — правьте
`nginx.conf` в репозитории и перезапускайте `setup-nginx.sh`. Ключевые места файла:

- `root .../release/public` и `alias .../release/.next/static/` — статика отдаётся из
  каталога релиза, который перезаписывает деплой (§10). Без этих путей после первого
  деплоя JS/CSS/шрифты отдают 404 при живом Next.js.
- `location ^~ /_next/static/` — модификатор `^~` оставлен намеренно: он снимает
  приоритет regex-локации статики для всего `/_next/static/`. Исторически это
  чинило 404 на шрифтах `.woff2`; сейчас `woff|woff2` из regex уже исключены
  (`nginx.conf`, блок `\.(jpg|jpeg|png|gif|webp|ico|svg)$`), но `^~` сохранили
  как страховку для остальной статики Next.
- `location /api/images` — кэш миниатюр и `access_log off`; все заголовки продублированы
  из `/api/`, потому что этот префикс перебивает общий (детали — §6.5).
- `proxy_cache_path ... max_size=1g` — не `10g`: раздел прод-VPS 20 ГБ (issue #27).
- `map $http_cookie $gallery_auth_token` + `proxy_cache_key "v3:..."` — cookie в ключе
  кэша, иначе авторизованный ответ уходит анонимному клиенту (issue #91, §6.5).

### 5.3 Активация (если конфиг ставился вручную)
```bash
sudo ln -sf /etc/nginx/sites-available/photo-gallery /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

> Скрипт `setup-ci-deploy.sh` (§10.2) дополнительно патчит пути nginx, если на сервере
> осталась старая конфигурация, где статика отдавалась из корня чекаута.

---

## 6. Настройка SSL

> `setup-nginx.sh` (§5.1) спрашивает про SSL и сам выпускает сертификат через
> `certbot --nginx` вместе с установкой полного конфига. Шаги ниже — если SSL
> настраивается отдельно.

### 6.1 Получение SSL сертификата (Let's Encrypt)
```bash
sudo certbot --nginx -d your-domain.com
```

### 6.2 Автоматическое обновление
```bash
sudo certbot renew --dry-run
```

---

### 6.5. Настройка Nginx кэширования (уже в nginx.conf)

> Кэш миниатюр уже настроен в каноническом [`nginx.conf`](./nginx.conf) и ставится
> `setup-nginx.sh` (§5). Этот раздел объясняет неочевидные решения, чтобы их не сломали
> при правке конфига; копировать код отсюда в `/etc/nginx` не нужно.

#### 6.5.1 Что именно настроено

- `proxy_cache_path /var/cache/nginx/images levels=1:2 keys_zone=images_cache:10m
  max_size=1g inactive=7d use_temp_path=off;` — **вне** блока `server` (контекст `http`).
- отдельная `location /api/images` **перед** общим `location /api/`, потому что префикс
  `/api/images` длиннее: `access_log off`, `proxy_cache images_cache`,
  `proxy_cache_valid 200 7d`, ключ `v3:...$gallery_auth_token`.
- `map $http_cookie $gallery_auth_token` — извлечение cookie `gallery-auth` (дефис в имени
  cookie нельзя прочитать через `$cookie_*`).

Таблица параметров `proxy_cache_path`:

| Параметр | Значение | Почему |
|---|---|---|
| `max_size` | `1g` | На типовом VPS раздел 20 ГБ. Прежние `10g` — это не «с запасом», а способ съесть весь раздел (issue #27): `max_size` ограничивает только размер кэша, но не свободное место на диске |
| `inactive` | `7d` | Миниатюры не меняются, но и хранить месяцами незачем: 7 дней достаточно для любого повторного запроса |
| `keys_zone` | `10m` | Метаданные в памяти. ~80k ключей при 128k записей кэша — достаточно |
| `use_temp_path=off` | — | Пишем сразу в конечный путь, без промежуточного `/var/cache/nginx/tmp` |

Пять требований, которые нельзя нарушать:

1. **Все шесть `proxy_set_header` обязательны.** Префикс `/api/images` длиннее `/api/` и перебивает его, поэтому заголовки не наследуются. `getClientIp` в `src/proxy.ts` читает сначала `X-Real-IP`, затем последний хоп `X-Forwarded-For`; без обоих заголовков ip становится `'unknown'` у всех гостей сразу, и rate-limit (`API_RATE_LIMIT`, по умолчанию 3000/мин) достаётся общему бакету.
2. **`access_log off` обязателен.** Иначе каждый запрос миниатюры пишется в лог. На проде логи только этого сайта занимали 79 МБ и росли без ротации (issue #9).
3. **`add_header` внутри location ПОЛНОСТЬЮ заменяет унаследованные от `server {}`.** Если в локации есть хоть один `add_header`, HSTS из блока `server` перестаёт отдаваться для этого пути. Поэтому HSTS продублирован явно.
4. **Буферизацию здесь не выключать.** В `location /api/` стоит `proxy_buffering off` — это нужно для стриминга видео, но для кэширования ответ должен буферизоваться.
5. **Cookie обязан быть в ключе кэша — и извлекать его нужно через `map`.** Иначе первый авторизованный `200` (запрос с паролем) ложится под общим ключом и отдаётся анонимному клиенту до 7 суток (#91). `$cookie_gallery_auth` для этой роли **не подходит**: переменные nginx не содержат дефис, поэтому она читает cookie `gallery_auth`, которого приложение не ставит, и в ключ попадает пустая строка у всех. В `map` символ `;` записан как `\x3b`, потому что литеральная `;` завершает директиву даже внутри регулярного выражения (`invalid number of the map parameters`). Префикс `v3:` обязателен: без него анонимный запрос (пустой cookie) вычислил бы ровно старый ключ и получил бы уже закэшированные байты. С префиксом все записи старого формата становятся недостижимы сразу, ещё до чистки.

`Cache-Control` добавлять не нужно: приложение само отдаёт `public, max-age=31536000, immutable`
(`src/app/api/images/route.ts`), а второй заголовок с тем же именем только собьёт клиентский кэш.

#### 6.5.2 Создание директории кэша
`setup-nginx.sh` создаёт её сам; вручную — если конфиг ставили без скрипта:
```bash
sudo install -d -m 755 -o www-data -g www-data /var/cache/nginx/images
```

#### 6.5.3 Перезапуск Nginx и очистка кэша

После правки `proxy_cache_key` старые записи недействительны, но занимают место до
`inactive=7d`. Удалите их вместе с reload:

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo rm -rf /var/cache/nginx/images/*
```

Префикс `v3:` в ключе делает старые записи недостижимыми и без чистки, поэтому
порядок команд не критичен; чистка нужна, чтобы не держать мёртвые файлы неделю.

#### 6.5.4 Проверка, что кэш работает

```bash
# Первый запрос — MISS, второй — HIT
curl -sI 'https://<домен>/api/images?path=<файл>' | grep -i x-cache-status
curl -sI 'https://<домен>/api/images?path=<файл>' | grep -i x-cache-status

# Размер кэша на диске
sudo du -sh /var/cache/nginx/images
```

С включённым паролем обязательна вторая половина проверки — ключ кэша
действительно различает клиентов:

```bash
# другой токен cookie не должен получить HIT с фото
curl -sI -H 'Cookie: gallery-auth=deadbeef' \
  'https://<домен>/api/images?path=<файл>' | grep -iE 'x-cache-status|content-type'
```

Ожидаемо `X-Cache-Status: MISS` и `image/png` (1×1 placeholder с `no-store`), а не
`HIT` с `image/webp`. Если приходит `HIT` — ключ всё ещё общий, смотреть `map` и имя
cookie в `src/lib/auth.ts`.

Если в ответе нет заголовка `X-Cache-Status`, значит на сервере старая версия
конфига — `nginx -T | grep -A5 'location /api/images'`.

#### 6.5.5 Очистка кэша (при необходимости)
```bash
# Кэш nginx
sudo rm -rf /var/cache/nginx/images/*

# Миниатюры приложения — плоские *.webp прямо в CACHE_DIR (не подкаталог!)
sudo find /var/www/apps/photo-gallery/.data -maxdepth 1 -name '*.webp' -delete
```

> Не трогайте `/var/www/apps/photo-gallery/.data/dir-meta/` — это скрытые фото,
> отметки панорам и обложки, то есть настройки владельца, а не кэш. Подкаталоги
> `focus/` и `transcoded/` — производный кэш, их удалять безопасно (пересоздадутся),
> но `transcoded/` потом придётся прогревать заново ночным транскодом (§9.6).
> Прежняя версия этой секции предлагала чистить `.cache/images` и `.data/thumbs` —
> таких путей в коде нет: миниатюры лежат плоскими файлами в `CACHE_DIR`.

---

### 6.6. Ротация логов (без неё диск кончится)

На проде конфиг `/etc/logrotate.d/nginx` лежал, но **пакета `logrotate` в системе
не было** — `logrotate: command not found`. Ротация не выполнялась ни разу, логи
росли неограниченно, пока не съели свободное место (issue #9, #27).

#### 6.6.1 Установка пакета

```bash
command -v logrotate || sudo apt install -y logrotate
```

#### 6.6.2 Установка конфига

```bash
sudo cp logrotate-photo-gallery.conf /etc/logrotate.d/photo-gallery
sudo logrotate -d /etc/logrotate.d/photo-gallery     # проверка, ничего не делает
```

`logrotate-photo-gallery.conf` лежит в корне репозитория. Он ротирует только
логи этого сайта; `/var/log/nginx/access.log` на этой же машине принадлежит
дефолтному vhost и сюда не относится.

#### 6.6.3 Ротация вместо reload

В `postrotate` используется `kill -USR1` по `/run/nginx.pid`. Это reopen: nginx
закрывает старые файловые дескрипторы и открывает новые, не трогая конфиг и не
рвёт активные соединения. `systemctl reload nginx` здесь не нужен.

#### 6.6.4 Проверка

```bash
sudo logrotate -f /etc/logrotate.d/photo-gallery
ls -la /var/log/nginx/ | grep photo-gallery     # должны появиться .1 или .gz
```

---

## 7. Настройка systemd

Юнит-файл — **[`photo-gallery.service`](./photo-gallery.service)** в корне репозитория;
копировать его из этого документа не нужно. `setup-ci-deploy.sh` (§10.2) ставит его сам.

### 7.1 Ключевые факты юнита

| Параметр | Значение | Почему |
|---|---|---|
| `WorkingDirectory` | `/var/www/apps/photo-gallery/release` | деплой перезаписывает `release/` целиком; прод-код живёт там, а не в git-чекауте |
| `ExecStart` | `/usr/bin/node server.js` | запускается готовый standalone-бандл; `next build`/`next start` на сервере не выполняются |
| `CACHE_DIR` | `/var/www/apps/photo-gallery/.data` | состояние и кэш вне `release/`, иначе `rsync --delete` сотрёт их при деплое |
| `NODE_OPTIONS` | `--max-old-space-size=512` | 4096 было под сборку, которая теперь на раннере; на боксе 823 МБ RAM heap ограничен |
| `EnvironmentFile` | `/var/www/apps/photo-gallery/.env.local` | реальный файл с секретами; в `release/` лежит symlink на него |
| `User`/`Group` | `www-data` | у сервиса нет root-прав |
| Логи | `StandardOutput=journal`, `SyslogIdentifier=photo-gallery` | `journalctl -u photo-gallery` |

Полный текст со всеми лимитами (`Restart=on-failure`, `TimeoutStartSec`, `LimitNOFILE`,
`NoNewPrivileges`, `PrivateTmp`) — в файле; менять его нужно в репозитории, а не руками
на сервере.

### 7.2 Установка/обновление юнита
```bash
sudo cp /var/www/apps/photo-gallery/photo-gallery.service /etc/systemd/system/photo-gallery.service
sudo systemctl daemon-reload
```

### 7.3 Права доступа
Не `chmod -R 755` (так `.env.local` и каталог с ним становились читаемыми всем):
```bash
# каталог проекта: группа www-data и 750, чтобы сервис проходил к release/
sudo chgrp www-data /var/www/apps/photo-gallery
sudo chmod 750 /var/www/apps/photo-gallery

# состояние и кэш — принадлежат сервису, вне release/
sudo chown -R www-data:www-data /var/www/apps/photo-gallery/.data
sudo chmod 750 /var/www/apps/photo-gallery/.data

# файл с секретами — только владельцу
sudo chown www-data:www-data /var/www/apps/photo-gallery/.env.local
sudo chmod 600 /var/www/apps/photo-gallery/.env.local
```
`release/` создаётся `setup-ci-deploy.sh` с правами `deploy:www-data 2775` (§10.2).

### 7.4 Активация сервиса
```bash
sudo systemctl daemon-reload
sudo systemctl enable photo-gallery
sudo systemctl start photo-gallery
```
До первого деплоя `release/server.js` ещё нет — `start` завершится ошибкой, это ожидаемо:
`Restart=on-failure` подождёт первый пуш.

---

## 8. Запуск и проверка

### 8.1 Проверка статуса
```bash
sudo systemctl status photo-gallery
```

### 8.2 Проверка логов
```bash
# Логи сервиса
sudo journalctl -u photo-gallery -f

# Логи Nginx
tail -f /var/log/nginx/photo-gallery.access.log
```

### 8.3 Проверка работы
```bash
# Публичный health-эндпоинт: не требует bearer-токена, отдаёт JSON со
# статусом и состоянием WebDAV (503, если WebDAV недоступен)
curl -fsS http://localhost:3000/api/health

# Через nginx
curl -fsS https://your-domain.com/api/health
```
Не проверяйте через `/api/photos`: с заданным `API_SECRET_TOKEN` любой API-маршрут
(кроме `/api/health`) ответит `401` без заголовка `Authorization`.

---

## 9. Видео в галерее

Если рядом с фото лежит видео с тем же именем файла (например `IMG_1.jpg` и
`IMG_1.mp4`), при наведении на постер (и при открытии в просмотрщике)
галерея проигрывает само видео — как обычный `<video>` в браузере, с
перемоткой (seek) без загрузки всего файла целиком. Видео без пары-фото
(само по себе) тоже отображается в галерее — под статичной превью-картинкой,
извлечённой из кадра видео (см. §9.2).

### 9.1 Как это работает — воспроизведение
- Наведение на карточку в сетке (после короткой задержки, чтобы курсор,
  просто скользящий мимо, не запускал видео) и открытие в просмотрщике
  проигрывают исходный видеофайл напрямую через `/api/video-stream`.
- Для WebDAV-режима это честный проксирующий стрим: браузер шлёт
  `Range`-запросы (для перемотки/буферизации), сервер читает только нужный
  диапазон байт с WebDAV-хранилища и передаёт его потоково — **весь файл
  никогда не загружается в память целиком**, поэтому даже видео на
  несколько сотен мегабайт не создают риска для сервера с 1 ГБ ОЗУ.
- Для демо-режима (`public/demo-photos/`) запрос просто перенаправляется
  (307) на статический путь — раздачу `Range`-запросов для таких файлов
  берёт на себя сам Next.js/nginx, без какого-либо дополнительного кода.
- Никакой генерации на лету здесь нет: ffmpeg для самого воспроизведения не
  используется, поэтому наведение мышкой не создаёт нагрузку на CPU. Если для
  видео уже готов ночной H.264-транскод (§9.6), `/api/video-stream` прозрачно
  отдаёт его вместо оригинала — с точки зрения браузера это тот же поток.
- Расход — только сетевой трафик на реально просмотренную часть видео.

### 9.2 Как это работает — статичный постер
- Для видео **без пары-фото** галерея всё равно показывает превью-картинку
  (не проигрыватель) до наведения — один кадр, извлечённый через ffmpeg
  **с первого keyframe, то есть с секунды 0** (`POSTER_AT_SECONDS = 0` в
  `src/lib/ffmpeg.ts`). Так ffmpeg не декодирует длинный GOP ради точного
  кадра: постера с чёрным/титульным первым кадром это не исключает, но на
  миниатюре это косметика, а 10 секунд единственного ядра — нет.
- Этот постер кэшируется точно так же, как обычные превью фото: сначала
  локальный диск (`.data/`), затем рядом с исходником — `.thumbs-v2/` в папке
  на WebDAV (или в `public/.../.thumbs-v2/` в демо-режиме).
- Одновременно на сервере выполняется только **одна** задача ffmpeg — это
  специально сделано, чтобы всплеск запросов в галерее не перегрузил
  однoядерный VPS.
- Если ffmpeg не установлен, у таких видео просто не будет превью-картинки
  (`501` в ответ на запрос превью) — остальная галерея не затрагивается.

### 9.3 Требования
- **ffmpeg/ffprobe** должны быть установлены (см. §1.2: `sudo apt install -y ffmpeg`)
  — они нужны для постеров «осиротевших» видео (§9.2) и для ночного транскода
  HEVC→H.264 (§9.6). Само воспроизведение (§9.1) ffmpeg не использует.

### 9.4 Настройка (необязательно)
Переменная окружения для постеров — можно не задавать, есть разумное значение по умолчанию:

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `VIDEO_PREVIEW_MAX_MB` | `300` | Видео больше этого размера не растрируются по запросу (защита CPU/диска от случайно огромного файла). Запрос постера получает не ошибку, а PNG-заглушку с иконкой Play и код `200`; настоящий кадр появится после пакетной генерации (`POST /api/images/generate` — она качает файл без этого лимита). Плэйбек лимит не ограничивает. На проде значение по умолчанию — 300 |

### 9.5 Очистка «осиротевших» постеров
При запуске полной (по всей галерее, а не по одной папке) генерации превью через `/api/images/generate`
(см. кнопку в интерфейсе) заодно удаляются и постеры для видео, которые
с тех пор были удалены или переименованы — так же, как это уже происходит
для обычных фото-миниатюр.

### 9.6 HEVC и ночной транскод

Chrome на Windows не декодирует HEVC (H.265), а телефоны и камеры часто пишут
именно его: постер есть, а при открытии браузер показывает «видео не
воспроизводится» и предлагает скачать файл. Для таких видео есть офлайн-транскод
в H.264: он платит цену один раз и кладёт результат в **локальный** кэш
`$CACHE_DIR/transcoded/`, а не рядом с исходником.

- Запуск: `POST /api/video-transcode` с телом
  `{ "path": "2026.08.Thailand", "limit": 10 }` (`path` — относительно
  `PHOTOS_DIR`, `limit` от 1 до 200). Статус — `GET /api/video-transcode`.
- Результат: `$CACHE_DIR/transcoded/<md5 пути и mtime>.mp4` — **локальный
  диск**, не WebDAV: квота хранилища на проде исчерпана и отвечает
  `507 Insufficient Storage`. `/api/video-stream` сам отдаёт этот файл вместо
  оригинала, пока mtime источника совпадает; заменённое видео получает новый
  ключ и старый транскод не используется.
- H.264-файлы пропускаются, уже готовые — тоже, поэтому повторный запуск дешёвый.
- Одновременно работает один ffmpeg (общий слот с постерами), поэтому запускать
  лучше ночью.

Стоимость на прод-ядре: замер #184 дал **438 с** на 13-секундный 4K Main10 клип
(~9,5 ч CPU на папку из 78 видео), выход ~2 МБ на ролик. Прежняя оценка в этой
секции — «~2 минуты на боксе с 2 ядрами» — этому замеру противоречит:
**расхождение, уточнить у владельца**. Ночная порция из 12 видео при 438 с/ролик —
порядка 1,5 ч (оценка).

**Расписания в репозитории нет.** Маршрут не планирует сам себя: таймер
настраивается вручную — cron или systemd timer на сервере. Пример cron
(локальный вызов проходит **без cookie**: Next заполняет `X-Forwarded-For` из
сокета даже для локального запроса, а маршрут пускает его, только если последний
хоп явно loopback — `127.0.0.1`/`::1`; снаружи нужен cookie, иначе `401`, #254):

```cron
10 3 * * * curl -s -X POST http://127.0.0.1:3000/api/video-transcode \
  -H 'content-type: application/json' -d '{"limit":12}' >/dev/null
```

---

## 10. CI/CD (GitHub Actions)

С `.github/workflows/deploy.yml` пуш в `main` сам собирает и выкладывает
проект — сервер больше никогда не запускает `next build`, а значит проблема
«сборка виснет / OOM-killer убивает next-server» из раздела
[«Решение проблем»](#-решение-проблем) для автодеплоя уже не актуальна: сборка
идёт на раннерах GitHub (там памяти с избытком), а на сервер приезжает уже
готовый standalone-бандл (`server.js` + минимальный `node_modules` +
`.next/static` + `public`).

### 10.1 Как это устроено

- Каталог `/var/www/apps/photo-gallery` — обычный git-чекаут. Он нужен для
  `setup-ci-deploy.sh`, `nginx.conf`, `photo-gallery.service` и `.env.local`;
  прод-код в нём не собирается и не исполняется (см. «Обновление приложения»
  ниже про ручной откат).
- `/var/www/apps/photo-gallery/release/` — **отдельный** каталог, которым
  полностью владеет деплой: workflow перезаписывает его целиком (`rsync
  --delete`) при каждом пуше. Ничего, что должно пережить деплой, туда не
  кладём.
- `.env.local` остаётся на прежнем месте, `/var/www/apps/photo-gallery/.env.local`
  — сам файл деплой не трогает. Next.js на старте ищет `.env.local` в своей
  текущей директории (`release/`), поэтому там лежит **symlink** на абсолютный
  путь `/var/www/apps/photo-gallery/.env.local` (его создаёт
  `setup-ci-deploy.sh`), а не копия; `rsync --delete` его не трогает (см.
  `--exclude` в `deploy.yml`). systemd's `EnvironmentFile=` тоже указывает на
  настоящий файл — оба механизма подстраховывают друг друга.
- Кэш миниатюр (`CACHE_DIR`) вынесен в `/var/www/apps/photo-gallery/.data`
  — тоже вне `release/`, чтобы не терять его на каждом деплое.
- `photo-gallery.service` обновлён: `WorkingDirectory=.../release`,
  `ExecStart=/usr/bin/node server.js` вместо `bunx next start`.
- nginx раньше отдавал `/_next/static/`, `/demo-photos/` и корень `public/`
  напрямую с диска (`alias`/`root` на `/var/www/apps/photo-gallery/...`,
  мимо Node — так быстрее). Эти пути надо было перевести на `release/...`,
  иначе всё, что отдавал сам nginx, превращается в 404 при живом и
  здоровом Next.js. `setup-ci-deploy.sh` патчит это автоматически.

### 10.2 Разовая настройка сервера

Выполняется один раз, до первого пуша в `main`. Практически всё это делает
`sudo bash setup-ci-deploy.sh` (§3.4); шаги ниже — что именно он настраивает, на
случай ручной установки или проверки.

**Пользователь для деплоя** (без root, только рестарт нужного сервиса):
```bash
# --shell /bin/bash, а не nologin по умолчанию у --system: rsync и
# systemctl restart выполняются по SSH КАК КОМАНДЫ, а nologin печатает
# "not available" в stdout — rsync принимает это за начало протокола и падает
# с "protocol version mismatch -- is your shell clean?".
sudo adduser --system --group --home /home/deploy --shell /bin/bash deploy
sudo usermod -s /bin/bash deploy   # если пользователь уже создан старой версией скрипта
sudo usermod -aG www-data deploy

# разрешаем этому пользователю без пароля только рестарт/статус этого сервиса
echo 'deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart photo-gallery, /usr/bin/systemctl is-active --quiet photo-gallery' \
  | sudo tee /etc/sudoers.d/photo-gallery-deploy
sudo visudo -cf /etc/sudoers.d/photo-gallery-deploy   # проверка синтаксиса
```

**Каталог для релиза** (владелец — `deploy`, группа `www-data`, чтобы сервис
под `www-data` мог читать):
```bash
sudo mkdir -p /var/www/apps/photo-gallery/release
sudo chown deploy:www-data /var/www/apps/photo-gallery/release
sudo chmod 2775 /var/www/apps/photo-gallery/release
```

**Каталог состояния и кэша** (`CACHE_DIR` — миниатюры, `dir-meta`, `focus`,
`transcoded`; **вне `release/`**, иначе `rsync --delete` сотрёт его при деплое):
```bash
sudo mkdir -p /var/www/apps/photo-gallery/.data
sudo chown www-data:www-data /var/www/apps/photo-gallery/.data
sudo chmod 750 /var/www/apps/photo-gallery/.data
```

**SSH-ключ** (генерируется один раз, приватная часть уходит в секрет GitHub,
публичная — на сервер):
```bash
ssh-keygen -t ed25519 -f deploy_key -N "" -C "github-actions-deploy"
sudo mkdir -p /home/deploy/.ssh
sudo tee -a /home/deploy/.ssh/authorized_keys < deploy_key.pub
sudo chown -R deploy:deploy /home/deploy/.ssh
sudo chmod 700 /home/deploy/.ssh && sudo chmod 600 /home/deploy/.ssh/authorized_keys
# приватный deploy_key (без .pub) пойдёт в секрет DEPLOY_SSH_KEY — см. ниже,
# после чего его стоит удалить с диска
```

**Обновить unit-файл** (обычное обновление, как в §7 — этот шаг деплой не
автоматизирует, он про инфраструктуру, а не про код приложения):
```bash
sudo cp /var/www/apps/photo-gallery/photo-gallery.service /etc/systemd/system/photo-gallery.service
sudo systemctl daemon-reload
```
Пока в `release/` ещё нет `server.js` (до первого деплоя), сервис не сможет
стартовать — это ожидаемо, `Restart=on-failure` просто подождёт первый пуш.

**`.env.local` в `release/`** (иначе Next.js не найдёт реальные `WEBDAV_*`
и молча откатится в demo-режим):
```bash
sudo ln -sf /var/www/apps/photo-gallery/.env.local /var/www/apps/photo-gallery/release/.env.local
```

**nginx** (если `/_next/static/`, `/demo-photos/` или корень `public/`
отдаются самим nginx, а не проксируются в Node — проверьте свой
`/etc/nginx/sites-available/photo-gallery` на такие `alias`/`root`):
```bash
sudo sed -i \
  -e 's#/var/www/apps/photo-gallery/\.next/static/#/var/www/apps/photo-gallery/release/.next/static/#g' \
  -e 's#/var/www/apps/photo-gallery/public/demo-photos/#/var/www/apps/photo-gallery/release/public/demo-photos/#g' \
  -e 's#root /var/www/apps/photo-gallery/public;#root /var/www/apps/photo-gallery/release/public;#g' \
  /etc/nginx/sites-available/photo-gallery
sudo nginx -t && sudo systemctl reload nginx
```
`setup-ci-deploy.sh` делает оба шага выше сам (шаги 7 и в конце шага 3) —
это на случай ручной настройки или если скрипт не нашёл файлы по
стандартным путям.

**Приоритет location для `/_next/static/`** (если шрифты `.woff2` из
`_next/static/media/` отдают 404, а сами файлы на диске есть — значит
regex-локация для картинок ниже (`~* \.(jpg|...|woff2)$`) перехватывает
их первой, так как в nginx regex-локации приоритетнее префиксных; чинится
модификатором `^~` и исключением woff/woff2 из regex-блока — шрифты и так
кэшируются в блоке `/_next/static/`):
```bash
sudo sed -i \
  -e 's#location /_next/static/ {#location ^~ /_next/static/ {#' \
  -e 's#\.(jpg|jpeg|png|gif|webp|ico|svg|woff|woff2)\$#\.(jpg|jpeg|png|gif|webp|ico|svg)\$#' \
  /etc/nginx/sites-available/photo-gallery
sudo nginx -t && sudo systemctl reload nginx
```
`setup-ci-deploy.sh` делает это сам тоже (шаг 7, отдельный проход после
патча путей).

**Секреты и переменные репозитория** (Settings → Secrets and variables → Actions).
Деплой (`deploy.yml`):

| Имя | Тип | Значение |
|---|---|---|
| `DEPLOY_HOST` | secret | IP или домен сервера, например `vds2952713...` |
| `DEPLOY_PORT` | secret | порт SSH, если не 22 (необязательно) |
| `DEPLOY_USER` | secret | `deploy` |
| `DEPLOY_PATH` | secret | `/var/www/apps/photo-gallery/release` |
| `DEPLOY_SSH_KEY` | secret | содержимое приватного `deploy_key` целиком |

Health-мониторинг (`health.yml`, §11):

| Имя | Тип | Значение |
|---|---|---|
| `APP_URL` | **variable** (не секрет) | публичный URL, например `https://ap-p-g.duckdns.org` |
| `TELEGRAM_BOT_TOKEN` | secret | токен бота для алертов |
| `TELEGRAM_ALLOWED_CHAT_ID` | secret | chat id, куда приходит алерт |

После этого — пуш в `main` (или запуск workflow вручную, вкладка Actions →
Build & Deploy → Run workflow) соберёт и выложит проект, а
`sudo systemctl status photo-gallery` покажет `active (running)`.

---

## 11. Мониторинг и health

### 11.1 `/api/health`

Публичный эндпоинт (`src/app/api/health/route.ts`):

- **не требует bearer-токена** даже при заданном `API_SECRET_TOKEN` — внешнему
  монитору не нужен секрет; rate-limit к нему при этом применяется;
- отдаёт `Cache-Control: no-store`, чтобы CDN/браузер не закэшировали «ok»;
- проверяет WebDAV дешёвым `stat` по `PHOTOS_DIR` с таймаутом 5 с;
- `200 {"status":"ok","webdav":"ok"}` — всё хорошо; в демо-режиме
  `{"status":"ok","webdav":"not_configured"}`;
- `503 {"status":"degraded","webdav":"error"}` — приложение живо, но WebDAV
  недоступен. Именно `503`, а не `200`: «ok» при мёртвом хранилище делал бы
  проверку бесполезной (issue #166).

Проверка руками:
```bash
curl -fsS https://your-domain.com/api/health
```

### 11.2 GitHub Actions health-check

`.github/workflows/health.yml` запускается по cron `*/15 * * * *` (и вручную
через `workflow_dispatch`) на раннере GitHub, а не на VPS — поэтому проверяет
публичный URL, а не локальный порт:

- `APP_URL` — переменная репозитория (не секрет), цель проверки;
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_CHAT_ID` — секреты; при коде не `200`
  workflow шлёт сообщение в Telegram и падает с `::error::`;
- если переменная или секреты не заданы, job падает с понятной ошибкой, а не
  остаётся зелёным.

Проверить прогоны: вкладка Actions → «Health check». Он **дополняет** внешний
uptime-монитор (A1.10), а не заменяет его: cron у GitHub может запаздывать на
минуты.

---

## 🔧 Полезные команды

### Управление сервисом
```bash
sudo systemctl status photo-gallery    # Статус
sudo systemctl restart photo-gallery   # Перезапуск
sudo systemctl stop photo-gallery      # Остановка
sudo systemctl start photo-gallery     # Запуск
```

### Обновление приложения

Обычный путь — `git push` в `main`: GitHub Actions соберёт бандл на раннере,
выложит в `release/` и перезапустит сервис (§10). **Ни `bun install`, ни
`next build` на сервере не выполняются** — это возвращает OOM-киллы, от которых
уходили.

Ручной откат/восстановление, если CI недоступен: собрать бандл на другой машине
(или дождаться зелёного CI) и выложить его в `release/` тем же способом, что
`deploy.yml` (rsync `release/` → `DEPLOY_PATH`), затем
`sudo systemctl restart photo-gallery`. Откат к предыдущей версии — вернуть
предыдущий коммит в `main`; `release/` перезапишется целиком при следующем деплое.

### Просмотр логов
```bash
sudo journalctl -u photo-gallery -f              # Реальное время
sudo journalctl -u photo-gallery -n 100          # Последние 100 строк
sudo journalctl -u photo-gallery --since "1h"    # За последний час
```

---

## 12. Защита периметра авторизации (Nginx rate-limit + Fail2Ban, #289)

Встроенный rate-limiter в `src/proxy.ts` (`API_AUTH_RATE_LIMIT`, по умолчанию 10/мин на IP)
отсекает перебор на уровне Node.js, но при флуде запросы всё равно доходят до приложения.
Два лёгких слоя на VPS (практически 0 МБ RAM) режут перебор раньше:

### 12.1. Nginx `limit_req` для `/api/auth` (уже в `nginx.conf`)

В каноническом [`nginx.conf`](./nginx.conf) уже прописаны `limit_req_zone ... zone=gallery_auth:5m rate=5r/m;`
и отдельный блок `location /api/auth` (`burst=5 nodelay`, статус `429`) с пробросом `X-Real-IP` и
`X-Forwarded-For` (чтобы `src/proxy.ts` и лог `[AUTH FAILURE]` видели реальный адрес клиента).
Руками в `/etc/nginx/` ничего дописывать не нужно — обновите конфиг из репозитория (`setup-nginx.sh` §5) и проверьте:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

### 12.2. Fail2Ban по журналу `systemd` (`photo-gallery`)

Все неудачные попытки входа (пароль, TOTP, Passkey) пишутся в `journald` строкой вида:
`[AUTH FAILURE] IP: <ip> | UA: ...`

1. Установить `fail2ban`:
```bash
sudo apt install -y fail2ban
```

2. Создать фильтр `/etc/fail2ban/filter.d/photo-gallery-auth.conf`:
```ini
[Definition]
failregex = ^.*\[AUTH FAILURE\] IP: <HOST>\s*\|.*$
ignoreregex =
```

3. Создать jail `/etc/fail2ban/jail.d/photo-gallery.local`:
```ini
[photo-gallery-auth]
enabled   = true
backend   = systemd
journalmatch = _SYSTEMD_UNIT=photo-gallery.service
filter    = photo-gallery-auth
port      = http,https
maxretry  = 5
findtime  = 10m
bantime   = 1h
bantime.increment = true
bantime.maxtime   = 24h
```

4. Включить и проверить:
```bash
sudo systemctl enable --now fail2ban
sudo fail2ban-client status photo-gallery-auth
```

### 12.3. Аварийный сброс 2FA / Passkeys по SSH

Привязанные Passkey-ключи и TOTP-секрет хранятся в `CACHE_DIR/auth/credentials.json`
(`/var/www/apps/photo-gallery/.data/auth/credentials.json`, права `0600`, вне `release/` —
переживают деплой).

Если потерян доступ и к устройству с Passkey, и к приложению 2FA:

```bash
sudo rm -f /var/www/apps/photo-gallery/.data/auth/credentials.json
```

После удаления файла (перезапуск сервиса не обязателен) снова работает вход по
`WEBDAV_LOGON_PASSWORD` из `.env.local`, через который можно заново привязать Passkey и TOTP.

---

## 🐛 Решение проблем

### Ошибка: script "build" was terminated by SIGKILL

**Причина:** нехватка памяти. На сервере эта сборка больше не выполняется — если
ошибка пришла из GitHub Actions, это память раннера (серверный VPS тут ни при
чём); локально `bun run build` уже поднимает heap до 4096 МБ (`NODE_OPTIONS` в
`package.json`).

**Решение:** смотреть лог шага Build в Actions. Серверный swap не нужен — сборка
перенесена на раннер именно из-за OOM на VPS.

### Проблема: 502 Bad Gateway
**Решение:**
1. Проверьте запущен ли сервис: `sudo systemctl status photo-gallery`
2. Проверьте порт: `sudo netstat -tlnp | grep 3000`

### Проблема: Нет демо-фото
**Решение:** В демонстрационном режиме фото загружаются из `/public/demo-photos/`. Для работы с WebDAV настройте переменные окружения.

---

## 📊 Минимальные требования (фактический прод)

| Параметр | Значение |
|---|---|
| RAM | **823 МБ** (замер прод-бокса; сборка на сервере не выполняется, heap сервиса ограничен 512 МБ) |
| CPU | **1 ядро** |
| Disk | **20 ГБ** (прод-раздел; свободно ~5 ГБ) |
| OS | Ubuntu (в INSTALL.md — 22.04; точная версия прод-бокса не зафиксирована — **уточнить у владельца**) |

Инстанс на https://ap-p-g.duckdns.org/ работает на этой конфигурации: сборка идёт
на раннере GitHub Actions, поэтому «минимум» определяется не сборкой, а
nginx + Node + `.data` (миниатюры и транскоды).

---

Готово! 🎉 Ваша Photo Gallery будет доступна по адресу `https://your-domain.com`
