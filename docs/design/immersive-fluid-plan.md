# План UI/UX-редизайна: Immersive Fluid (Вариант 3)

> **Дата:** 2 декабря 2026  
> **База аудита:** [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) (157k+ ★), `anthropics/skills` (`frontend-design`), `pbakaus/impeccable`.

## Цель

Перевести галерею к формату **Immersive Fluid** (в духе Apple Photos / Google Photos): максимум пространства под фотографии, жестовый просмотр в Lightbox, минимум визуального шума и единая русскоязычная доступная среда на десктопе и мобильных.

---

## Этап 1 — Quick Wins: чистый русский UI, уборка шума и доступность (#275)

- **Единый русский интерфейс:** `<html lang="ru">` в `src/app/layout.tsx`, перевод оставшихся EN-строк в `Lightbox.tsx` (`Loading image...`, `Failed to load image`, `Retry`, `frame`), `GalleryChrome.tsx` (`Refresh`, `Menu`, `photos`), `PhotoCard.tsx` (`Failed to load`).
- **Zero Emoji Icons:** замена `⚠️` в `PhotoCard.tsx` на `ImageOff` из `lucide-react`.
- **Уборка визуального шума:**
  - удаление киберпанк-`--scanlines` из светлой темы (`src/app/globals.css`);
  - удаление устаревших бейджей `NEW` с чипов раскладок `Justified` и `Editorial` (`GalleryChrome.tsx`);
  - замена белого градиента `--photo-caption-gradient` в светлой теме на тёмный scrim с контрастным светлым текстом.
- **Доступность и тач-таргеты (≥ 44×44px):**
  - `group-focus-within:opacity-100` для кнопок действий в `PhotoCard.tsx`;
  - `max-md:min-h-11` для хлебных крошек и чипов раскладок на мобильных.

---

## Этап 2 — Жестовый Lightbox (#276)

- **Мобильные жесты:** свайп влево/вправо для переключения фото, свайп вниз для закрытия.
- **Zoom + Pan:** перетаскивание увеличенного изображения, двойной клик (100% ↔ 200%), зум колёсиком мыши, клик по `%` и клавиша `0` для сброса в 100%.
- **Immersive-режим:** клик/тап по фото плавно скрывает верхнюю и нижнюю панели, оставляя только снимок.
- **Слайдшоу и горячие клавиши:** кнопка Play/Pause + `Space`, `Home`/`End`, `F` (fullscreen).

---

## Этап 3 — Плавающая шапка, чистые карточки и быстрый фильтр (#277)

- **Автоскрытие sticky-шапки:** плавное скрытие при скролле вниз и появление при скролле вверх (floating glassmorphism).
- **Content-First карточки:** скрытие счётчика `01/24` и имени файла до наведения/фокуса (в `Justified`/`Masonry`), компактные отступы сетки.
- **Быстрый фильтр в папке:** чипы «Все / Видео / Обложки» + лёгкий поиск по имени файла.
- **Типографика:** использование уже подключённого `Instrument Serif` для заголовка текущей папки/альбома.

---

## Проверка на каждом этапе

Обязательная цепочка из `.agents/shared/checks.md`:
1. `bun run lint`
2. `bunx tsc --noEmit`
3. `bun run build`
4. `bun run test:e2e`
