# 📖 Инструкция по развертыванию Photo Gallery на Ubuntu Server

## Содержание
1. [Подготовка сервера](#1-подготовка-сервера)
2. [Установка Node.js](#2-установка-nodejs)
3. [Клонирование и настройка проекта](#3-клонирование-и-настройка-проекта)
4. [Настройка WebDAV](#4-настройка-webdav)
5. [Настройка Nginx](#5-настройка-nginx)
6. [Настройка SSL](#6-настройка-ssl)
7. [Настройка systemd](#7-настройка-systemd)
8. [Запуск и проверка](#8-запуск-и-проверка)
9. [Видео в галерее](#9-видео-в-галерее)
10. [CI/CD (GitHub Actions)](#10-cicd-github-actions)

---

## 1. Подготовка сервера

### 1.1 Обновление системы
```bash
sudo apt update && sudo apt upgrade -y
```

### 1.2 Установка необходимых пакетов
```bash
# Базовые пакеты
sudo apt install -y curl git nginx certbot python3-certbot-nginx nodejs npm

# Пакеты для Sharp (обработка изображений)
sudo apt install -y build-essential libvips-dev

# ffmpeg — нужен для постеров видео без пары-фото в галерее (см. §9).
# Без него для таких видео просто нет превью-картинки (отдаёт 501),
# остальная галерея продолжает работать как обычно.
sudo apt install -y ffmpeg
```

### 1.3 Настройка firewall
```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
```

---

## 2. Установка Node.js

### 2.1 Установка Node.js 20
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

### 2.2 Проверка установки
```bash
node --version   # должно показать v20.x.x
npm --version    # должно показать 10.x.x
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

### 3.3 Установка зависимостей
```bash
bun install --frozen-lockfile
```

### 3.4 Создание файла конфигурации
```bash
cp .env.example .env.local
nano .env.local
```

### 3.5 Редактирование .env.local
```env
# WebDAV Configuration
WEBDAV_URL=https://your-cloud.com/remote.php/dav/files/username/
WEBDAV_USERNAME=your-username
WEBDAV_PASSWORD=your-password-or-app-token
PHOTOS_DIR=/Photos

# Gallery access password (optional, gallery is open if not set)
WEBDAV_LOGON_PASSWORD=your-gallery-access-password
```

### 3.6 Сборка проекта
```bash
bun run build
```

> ⚠️ Если сборка падает с ошибкой памяти, добавьте swap:
> ```bash
> sudo fallocate -l 2G /swapfile
> sudo chmod 600 /swapfile
> sudo mkswap /swapfile
> sudo swapon /swapfile
> echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
> ```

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

### 5.1 Создание конфигурации
```bash
sudo nano /etc/nginx/sites-available/photo-gallery
```

### 5.2 Содержимое конфигурации
```nginx
upstream photo_gallery {
    server 127.0.0.1:3000;
    keepalive 64;
}

server {
    listen 80;
    listen [::]:80;
    server_name your-domain.com www.your-domain.com;

    access_log /var/log/nginx/photo-gallery.access.log;
    error_log /var/log/nginx/photo-gallery.error.log;

    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css text/xml application/json application/javascript application/xml+rss image/svg+xml;

    root /var/www/apps/photo-gallery/release/public;

    # Next.js static files
    # ^~ is required: without it the regex location below (jpg/png/woff2/...)
    # outranks this prefix location, hijacks Next.js font requests (also
    # .woff2) and 404s them via root public/ instead of this alias.
    location ^~ /_next/static/ {
        alias /var/www/apps/photo-gallery/release/.next/static/;
        expires 365d;
        access_log off;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    # Demo photos
    location /demo-photos/ {
        alias /var/www/apps/photo-gallery/release/public/demo-photos/;
        expires 30d;
        access_log off;
    }

    # Static files (fonts excluded on purpose — served by /_next/static/ above)
    location ~* \.(jpg|jpeg|png|gif|webp|ico|svg)$ {
        expires 30d;
        access_log off;
    }

    # API routes
    location /api/ {
        proxy_pass http://photo_gallery;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 300;
        proxy_send_timeout 300;
        proxy_read_timeout 300;
        proxy_buffering off;
    }

    # Main proxy
    location / {
        proxy_pass http://photo_gallery;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    client_max_body_size 50M;
    server_tokens off;

    location ~ /\. {
        deny all;
    }
}
```

### 5.3 Активация конфигурации
```bash
sudo ln -s /etc/nginx/sites-available/photo-gallery /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

---

## 6. Настройка SSL

### 6.1 Получение SSL сертификата (Let's Encrypt)
```bash
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

### 6.2 Автоматическое обновление
```bash
sudo certbot renew --dry-run
```

---

## 6.5. Настройка Nginx кэширования (рекомендуется для производительности)

> Актуальная версия этой секции синхронизирована с `nginx.conf` в корне репозитория.
> Если вы ставите сервер через `setup-nginx.sh`, этот шаг выполняется автоматически —
> скрипт копирует `nginx.conf` целиком, а не собирает конфиг из шаблона.

### 6.5.1 Добавление кэша изображений в конфигурацию

Директива `proxy_cache_path` должна стоять **вне** блока `server` (контекст `http`):

```nginx
proxy_cache_path /var/cache/nginx/images levels=1:2 keys_zone=images_cache:10m max_size=1g inactive=7d use_temp_path=off;
```

| Параметр | Значение | Почему |
|---|---|---|
| `max_size` | `1g` | На типовом VPS раздел 20 ГБ. Прежние `10g` — это не «с запасом», а способ съесть весь раздел (issue #27): `max_size` ограничивает только размер кэша, но не свободное место на диске |
| `inactive` | `7d` | Миниатюры не меняются, но и хранить месяцами незачем: 7 дней достаточно для любого повторного запроса |
| `keys_zone` | `10m` | Метаданные в памяти. ~80k ключей при 128k записей кэша — достаточно |
| `use_temp_path=off` | — | Пишем сразу в конечный путь, без промежуточного `/var/cache/nginx/tmp` |

Локация для изображений — **внутри** блока `server`, и **перед** общим `location /api/`:

```nginx
# Перед блоком server {} — в том же http-контексте, что и proxy_cache_path.
# `$cookie_gallery_auth` не годится: имя переменной nginx не может содержать
# дефис, поэтому эта переменная ищет cookie `gallery_auth`, а приложение ставит
# `gallery-auth` — ключ кэша молча остаётся общим.
map $http_cookie $gallery_auth_token {
    default "";
    "~*gallery-auth=(?<token>[^\x3b]+)" $token;
}

    location /api/images {
        proxy_pass http://photo_gallery;
        proxy_http_version 1.1;

        # Заголовки — полный набор, как в location /api/
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Port $server_port;

        access_log off;

        proxy_cache images_cache;
        proxy_cache_valid 200 7d;
        proxy_cache_key "v3:$scheme$request_method$host$request_uri$gallery_auth_token";
        proxy_cache_use_stale error timeout updating;
        proxy_cache_background_update on;
        proxy_cache_lock on;

        add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
        add_header X-Cache-Status $upstream_cache_status always;
    }
```

Пять требований, которые нельзя нарушать:

1. **Все шесть `proxy_set_header` обязательны.** Префикс `/api/images` длиннее `/api/` и перебивает его, поэтому заголовки не наследуются. Без `X-Forwarded-For` в `src/proxy.ts` ip становится `'unknown'` для всех гостей сразу, и rate-limit (`API_RATE_LIMIT`, по умолчанию 3000/мин) достаётся общему бакету.
2. **`access_log off` обязателен.** Иначе каждый запрос миниатюры пишется в лог. На проде логи только этого сайта занимали 79 МБ и росли без ротации (issue #9).
3. **`add_header` внутри location ПОЛНОСТЬЮ заменяет унаследованные от `server {}`.** Если в локации есть хоть один `add_header`, HSTS из блока `server` перестаёт отдаваться для этого пути. Поэтому HSTS продублирован явно.
4. **Буферизацию здесь не выключать.** В `location /api/` стоит `proxy_buffering off` — это нужно для стриминга видео, но для кэширования ответ должен буферизоваться.
5. **Cookie обязан быть в ключе кэша — и извлекать его нужно через `map`.** Иначе первый авторизованный `200` (запрос с паролем) ложится под общим ключом и отдаётся анонимному клиенту до 7 суток (#91). `$cookie_gallery_auth` для этой роли **не подходит**: переменные nginx не содержат дефис, поэтому она читает cookie `gallery_auth`, которого приложение не ставит, и в ключ попадает пустая строка у всех. В `map` символ `;` записан как `\x3b`, потому что литеральная `;` завершает директиву даже внутри регулярного выражения (`invalid number of the map parameters`). Префикс `v3:` обязателен: без него анонимный запрос (пустой cookie) вычислил бы ровно старый ключ и получил бы уже закэшированные байты. С префиксом все записи старого формата становятся недостижимы сразу, ещё до чистки.

`Cache-Control` добавлять не нужно: приложение само отдаёт `public, max-age=31536000, immutable`
(`src/app/api/images/route.ts`), а второй заголовок с тем же именем только собьёт клиентский кэш.

### 6.5.2 Создание директории кэша
```bash
sudo mkdir -p /var/cache/nginx/images
sudo chown -R www-data:www-data /var/cache/nginx/images
sudo chmod 755 /var/cache/nginx/images
```

### 6.5.3 Перезапуск Nginx и очистка кэша

После правки `proxy_cache_key` старые записи недействительны, но занимают место до
`inactive=7d`. Удалите их вместе с reload:

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo rm -rf /var/cache/nginx/images/*
```

Префикс `v3:` в ключе делает старые записи недостижимыми и без чистки, поэтому
порядок команд не критичен; чистка нужна, чтобы не держать мёртвые файлы неделю.

### 6.5.4 Проверка, что кэш работает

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

### 6.5.5 Очистка кэша (при необходимости)
```bash
# Кэш nginx
sudo rm -rf /var/cache/nginx/images/*

# Миниатюры приложения
sudo rm -rf /var/www/apps/photo-gallery/.data/thumbs   # либо *.webp в .data
```

> Не трогайте `/var/www/apps/photo-gallery/.data/dir-meta/` — это скрытые фото,
> отметки панорам и обложки, то есть настройки владельца, а не кэш.
> Прежняя версия этой секции предлагала чистить `.cache/images` — такого пути
> в коде больше нет, каталог остался от ранних экспериментов.

---

## 6.6. Ротация логов (без неё диск кончится)

На проде конфиг `/etc/logrotate.d/nginx` лежал, но **пакета `logrotate` в системе
не было** — `logrotate: command not found`. Ротация не выполнялась ни разу, логи
росли неограниченно, пока не съели свободное место (issue #9, #27).

### 6.6.1 Установка пакета

```bash
command -v logrotate || sudo apt install -y logrotate
```

### 6.6.2 Установка конфига

```bash
sudo cp logrotate-photo-gallery.conf /etc/logrotate.d/photo-gallery
sudo logrotate -d /etc/logrotate.d/photo-gallery     # проверка, ничего не делает
```

`logrotate-photo-gallery.conf` лежит в корне репозитория. Он ротирует только
логи этого сайта; `/var/log/nginx/access.log` на этой же машине принадлежит
дефолтному vhost и сюда не относится.

### 6.6.3 Ротация вместо reload

В `postrotate` используется `kill -USR1` по `/run/nginx.pid`. Это reopen: nginx
закрывает старые файловые дескрипторы и открывает новые, не трогая конфиг и не
рвёт активные соединения. `systemctl reload nginx` здесь не нужен.

### 6.6.4 Проверка

```bash
sudo logrotate -f /etc/logrotate.d/photo-gallery
ls -la /var/log/nginx/ | grep photo-gallery     # должны появиться .1 или .gz
```

---

## 7. Настройка systemd

### 7.1 Создание сервиса
```bash
sudo nano /etc/systemd/system/photo-gallery.service
```

### 7.2 Содержимое сервиса
```ini
[Unit]
Description=Photo Gallery - Next.js Application
Documentation=https://github.com/frostiks777/1pgWebGallery
After=network.target network-online.target
Wants=network-online.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/var/www/apps/photo-gallery

Environment="NODE_ENV=production"
Environment="PORT=3000"
Environment="NODE_OPTIONS=--max-old-space-size=4096"
EnvironmentFile=/var/www/apps/photo-gallery/.env.local

ExecStart=/usr/bin/node .next/standalone/server.js

Restart=on-failure
RestartSec=10
TimeoutStartSec=60
TimeoutStopSec=30

StandardOutput=journal
StandardError=journal
SyslogIdentifier=photo-gallery

LimitNOFILE=65535
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

### 7.3 Права доступа
```bash
sudo chown -R www-data:www-data /var/www/apps/photo-gallery
sudo chmod -R 755 /var/www/apps/photo-gallery
```

### 7.4 Активация сервиса
```bash
sudo systemctl daemon-reload
sudo systemctl enable photo-gallery
sudo systemctl start photo-gallery
```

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
curl http://localhost:3000/api/photos
```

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
- Никакой генерации и кэша здесь нет: ffmpeg для самого воспроизведения не
  используется вообще, поэтому наведение мышкой не создаёт нагрузку на CPU.
  Расход — только сетевой трафик на реально просмотренную часть видео.

### 9.2 Как это работает — статичный постер
- Для видео **без пары-фото** галерея всё равно показывает превью-картинку
  (не проигрыватель) до наведения — один кадр, извлечённый через ffmpeg
  (обычно ~33% длительности ролика, чтобы не попасть на чёрный/титульный
  кадр в самом начале).
- Этот постер кэшируется точно так же, как обычные превью фото: сначала
  локальный диск (`.data/`), затем рядом с исходником — `.thumbs-v2/` в папке
  на WebDAV (или в `public/.../.thumbs-v2/` в демо-режиме).
- Одновременно на сервере выполняется только **одна** задача ffmpeg — это
  специально сделано, чтобы всплеск запросов в галерее не перегрузил
  однoядерный VPS.
- Если ffmpeg не установлен, у таких видео просто не будет превью-картинки
  (`501` в ответ на запрос превью) — остальная галерея не затрагивается.

### 9.3 Требования
- **ffmpeg** должен быть установлен (см. §1.2: `sudo apt install -y ffmpeg`)
  — нужен только для постеров «осиротевших» видео (§9.2). Само
  воспроизведение (§9.1) ffmpeg не использует.

### 9.4 Настройка (необязательно)
Переменная окружения для постеров — можно не задавать, есть разумное значение по умолчанию:

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `VIDEO_PREVIEW_MAX_MB` | `300` | Видео больше этого размера не обрабатываются для генерации постера (защита памяти от случайно огромного файла). На проде стоит `25`. Запрос постера для такого видео получает не ошибку, а картинку-заглушку с иконкой Play; настоящий кадр появится после пакетной генерации (`POST /api/images/generate` — она качает файл без этого лимита) |

### 9.5 Очистка «осиротевших» постеров
При запуске полной (по всей галерее, а не по одной папке) генерации превью через `/api/images/generate`
(см. кнопку в интерфейсе) заодно удаляются и постеры для видео, которые
с тех пор были удалены или переименованы — так же, как это уже происходит
для обычных фото-миниатюр.

### 9.6 HEVC и ночной транскод

Chrome на Windows не декодирует HEVC (H.265), а телефоны и камеры часто пишут
именно его: постер есть, а при открытии браузер показывает «видео не
воспроизводится» и предлагает скачать файл. Для таких видео есть офлайн-транскод
в H.264 — он платит цену один раз и кладёт результат рядом с исходником.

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

Стоимость на боксе с 2 ядрами: ~2 минуты на 13-секундный 4K HEVC, выход
~2 МБ на ролик. Ночная порция из 12 видео — около 25 минут.

Ночной запуск через cron (локальный вызов не требует cookie — у запроса нет
`X-Forwarded-For`; снаружи нужен cookie, иначе `401`):

```cron
10 3 * * * curl -s -X POST http://127.0.0.1:3000/api/video-transcode \
  -H 'content-type: application/json' -d '{"limit":12}' >/dev/null
```

---

## 10. CI/CD (GitHub Actions)

С `.github/workflows/deploy.yml` пуш в `main` сам собирает и выкладывает
проект — сервер больше никогда не запускает `next build`, а значит проблема
"сборка виснет / OOM-killer убивает next-server" из §🐛 ниже для автодеплоя
уже не актуальна: сборка идёт на раннерах GitHub (там памяти с избытком),
а на сервер приезжает уже готовый standalone-бандл (`server.js` +
минимальный `node_modules` + `.next/static` + `public`).

### 10.1 Как это устроено

- Каталог `/var/www/apps/photo-gallery` — обычный git-чекаут, как и раньше
  (нужен для ручного отката/сборки, см. §"Обновление приложения" ниже).
- `/var/www/apps/photo-gallery/release/` — **отдельный** каталог, которым
  полностью владеет деплой: workflow перезаписывает его целиком (`rsync
  --delete`) при каждом пуше. Ничего, что должно пережить деплой, туда не
  кладём.
- `.env.local` остаётся на прежнем месте, `/var/www/apps/photo-gallery/.env.local`
  — сам файл деплой не трогает. Next.js на старте ищет `.env.local` в своей
  текущей директории (`release/`), поэтому там лежит **symlink**
  `release/.env.local → ../.env.local`, а не копия; `rsync --delete` его не
  трогает (см. `--exclude` в `deploy.yml`). systemd's `EnvironmentFile=`
  тоже указывает на настоящий файл — оба механизма подстраховывают друг
  друга.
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

Выполняется один раз, до первого пуша в `main`.

**Пользователь для деплоя** (без root, только рестарт нужного сервиса):
```bash
sudo adduser --system --group --home /home/deploy deploy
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

**Секреты репозитория** (Settings → Secrets and variables → Actions):

| Секрет | Значение |
|---|---|
| `DEPLOY_HOST` | IP или домен сервера, например `vds2952713...` |
| `DEPLOY_PORT` | порт SSH, если не 22 (необязательно) |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_PATH` | `/var/www/apps/photo-gallery/release` |
| `DEPLOY_SSH_KEY` | содержимое приватного `deploy_key` целиком |

После этого — пуш в `main` (или запуск workflow вручную, вкладка Actions →
Build & Deploy → Run workflow) соберёт и выложит проект, а
`sudo systemctl status photo-gallery` покажет `active (running)`.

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

Обычный путь теперь — просто `git push` в `main`, дальше GitHub Actions сам
соберёт и выложит (см. §10). Команды ниже — ручной запасной вариант (CI
недоступен, или нужно выкатить незакоммиченную правку):
```bash
cd /var/www/apps/photo-gallery
git pull
bun install --frozen-lockfile
bun run build
sudo systemctl restart photo-gallery
```
Обратите внимание: `photo-gallery.service` теперь запускает
`release/server.js`, а не `next start` из этого каталога — ручная сборка
здесь используется только для тестирования/восстановления; чтобы она
реально попала в прод, скопируйте `.next/standalone` (+ `.next/static`,
`public`) в `release/` вручную, как это делает workflow, либо временно
верните `ExecStart` на `bunx next start -p 3000` и `WorkingDirectory` на
этот каталог.

### Просмотр логов
```bash
sudo journalctl -u photo-gallery -f              # Реальное время
sudo journalctl -u photo-gallery -n 100          # Последние 100 строк
sudo journalctl -u photo-gallery --since "1h"    # За последний час
```

---

## 🐛 Решение проблем

### Ошибка: script "build" was terminated by SIGKILL
**Причина:** Недостаточно памяти для сборки

**Решение:** Добавьте swap файл:
```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Проблема: 502 Bad Gateway
**Решение:**
1. Проверьте запущен ли сервис: `sudo systemctl status photo-gallery`
2. Проверьте порт: `sudo netstat -tlnp | grep 3000`

### Проблема: Нет демо-фото
**Решение:** В демонстрационном режиме фото загружаются из `/public/demo-photos/`. Для работы с WebDAV настройте переменные окружения.

---

## 📊 Минимальные требования

| Параметр | Значение |
|----------|----------|
| RAM | 2 GB (рекомендуется 4 GB) |
| CPU | 1 ядро |
| Disk | 1 GB |
| OS | Ubuntu 20.04+ |

---

Готово! 🎉 Ваша Photo Gallery будет доступна по адресу `https://your-domain.com`
