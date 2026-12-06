# Changelog

## [1.18.3](https://github.com/frostiks777/1pgWebGallery/compare/v1.18.2...v1.18.3) (2026-12-06)


### Performance Improvements

* **bundle:** lazy-load AuthGate and TimelineView on initial load ([#302](https://github.com/frostiks777/1pgWebGallery/issues/302)) ([adc0b41](https://github.com/frostiks777/1pgWebGallery/commit/adc0b413e3ed6665098b077ba1b2317d84f46b88))
* **bundle:** lazy-load AuthGate and TimelineView on initial load ([#302](https://github.com/frostiks777/1pgWebGallery/issues/302)) ([355b0e5](https://github.com/frostiks777/1pgWebGallery/commit/355b0e549c79facb9d6e995197d63027460ff600))

## [1.18.2](https://github.com/frostiks777/1pgWebGallery/compare/v1.18.1...v1.18.2) (2026-12-04)


### Bug Fixes

* **auth:** close mobile menu drawer before opening SecurityModal ([2cb2db1](https://github.com/frostiks777/1pgWebGallery/commit/2cb2db11bd1ca65fb63573e3b095cdda35614cab))
* **auth:** close mobile menu drawer before opening SecurityModal ([fc85250](https://github.com/frostiks777/1pgWebGallery/commit/fc85250d3ffd8304be31b2d0c88089bf8e001e5f))

## [1.18.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.18.0...v1.18.1) (2026-12-04)


### Bug Fixes

* **ci:** allow expected 501 video poster fallback in deploy smoke check ([3149d32](https://github.com/frostiks777/1pgWebGallery/commit/3149d32ac7d39055ebdcfd6a50bb8939a655db8c))
* **ci:** ignore expected 501 video poster fallback when runner lacks ffmpeg ([ddba0bd](https://github.com/frostiks777/1pgWebGallery/commit/ddba0bd8b0c5b1e2733f00ff273aa87fac07418c))

## [1.18.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.17.0...v1.18.0) (2026-12-04)


### Features

* **auth:** merge Passkeys / WebAuthn into main ([#289](https://github.com/frostiks777/1pgWebGallery/issues/289) — PR 3/4) ([d2abd1b](https://github.com/frostiks777/1pgWebGallery/commit/d2abd1bd246ab32b2dbe13cf88e7da77ab6d41ca))

## [1.17.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.16.0...v1.17.0) (2026-12-04)


### Features

* **auth:** TOTP 2FA (RFC 6238) and Security modal ([#289](https://github.com/frostiks777/1pgWebGallery/issues/289) — PR 2/4) ([ef232a3](https://github.com/frostiks777/1pgWebGallery/commit/ef232a37e049e0ea4d5eb87645f50abf8fadd048))

## [1.16.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.15.1...v1.16.0) (2026-12-04)


### Features

* **auth:** enforce full-site session gate, login screen, and logout ([#289](https://github.com/frostiks777/1pgWebGallery/issues/289)) ([3a48a0d](https://github.com/frostiks777/1pgWebGallery/commit/3a48a0d0d69c7700b95cd763467a602f959024a5))
* **auth:** full-site session gate, login screen, and logout ([#289](https://github.com/frostiks777/1pgWebGallery/issues/289) — PR 1/4) ([03217f1](https://github.com/frostiks777/1pgWebGallery/commit/03217f1b76c7ea5b48ef1f47b89c84708ebcbcfa))

## [1.15.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.15.0...v1.15.1) (2026-12-04)


### Performance Improvements

* **gallery:** eliminate CLS, trim initial Radix JS, and fix light accent contrast ([#286](https://github.com/frostiks777/1pgWebGallery/issues/286)) ([215ff59](https://github.com/frostiks777/1pgWebGallery/commit/215ff594af1d68a61cbe4dd74c2b9f96134d843e))
* **gallery:** eliminate CLS, trim initial Radix JS, and fix light accent contrast ([#286](https://github.com/frostiks777/1pgWebGallery/issues/286)) ([d7ded3b](https://github.com/frostiks777/1pgWebGallery/commit/d7ded3b1622c1f071a907fb73a003111a47a60e7))

## [1.15.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.14.0...v1.15.0) (2026-12-03)


### Features

* **video:** extract posters via HTTP Range loopback proxy ([a38210e](https://github.com/frostiks777/1pgWebGallery/commit/a38210e359e43bb80b7d2c57ccaab3494d9ec3f8))


### Bug Fixes

* **build:** remove browserslist causing SWC ES5 fallback and _ref crash ([a933d36](https://github.com/frostiks777/1pgWebGallery/commit/a933d36f7ff4836eb1646e8cf57bde24bce6dd23))

## [1.14.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.13.0...v1.14.0) (2026-12-03)


### Features

* **ui:** add timeline scrubber, cinematic lightbox, and Russian UI labels ([729bfff](https://github.com/frostiks777/1pgWebGallery/commit/729bfff232ba8e53d84785277d41651f598e829b))


### Bug Fixes

* **ui:** fix mobile lightbox positioning, touch auto-hide, and toolbar overflow ([1133ddd](https://github.com/frostiks777/1pgWebGallery/commit/1133dddbd232c667195eba9faccdef1adebf9b87))


### Performance Improvements

* **gallery:** stabilize JustifiedLayout row heights and add browserslist ([#283](https://github.com/frostiks777/1pgWebGallery/issues/283)) ([eea7317](https://github.com/frostiks777/1pgWebGallery/commit/eea7317f5b9e81b05d5ce9fcfcadad51d2825bc1))

## [1.13.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.12.0...v1.13.0) (2026-12-02)


### Features

* **gallery:** independent per-folder sort with date-desc default ([7be6081](https://github.com/frostiks777/1pgWebGallery/commit/7be6081b65968007401145ef2162cb8843d61a08))

## [1.12.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.11.1...v1.12.0) (2026-12-02)


### Features

* **lightbox:** Immersive Fluid — Этап 2 ([#276](https://github.com/frostiks777/1pgWebGallery/issues/276)) ([586d7e0](https://github.com/frostiks777/1pgWebGallery/commit/586d7e0cd48a9fd45cac4bde44a7efe87ce82f85))
* **lightbox:** Immersive Fluid Stage 2 — swipes, zoom+pan, immersive mode, slideshow ([#276](https://github.com/frostiks777/1pgWebGallery/issues/276)) ([1c24c08](https://github.com/frostiks777/1pgWebGallery/commit/1c24c0856ec463f3c8f12d7c7cefd6a38535cc3c))
* **ui:** Immersive Fluid — Этап 1 ([#275](https://github.com/frostiks777/1pgWebGallery/issues/275)) ([ffc81c1](https://github.com/frostiks777/1pgWebGallery/commit/ffc81c1a0317985c1950df728da130968e403da7))
* **ui:** Immersive Fluid — Этап 3 ([#277](https://github.com/frostiks777/1pgWebGallery/issues/277)) ([e5bdf88](https://github.com/frostiks777/1pgWebGallery/commit/e5bdf8820adf09fb74424f57cbbda6a42e6e8401))
* **ui:** Immersive Fluid Stage 1 — Russian UI, noise cleanup, touch & keyboard a11y ([#275](https://github.com/frostiks777/1pgWebGallery/issues/275)) ([1c40fed](https://github.com/frostiks777/1pgWebGallery/commit/1c40feddd971005b7e6728c3bc620852c8bc8c3d))
* **ui:** Immersive Fluid Stage 3 — auto-hiding header, clean cards, quick filter & search ([#277](https://github.com/frostiks777/1pgWebGallery/issues/277)) ([2b86059](https://github.com/frostiks777/1pgWebGallery/commit/2b86059dfad4d50467cfd6ddc8351f5cb9e80001))

## [1.11.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.11.0...v1.11.1) (2026-12-02)


### Bug Fixes

* **api:** confine WebDAV delete paths to PHOTOS_DIR ([#252](https://github.com/frostiks777/1pgWebGallery/issues/252)) ([4411a1c](https://github.com/frostiks777/1pgWebGallery/commit/4411a1c96aeb3bc3bf552c8dc29e6700565aff18))
* **api:** require auth on GET /api/video-transcode and reject empty X-Forwarded-For on POST ([#254](https://github.com/frostiks777/1pgWebGallery/issues/254)) ([e06ded5](https://github.com/frostiks777/1pgWebGallery/commit/e06ded5580744e66674fe54f7a62f400a2fee30f))
* **ci:** restrict opencode-triage by author_association and pin action SHA ([#251](https://github.com/frostiks777/1pgWebGallery/issues/251)) ([4c65a4c](https://github.com/frostiks777/1pgWebGallery/commit/4c65a4cb8e275762ee377f09befb0470821c46c2))
* **security:** address security audit findings ([#251](https://github.com/frostiks777/1pgWebGallery/issues/251), [#252](https://github.com/frostiks777/1pgWebGallery/issues/252), [#253](https://github.com/frostiks777/1pgWebGallery/issues/253), [#254](https://github.com/frostiks777/1pgWebGallery/issues/254)) ([a6ef307](https://github.com/frostiks777/1pgWebGallery/commit/a6ef30775d7e2f817ade82dc214a879112153330))
* **security:** document API_AUTH_RATE_LIMIT and sync auth log IP resolution ([#253](https://github.com/frostiks777/1pgWebGallery/issues/253)) ([defd1c4](https://github.com/frostiks777/1pgWebGallery/commit/defd1c4810267e5a0886a49f7b78b773cc655cae))
* **security:** use trusted proxy IP in rate limiter and throttle POST /api/auth ([#253](https://github.com/frostiks777/1pgWebGallery/issues/253)) ([c40016c](https://github.com/frostiks777/1pgWebGallery/commit/c40016c1932cf9fdd7484a3e7ca45229076656c6))

## [1.11.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.10.0...v1.11.0) (2026-12-02)


### Features

* **gallery:** set Justified as the default layout ([149d80f](https://github.com/frostiks777/1pgWebGallery/commit/149d80f7ca92ae74bd500a469d7f7b41f2772ae7))


### Bug Fixes

* **gallery:** JustifiedLayout overflow fix and set Justified as default ([e7c15e6](https://github.com/frostiks777/1pgWebGallery/commit/e7c15e6c405cd73b2cf382b1b585a6db0975b681))
* **gallery:** prevent JustifiedLayout rows from overflowing container width ([21b02cd](https://github.com/frostiks777/1pgWebGallery/commit/21b02cdfaf2327480738eac6208a36dae56ed444))

## [1.10.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.9.6...v1.10.0) (2026-12-02)


### Features

* **gallery:** add Justified and Editorial layouts, hide Bento and Wave ([d130b90](https://github.com/frostiks777/1pgWebGallery/commit/d130b90f9edd0933021afc4fe2da28d0fbd9343d))
* **gallery:** add Justified and Editorial layouts, hide Bento and Wave ([addefac](https://github.com/frostiks777/1pgWebGallery/commit/addefac41891e549ada6183f311ad5274ebbf37b))

## [1.9.6](https://github.com/frostiks777/1pgWebGallery/compare/v1.9.5...v1.9.6) (2026-12-02)


### Bug Fixes

* **nginx:** убрать www из server_name и certbot ([#30](https://github.com/frostiks777/1pgWebGallery/issues/30)) ([d99c6aa](https://github.com/frostiks777/1pgWebGallery/commit/d99c6aa0af74b2216b261f1cbf18bca30a55ebcb))
* **nginx:** убрать www из server_name и certbot ([#30](https://github.com/frostiks777/1pgWebGallery/issues/30)) ([f3ea9bb](https://github.com/frostiks777/1pgWebGallery/commit/f3ea9bba86558dd57fa4696b1625bcbac0977d5f))

## [1.9.5](https://github.com/frostiks777/1pgWebGallery/compare/v1.9.4...v1.9.5) (2026-12-02)


### Bug Fixes

* **generate:** извлекать постер видео один раз на все размеры и добавить таймаут скачивания ([#239](https://github.com/frostiks777/1pgWebGallery/issues/239)) ([aaf6a1b](https://github.com/frostiks777/1pgWebGallery/commit/aaf6a1bf01049a9227d7dd5d8736cc92e2827053))
* **generate:** извлекать постер видео один раз на все размеры и добавить таймаут скачивания ([#239](https://github.com/frostiks777/1pgWebGallery/issues/239)) ([c5db13c](https://github.com/frostiks777/1pgWebGallery/commit/c5db13cd38f4ecee2bbf063b3e5eb77c022e84b2))
* **images:** показывать Play-заглушку вместо ✕ при ошибке/503 постера видео ([#237](https://github.com/frostiks777/1pgWebGallery/issues/237)) ([8662c90](https://github.com/frostiks777/1pgWebGallery/commit/8662c90ede95033cd5163e849fb01d68a6fec98c))
* **images:** показывать Play-заглушку вместо ✕ при ошибке/503 постера видео ([#237](https://github.com/frostiks777/1pgWebGallery/issues/237)) ([9c999d7](https://github.com/frostiks777/1pgWebGallery/commit/9c999d76cdeab1f7d8d6686fe32727d5fc294399))
* **lightbox:** индикатор загрузки и повтор при сетевой ошибке видео ([#238](https://github.com/frostiks777/1pgWebGallery/issues/238)) ([3ec5c25](https://github.com/frostiks777/1pgWebGallery/commit/3ec5c25d91246294fe6c408efa56b7a4be40ebc5))
* **lightbox:** индикатор загрузки и повтор при сетевой ошибке видео ([#238](https://github.com/frostiks777/1pgWebGallery/issues/238)) ([bcff289](https://github.com/frostiks777/1pgWebGallery/commit/bcff2893d883d21ed4a96c8f37d4cc4d772e1a8a))

## [1.9.4](https://github.com/frostiks777/1pgWebGallery/compare/v1.9.3...v1.9.4) (2026-12-02)


### Bug Fixes

* **gallery:** не отправлять POST /api/focus анонимно при password gate ([#232](https://github.com/frostiks777/1pgWebGallery/issues/232)) ([ee09d04](https://github.com/frostiks777/1pgWebGallery/commit/ee09d0458e1558769a1e161119a71af5951ba0e7))
* **gallery:** не отправлять POST /api/focus анонимно при password gate ([#232](https://github.com/frostiks777/1pgWebGallery/issues/232)) ([4b349b4](https://github.com/frostiks777/1pgWebGallery/commit/4b349b48c7a3bf78cce205e16383bf27dab7a284))
* **images:** починить обрезанную PNG-заглушку видеопостера и центрировать видео-плитки ([#230](https://github.com/frostiks777/1pgWebGallery/issues/230)) ([57226ff](https://github.com/frostiks777/1pgWebGallery/commit/57226ff9d11df290b6f04e77e3d63ef515afa28a))
* **images:** починить обрезанную PNG-заглушку видеопостера и центрировать видео-плитки ([#230](https://github.com/frostiks777/1pgWebGallery/issues/230)) ([54d1e8c](https://github.com/frostiks777/1pgWebGallery/commit/54d1e8c08521be45599c26181e0685d015aaca4c))

## [1.9.3](https://github.com/frostiks777/1pgWebGallery/compare/v1.9.2...v1.9.3) (2026-12-02)


### Bug Fixes

* **gallery:** клиентский лимитер загрузки миниатюр и backoff с jitter во всех раскладках ([#225](https://github.com/frostiks777/1pgWebGallery/issues/225), [#223](https://github.com/frostiks777/1pgWebGallery/issues/223)) ([45452d2](https://github.com/frostiks777/1pgWebGallery/commit/45452d2f900b94488cce911179f65e0a6fa0189b))
* **gallery:** клиентский лимитер загрузки миниатюр и backoff с jitter во всех раскладках ([#225](https://github.com/frostiks777/1pgWebGallery/issues/225)) ([4c0ce86](https://github.com/frostiks777/1pgWebGallery/commit/4c0ce866dea15111739cbdca4c4dbe9b014a5d80))
* **images:** кэшировать индекс .thumbs-v2 и ограничить параллелизм readDavThumb ([#224](https://github.com/frostiks777/1pgWebGallery/issues/224), [#223](https://github.com/frostiks777/1pgWebGallery/issues/223)) ([45ac1ac](https://github.com/frostiks777/1pgWebGallery/commit/45ac1ac74ce8d3d75874a14f005320c63dbd8c38))
* **images:** кэшировать индекс .thumbs-v2 и ограничить параллелизм readDavThumb ([#224](https://github.com/frostiks777/1pgWebGallery/issues/224)) ([e47f2e0](https://github.com/frostiks777/1pgWebGallery/commit/e47f2e01a5469c9dc629e45ca3a528a74a3b0101))

## [1.9.2](https://github.com/frostiks777/1pgWebGallery/compare/v1.9.1...v1.9.2) (2026-12-01)


### Bug Fixes

* **a11y:** держать контролы AlbumLayout выше кнопки-цели ([#218](https://github.com/frostiks777/1pgWebGallery/issues/218), [#178](https://github.com/frostiks777/1pgWebGallery/issues/178)) ([77abb69](https://github.com/frostiks777/1pgWebGallery/commit/77abb69b0a390b5759e8bd44be55e21e5d181b29))
* **a11y:** держать контролы AlbumLayout выше кнопки-цели ([#218](https://github.com/frostiks777/1pgWebGallery/issues/218)) ([ace5516](https://github.com/frostiks777/1pgWebGallery/commit/ace55160568630d43e3fcb03f25e54ae70e3ae3f))


### Performance Improvements

* **bundle:** ленивый импорт неактивных раскладок и Lightbox, отказ от framer-motion и Toaster ([#219](https://github.com/frostiks777/1pgWebGallery/issues/219), [#119](https://github.com/frostiks777/1pgWebGallery/issues/119)) ([db6d6e0](https://github.com/frostiks777/1pgWebGallery/commit/db6d6e08ad0870a98012f8688f4fdcdb4e8bf0f0))
* **bundle:** ленивый импорт раскладок и Lightbox, отказ от framer-motion и Toaster ([#219](https://github.com/frostiks777/1pgWebGallery/issues/219)) ([370beb7](https://github.com/frostiks777/1pgWebGallery/commit/370beb73b16cdceb4d933f6f39ffcd68b733ea47))

## [1.9.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.9.0...v1.9.1) (2026-12-01)


### Bug Fixes

* **focus:** не считать фокус-точку для видео-постеров ([#215](https://github.com/frostiks777/1pgWebGallery/issues/215)) ([c776883](https://github.com/frostiks777/1pgWebGallery/commit/c776883e9cadc62a157666a1367c823845020a94))
* **gallery:** фокус не считается для видео-постеров ([#143](https://github.com/frostiks777/1pgWebGallery/issues/143)) ([4fa0a12](https://github.com/frostiks777/1pgWebGallery/commit/4fa0a12752ce7f240a80ce092e7d896e3ceda0e0))

## [1.9.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.8.5...v1.9.0) (2026-12-01)


### Features

* **gallery:** фокус-точка на фото для кропа плитки ([#143](https://github.com/frostiks777/1pgWebGallery/issues/143)) ([0318364](https://github.com/frostiks777/1pgWebGallery/commit/0318364537fcd9684cbeb9645f5c861522945dd9))
* **gallery:** фокус-точка на фото для кропа плитки ([#143](https://github.com/frostiks777/1pgWebGallery/issues/143)) ([31eb693](https://github.com/frostiks777/1pgWebGallery/commit/31eb6933aa9a904fe5e5714061ea2acbb5f4e960))


### Bug Fixes

* **video-stream:** не ронять процесс при обрыве клиента в потоке видео ([#59](https://github.com/frostiks777/1pgWebGallery/issues/59)) ([dc30d04](https://github.com/frostiks777/1pgWebGallery/commit/dc30d044e6db0213b85f761e25bebab6fcc74685))
* **video-stream:** не ронять процесс при обрыве клиента в потоке видео ([#59](https://github.com/frostiks777/1pgWebGallery/issues/59)) ([57fde15](https://github.com/frostiks777/1pgWebGallery/commit/57fde1597e7deaa63d029ee883b4458d8374448f))

## [1.8.5](https://github.com/frostiks777/1pgWebGallery/compare/v1.8.4...v1.8.5) (2026-12-01)


### Bug Fixes

* **a11y:** карточка и контролы — соседи, touch-цели Honeycomb ≥24px ([6a41321](https://github.com/frostiks777/1pgWebGallery/commit/6a4132141fe2c97d9049fa63c38973a8b7c87174))
* **a11y:** разнести карточку и её контролы, увеличить touch-цели Honeycomb ([#178](https://github.com/frostiks777/1pgWebGallery/issues/178)) ([7bbb54b](https://github.com/frostiks777/1pgWebGallery/commit/7bbb54b862056df66310b5a66c094b50f81dfb67))
* **agent:** external_directory deny в V1-форме — CI читает OpenCode v1 ([#114](https://github.com/frostiks777/1pgWebGallery/issues/114)) ([c4c5731](https://github.com/frostiks777/1pgWebGallery/commit/c4c5731d7648c4b75ed10d0f76759d1e765be75f))
* **agent:** native V2 permissions и external_directory deny ([#114](https://github.com/frostiks777/1pgWebGallery/issues/114), [#147](https://github.com/frostiks777/1pgWebGallery/issues/147)) ([be83d73](https://github.com/frostiks777/1pgWebGallery/commit/be83d73d35c3604f84d54d202373dd07bb36b7e6))
* **agent:** права в ключе agent — V1-форма работает и в v1 (CI), и в v2 ([#114](https://github.com/frostiks777/1pgWebGallery/issues/114), [#147](https://github.com/frostiks777/1pgWebGallery/issues/147)) ([5f70b56](https://github.com/frostiks777/1pgWebGallery/commit/5f70b5613e82d6feb9b6552f9359f45322ce7931))
* **agent:** права в ключе agent — одна V1-форма работает в v1 (CI) и v2 ([#114](https://github.com/frostiks777/1pgWebGallery/issues/114), [#147](https://github.com/frostiks777/1pgWebGallery/issues/147)) ([984df6e](https://github.com/frostiks777/1pgWebGallery/commit/984df6e3228adc53860a8f8f0ca4cad1346b5e5a))
* **audit:** не считать SEO ниже порога при намеренном noindex ([#93](https://github.com/frostiks777/1pgWebGallery/issues/93)) ([d3b24fc](https://github.com/frostiks777/1pgWebGallery/commit/d3b24fc7aa46cf74f3f567c2be962b520e75b937))
* **audit:** не считать SEO ниже порога при намеренном noindex ([#93](https://github.com/frostiks777/1pgWebGallery/issues/93)) ([d58f985](https://github.com/frostiks777/1pgWebGallery/commit/d58f985d360f650a23491ed541d39d14733cf660))


### Performance Improvements

* **cls:** стабилизировать хром галереи — сдвиг main 122 px при первой загрузке ([1dcac3d](https://github.com/frostiks777/1pgWebGallery/commit/1dcac3d8407774f022051835eebc3abc60589234))
* **cls:** убрать сдвиг main на 122 px при первой загрузке фото ([#202](https://github.com/frostiks777/1pgWebGallery/issues/202)) ([8048801](https://github.com/frostiks777/1pgWebGallery/commit/80488015f6f35e2afa7fb1464a207227bc00cfba))

## [1.8.4](https://github.com/frostiks777/1pgWebGallery/compare/v1.8.3...v1.8.4) (2026-11-30)


### Bug Fixes

* **gallery:** не инициализировать обложки анонимно при password gate ([a68e7ac](https://github.com/frostiks777/1pgWebGallery/commit/a68e7acd7d5ccef67be4ad66ef64a00cfcf76843))
* **gallery:** не инициализировать обложки анонимно при password gate ([#199](https://github.com/frostiks777/1pgWebGallery/issues/199)) ([a536348](https://github.com/frostiks777/1pgWebGallery/commit/a5363489b784e5a9c95c03af0b435fc4597750ab))

## [1.8.3](https://github.com/frostiks777/1pgWebGallery/compare/v1.8.2...v1.8.3) (2026-11-30)


### Bug Fixes

* **images:** mtime в серверных ключах кэша миниатюр ([3078e78](https://github.com/frostiks777/1pgWebGallery/commit/3078e78a2bfaf2a13aadbb85da625530eb8031e1))
* **images:** ключевать кэш миниатюр по mtime источника ([#128](https://github.com/frostiks777/1pgWebGallery/issues/128)) ([9461354](https://github.com/frostiks777/1pgWebGallery/commit/9461354f5f0380ccbf3e40dd7ed8ee1b6b32678a))
* track the EGM bundle's nested skills directory ([081a166](https://github.com/frostiks777/1pgWebGallery/commit/081a16694ae0e0443b93b48f5aa78096b88cb173))

## [1.8.2](https://github.com/frostiks777/1pgWebGallery/compare/v1.8.1...v1.8.2) (2026-11-30)


### Documentation

* **memory:** синхронизировать состояние с cbf5e0c и форсировать 1.8.2 ([a40df31](https://github.com/frostiks777/1pgWebGallery/commit/a40df31d6d84ca5ef584cc4fcf69053c21651abb))

## [1.8.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.8.0...v1.8.1) (2026-11-23)


### Bug Fixes

* **transcode:** локальный кэш вместо WebDAV и loopback-авторизация ([1972930](https://github.com/frostiks777/1pgWebGallery/commit/1972930da341b0ecd52481ce71f7ca66fc463f11))
* **transcode:** локальный кэш вместо WebDAV и loopback-авторизация ([60c2615](https://github.com/frostiks777/1pgWebGallery/commit/60c2615454f1516f7cc9c659d4fceac0f5d33f3c))
* **transcode:** считать локальным вызов с loopback в последнем хопе XFF ([18ac969](https://github.com/frostiks777/1pgWebGallery/commit/18ac969c4b0f5744a6e97b540e143b55c10aeb08))

## [1.8.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.7.2...v1.8.0) (2026-11-23)


### Features

* **video:** ночной транскод HEVC в H.264 ([#186](https://github.com/frostiks777/1pgWebGallery/issues/186)) ([13f0e73](https://github.com/frostiks777/1pgWebGallery/commit/13f0e7347eb8575665a3f1db06b3bfc66f8c2c22))
* **video:** ночной транскод HEVC в H.264 и отдача кэша ([#186](https://github.com/frostiks777/1pgWebGallery/issues/186)) ([fc08141](https://github.com/frostiks777/1pgWebGallery/commit/fc08141b7dd8dc3dad5a4d165813d516fc5e23df))


### Bug Fixes

* **images:** заглушка 200 вместо 413 для видео больше лимита ([#184](https://github.com/frostiks777/1pgWebGallery/issues/184)) ([87825a0](https://github.com/frostiks777/1pgWebGallery/commit/87825a0b246ba99218248b64d5c0c915b5f93c92))
* **images:** заглушка 200 вместо 413, постеры для больших видео ([#184](https://github.com/frostiks777/1pgWebGallery/issues/184)) ([1c2f0e7](https://github.com/frostiks777/1pgWebGallery/commit/1c2f0e72e3df96ba8dff1d283c59657acc9a3961))

## [1.7.2](https://github.com/frostiks777/1pgWebGallery/compare/v1.7.1...v1.7.2) (2026-11-23)


### Bug Fixes

* **images:** лимит видео на лету и awaited-уборка temp ([#100](https://github.com/frostiks777/1pgWebGallery/issues/100)) ([7d87248](https://github.com/frostiks777/1pgWebGallery/commit/7d87248c1ba0b22603dd189b27bd66e80266bfa9))
* **images:** не писать видео сверх лимита на диск и убирать temp с await ([#100](https://github.com/frostiks777/1pgWebGallery/issues/100)) ([38f1363](https://github.com/frostiks777/1pgWebGallery/commit/38f1363949eb0a5cd4cbbbdcfc7c87eb1b9c07be))
* **video:** заглушка вместо крестика для видео больше лимита ([#180](https://github.com/frostiks777/1pgWebGallery/issues/180)) ([3795b29](https://github.com/frostiks777/1pgWebGallery/commit/3795b29cf8465f78dd7123c3366c824605a3633a))
* **video:** не запрашивать постер для видео больше лимита ([#180](https://github.com/frostiks777/1pgWebGallery/issues/180)) ([fcca03a](https://github.com/frostiks777/1pgWebGallery/commit/fcca03a503795e0e0b895dc082dc12315599cb83))

## [1.7.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.7.0...v1.7.1) (2026-11-18)


### Bug Fixes

* **a11y:** доступные имена контролов, шрифт не мельче 12px и контраст AA ([#148](https://github.com/frostiks777/1pgWebGallery/issues/148)) ([565151c](https://github.com/frostiks777/1pgWebGallery/commit/565151c46bff8f67ab977123efa4e1ee325d1542))
* **a11y:** доступные имена, шрифт 12px и контраст AA ([#148](https://github.com/frostiks777/1pgWebGallery/issues/148)) ([0381a5e](https://github.com/frostiks777/1pgWebGallery/commit/0381a5e6f7044880f2a335c9614c7088f4df7531))

## [1.7.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.6.1...v1.7.0) (2026-11-18)


### Features

* **telegram:** ходить в API Telegram через локальный прокси ([350bd8a](https://github.com/frostiks777/1pgWebGallery/commit/350bd8aea89db37f45f5a500deec9684b52145ac))

## [1.6.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.6.0...v1.6.1) (2026-11-16)


### Bug Fixes

* **gallery:** сдвинуть кроп превью кверху через --thumb-focus ([#142](https://github.com/frostiks777/1pgWebGallery/issues/142)) ([7957f96](https://github.com/frostiks777/1pgWebGallery/commit/7957f9633ace04c02a6f0579ee3e2db4c12d1009))
* **gallery:** сдвинуть кроп превью кверху через --thumb-focus ([#142](https://github.com/frostiks777/1pgWebGallery/issues/142)) ([26528c6](https://github.com/frostiks777/1pgWebGallery/commit/26528c6771d3a737c4c7dc657218f13fbd1b599c))
* **lightbox:** объяснить видео, которое браузер не может декодировать ([#52](https://github.com/frostiks777/1pgWebGallery/issues/52)) ([75ee5b6](https://github.com/frostiks777/1pgWebGallery/commit/75ee5b627a1204dd57935d0d5a834c3fc353686f))
* **lightbox:** сообщение для видео, которое браузер не декодирует ([#52](https://github.com/frostiks777/1pgWebGallery/issues/52)) ([16d519b](https://github.com/frostiks777/1pgWebGallery/commit/16d519b273245b7478fd4a945c8a62d3ba455734))

## [1.6.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.5.2...v1.6.0) (2026-11-16)


### Features

* **health:** публичный /api/health и Telegram-алерт по cron ([#166](https://github.com/frostiks777/1pgWebGallery/issues/166)) ([02e6c44](https://github.com/frostiks777/1pgWebGallery/commit/02e6c445df18b7fcb80e72c083d614d64303ad2a))
* **health:** публичный /api/health с проверкой WebDAV ([#166](https://github.com/frostiks777/1pgWebGallery/issues/166)) ([7846047](https://github.com/frostiks777/1pgWebGallery/commit/7846047787c2deaf0cf71c07acff48e24cf148f1))


### Bug Fixes

* **health:** не дублировать 000 в тексте алерта ([465b90e](https://github.com/frostiks777/1pgWebGallery/commit/465b90efac7ee5ab7cf67ebaebbe25dc9bbc4bad))
* **health:** не дублировать 000 в тексте алерта ([0a29c8f](https://github.com/frostiks777/1pgWebGallery/commit/0a29c8ffcd5c26ba426799c1dad2d3ea92540cc0))

## [1.5.2](https://github.com/frostiks777/1pgWebGallery/compare/v1.5.1...v1.5.2) (2026-11-16)


### Bug Fixes

* **deploy:** сделать линт блокирующим ([e112f02](https://github.com/frostiks777/1pgWebGallery/commit/e112f028afe6e4c4b55c6629110be6371c8ab67b))
* **deploy:** сделать линт блокирующим ([#154](https://github.com/frostiks777/1pgWebGallery/issues/154)) ([f7e1937](https://github.com/frostiks777/1pgWebGallery/commit/f7e19378ea335b2c8f3b592506b2883dd58250ea))
* **dir-meta:** уникальные файлы настроек для кириллических папок ([6276d04](https://github.com/frostiks777/1pgWebGallery/commit/6276d0426594f8938154315d619a59207038026d))
* **dir-meta:** уникальные файлы настроек для кириллических папок ([#152](https://github.com/frostiks777/1pgWebGallery/issues/152)) ([b2bf288](https://github.com/frostiks777/1pgWebGallery/commit/b2bf288d05eda1724b2ccbe2844dd83ba9717b18))
* **webdav:** безопасно извлекать расширение и убрать мёртвый /api ([b44e0fe](https://github.com/frostiks777/1pgWebGallery/commit/b44e0fef0637fb567b09afe08efa99d966e71711))
* **webdav:** безопасно извлекать расширение и убрать мёртвый /api ([#155](https://github.com/frostiks777/1pgWebGallery/issues/155)) ([fa1ce82](https://github.com/frostiks777/1pgWebGallery/commit/fa1ce82aa7f61f470b3359be63823a626c3be956))

## [1.5.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.5.0...v1.5.1) (2026-11-15)


### Bug Fixes

* **api:** закрыть авторизацией covers, hidden, panoramas и GET generate ([#151](https://github.com/frostiks777/1pgWebGallery/issues/151)) ([c4de622](https://github.com/frostiks777/1pgWebGallery/commit/c4de622c79aae7a9d430bc49e3d415d9d95599f8))
* **api:** закрыть авторизацией covers, hidden, panoramas и GET generate ([#151](https://github.com/frostiks777/1pgWebGallery/issues/151)) ([2f59645](https://github.com/frostiks777/1pgWebGallery/commit/2f59645ac9efd9ddd88fbabcd6ed67f70b81f56c))

## [1.5.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.4.0...v1.5.0) (2026-11-15)


### Features

* **images:** ограниченная очередь sharp ([#144](https://github.com/frostiks777/1pgWebGallery/issues/144)) ([182f47a](https://github.com/frostiks777/1pgWebGallery/commit/182f47a8b389925edbb7edf26607addb297dc1a0))
* **images:** ограниченная очередь sharp ([#144](https://github.com/frostiks777/1pgWebGallery/issues/144)) ([df21978](https://github.com/frostiks777/1pgWebGallery/commit/df21978722de43c9bacc1177ee6b50b1ef651d3d))

## [1.4.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.3.0...v1.4.0) (2026-11-12)


### Features

* **photos:** JSON-кэш листинга с TTL 30 с и SWR ([#145](https://github.com/frostiks777/1pgWebGallery/issues/145)) ([523414d](https://github.com/frostiks777/1pgWebGallery/commit/523414dd8468313f998ff8340792e1858e1979f8))


### Bug Fixes

* **generate:** sizes в статусе и ответе already-in-progress ([#138](https://github.com/frostiks777/1pgWebGallery/issues/138)) ([cc177d2](https://github.com/frostiks777/1pgWebGallery/commit/cc177d2cd480223703318a569224c952b5bcc7ec))
* **images:** постер 1280 в generate и комментарии к demo/cover URL ([#131](https://github.com/frostiks777/1pgWebGallery/issues/131)) ([9ec742d](https://github.com/frostiks777/1pgWebGallery/commit/9ec742df4441f7e5548218b8b707a22b2f2d9418))
* **images:** постер видео 1280 в generate и комментарии к demo/cover URL ([#131](https://github.com/frostiks777/1pgWebGallery/issues/131)) ([047172e](https://github.com/frostiks777/1pgWebGallery/commit/047172ee445e3a73c1c20ce77ce1e3335f946458))
* **photos:** 404/403 WebDAV не отдаются как retryable 503 ([#139](https://github.com/frostiks777/1pgWebGallery/issues/139)) ([1fcf818](https://github.com/frostiks777/1pgWebGallery/commit/1fcf81880a434e6e8cc79df15b4048733cfc5167))
* **security:** auth в generate и rate-limit только для GET ([#92](https://github.com/frostiks777/1pgWebGallery/issues/92), [#116](https://github.com/frostiks777/1pgWebGallery/issues/116)) ([4fa134a](https://github.com/frostiks777/1pgWebGallery/commit/4fa134a93a98b198c94d2dcb11e5f22fd15de2a9))
* **security:** auth в generate и rate-limit только для GET /api/images ([#92](https://github.com/frostiks777/1pgWebGallery/issues/92), [#116](https://github.com/frostiks777/1pgWebGallery/issues/116)) ([7ccbc6c](https://github.com/frostiks777/1pgWebGallery/commit/7ccbc6c92e89e977b52cc6f7ae326f66c67892d9))

## [1.3.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.2.6...v1.3.0) (2026-11-12)


### Features

* **generate:** ограничить batch-генерацию одним размером ([#127](https://github.com/frostiks777/1pgWebGallery/issues/127)) ([4d84911](https://github.com/frostiks777/1pgWebGallery/commit/4d849111e71183dda9b2c0c56a6c1bbefeb460f7))
* **images:** версия пресета и mtime в URL картинок ([#121](https://github.com/frostiks777/1pgWebGallery/issues/121)) ([3ee8842](https://github.com/frostiks777/1pgWebGallery/commit/3ee88424d120e7853069ca9712215a76dfb5ccde))


### Bug Fixes

* **fonts:** локальные woff2 вместо next/font/google ([#124](https://github.com/frostiks777/1pgWebGallery/issues/124)) ([887e388](https://github.com/frostiks777/1pgWebGallery/commit/887e3888b4ddbe80e303b1a9a20fe9a7d0d54dad))
* **images:** постер видео 1280px независимо от пресета ([#122](https://github.com/frostiks777/1pgWebGallery/issues/122)) ([27d23d2](https://github.com/frostiks777/1pgWebGallery/commit/27d23d23386cfcb3da18e1341ede85fbdd12be63))
* **images:** пресет 450px и миграция кэшей на -v3/.thumbs-v2 ([#5](https://github.com/frostiks777/1pgWebGallery/issues/5), [#123](https://github.com/frostiks777/1pgWebGallery/issues/123)) ([2401d5b](https://github.com/frostiks777/1pgWebGallery/commit/2401d5b71daa98ff73a7e62fc8df4bce8eb37575))
* **photos:** один PROPFIND и 503 при сбое WebDAV ([#125](https://github.com/frostiks777/1pgWebGallery/issues/125)) ([1df175a](https://github.com/frostiks777/1pgWebGallery/commit/1df175a3a798e5072c93cce2c8e871470a0089d0))

## [1.2.6](https://github.com/frostiks777/1pgWebGallery/compare/v1.2.5...v1.2.6) (2026-10-27)


### Bug Fixes

* **ci:** читать ключ google из GOOGLE_GENERATIVE_AI_API_KEY ([8a6ba60](https://github.com/frostiks777/1pgWebGallery/commit/8a6ba60e6b45f8839e51ebe2eb53c95494a54a10))

## [1.2.5](https://github.com/frostiks777/1pgWebGallery/compare/v1.2.4...v1.2.5) (2026-10-26)


### Bug Fixes

* **gallery:** повторять 503 при загрузке миниатюр ([#98](https://github.com/frostiks777/1pgWebGallery/issues/98)) ([b1c1d59](https://github.com/frostiks777/1pgWebGallery/commit/b1c1d590ba169cd0a73f6a2e6040efd07a06d958))
* **gallery:** повторять 503 при загрузке миниатюр ([#98](https://github.com/frostiks777/1pgWebGallery/issues/98)) ([4a811d7](https://github.com/frostiks777/1pgWebGallery/commit/4a811d7fee9007b604d6d6c188a33746dd374543))
* **images:** резервировать слот постера до await, один путь для демо и WebDAV ([#99](https://github.com/frostiks777/1pgWebGallery/issues/99)) ([e737961](https://github.com/frostiks777/1pgWebGallery/commit/e73796118013a4948944db8634f22e2a136df93e))
* **images:** резервировать слот постера до await, один путь для демо и WebDAV ([#99](https://github.com/frostiks777/1pgWebGallery/issues/99)) ([8da62b5](https://github.com/frostiks777/1pgWebGallery/commit/8da62b5c84dbfee0a6822843d5be291e5fb5d55f))
* **nginx:** cookie в cache key миниатюр ([#91](https://github.com/frostiks777/1pgWebGallery/issues/91)) ([2e98353](https://github.com/frostiks777/1pgWebGallery/commit/2e983532410b338a3c519ee127ce9c8c5b2c154b))
* **nginx:** извлекать cookie gallery-auth через map ([#91](https://github.com/frostiks777/1pgWebGallery/issues/91)) ([3580f3d](https://github.com/frostiks777/1pgWebGallery/commit/3580f3db197b8e7db3118df30e1baf88a2674dca))
* **nginx:** не отдавать авторизованные миниатюры из кэша анонимному клиенту ([#91](https://github.com/frostiks777/1pgWebGallery/issues/91)) ([f764c20](https://github.com/frostiks777/1pgWebGallery/commit/f764c20c73bb623e0e4f584e67ff180aaa118618))
* **nginx:** не отдавать авторизованные миниатюры из кэша анонимному клиенту ([#91](https://github.com/frostiks777/1pgWebGallery/issues/91)) ([c9a010b](https://github.com/frostiks777/1pgWebGallery/commit/c9a010be943bbbff6db1f4cac879501dbf9f5517))

## [1.2.4](https://github.com/frostiks777/1pgWebGallery/compare/v1.2.3...v1.2.4) (2026-10-21)


### Bug Fixes

* **audit:** drop the stale 'e2e not run locally' claim ([#35](https://github.com/frostiks777/1pgWebGallery/issues/35)) ([c1b3342](https://github.com/frostiks777/1pgWebGallery/commit/c1b3342581c0fa7db77845bcaacbaacdaaf9a6a1))
* **audit:** аудит больше не открывает PR — отчёт вне git, токен раннера ([#80](https://github.com/frostiks777/1pgWebGallery/issues/80)) ([552dcde](https://github.com/frostiks777/1pgWebGallery/commit/552dcde0044816c2cff76d68a4413c13a1e98f80))
* **audit:** аудит больше не открывает PR — отчёт вне git, токен раннера ([#80](https://github.com/frostiks777/1pgWebGallery/issues/80)) ([22ef1e6](https://github.com/frostiks777/1pgWebGallery/commit/22ef1e607583a986108f2590b845f42cc45717c8))

## [1.2.3](https://github.com/frostiks777/1pgWebGallery/compare/v1.2.2...v1.2.3) (2026-10-21)


### Bug Fixes

* **deploy:** cp -r public/. — public больше не вкладывается в release/public/public ([#37](https://github.com/frostiks777/1pgWebGallery/issues/37)) ([71a7da4](https://github.com/frostiks777/1pgWebGallery/commit/71a7da4ae5b0f1cd53fb52db5d14598a1335cf4f))

## [1.2.2](https://github.com/frostiks777/1pgWebGallery/compare/v1.2.1...v1.2.2) (2026-10-20)


### Bug Fixes

* **audit:** install bun in the lighthouse job ([#68](https://github.com/frostiks777/1pgWebGallery/issues/68)) ([985840a](https://github.com/frostiks777/1pgWebGallery/commit/985840a69234ed0b828fa4e931136bbf52afa766))
* **audit:** install bun in the lighthouse job ([#68](https://github.com/frostiks777/1pgWebGallery/issues/68)) ([1b57bbd](https://github.com/frostiks777/1pgWebGallery/commit/1b57bbd4d91c2370c8c507ec39ec593363a93633))

## [1.2.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.2.0...v1.2.1) (2026-10-19)


### Bug Fixes

* **opencode:** resolve peer sessions via session.get, visible stream warning, smoke script ([#47](https://github.com/frostiks777/1pgWebGallery/issues/47) follow-up) ([254f5c0](https://github.com/frostiks777/1pgWebGallery/commit/254f5c0c4df39cf05d4e843562719b7f5b4f48d9))

## [1.2.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.1.7...v1.2.0) (2026-10-19)


### Features

* **telegram:** make session notifications informative ([b7e5bb6](https://github.com/frostiks777/1pgWebGallery/commit/b7e5bb6dc184c7227f1654389831fed3235ae68b))
* **telegram:** make session notifications informative ([0a4dab1](https://github.com/frostiks777/1pgWebGallery/commit/0a4dab1934ea4551ede95ec046e9fbb60226b8ed))


### Bug Fixes

* **opencode:** point subagents at a working free model ([3a5df67](https://github.com/frostiks777/1pgWebGallery/commit/3a5df678b24d9c8ceefd3e716067a5f236b34f09))
* **opencode:** point subagents at a working free model ([df7804a](https://github.com/frostiks777/1pgWebGallery/commit/df7804a15c35745233f86080d7284cba7e2435de))

## [1.1.7](https://github.com/frostiks777/1pgWebGallery/compare/v1.1.6...v1.1.7) (2026-10-16)


### Bug Fixes

* **images:** stop pulling whole videos into RAM to extract one poster frame ([7531bc0](https://github.com/frostiks777/1pgWebGallery/commit/7531bc04e9ddc86cd073a0f354a1db8d3e626b82))
* **images:** не втягивать видео целиком в RAM ради одного кадра постера ([768d914](https://github.com/frostiks777/1pgWebGallery/commit/768d914a5eef2d7a71d1cdc1d692884ae13b6e37))

## [1.1.6](https://github.com/frostiks777/1pgWebGallery/compare/v1.1.5...v1.1.6) (2026-10-15)


### Bug Fixes

* address PR review - unblock the nightly audit, purge npx remnants ([a2e8329](https://github.com/frostiks777/1pgWebGallery/commit/a2e83299cd192d065305deee128abe8659a60145))
* make bun the only package manager, refuse npm ([#36](https://github.com/frostiks777/1pgWebGallery/issues/36)) ([eea11b5](https://github.com/frostiks777/1pgWebGallery/commit/eea11b5ab5ba40badc9eeb19ca9678736a1676b3))
* make bun the only package manager, refuse npm ([#36](https://github.com/frostiks777/1pgWebGallery/issues/36)) ([4294fb0](https://github.com/frostiks777/1pgWebGallery/commit/4294fb0d8b395634103385245fa47054635139af))
* **opencode:** filter peer sessions by sessionID — the location filter in [#42](https://github.com/frostiks777/1pgWebGallery/issues/42) was a no-op ([0c5d1dd](https://github.com/frostiks777/1pgWebGallery/commit/0c5d1ddfbe734adaa5bec10c7996e6ee8935fc1d))

## [1.1.5](https://github.com/frostiks777/1pgWebGallery/compare/v1.1.4...v1.1.5) (2026-10-15)


### Bug Fixes

* **opencode:** port telegram-autostart plugin to the v2 plugin API ([349f60f](https://github.com/frostiks777/1pgWebGallery/commit/349f60f341ebb7a3e573c0d241a9ac1307cd1c5f))
* **opencode:** port telegram-autostart plugin to the v2 plugin API ([26e35eb](https://github.com/frostiks777/1pgWebGallery/commit/26e35eb4ee3a20e9f130e0046cb94b2232b7ba22))
* **opencode:** use v2 session execution events and the v2 event payload ([16170c1](https://github.com/frostiks777/1pgWebGallery/commit/16170c1cc62bfced23228f12cf742717c4d68bb0))


### Performance Improvements

* **images:** disable the 50 MB libvips decoded-image cache ([#4](https://github.com/frostiks777/1pgWebGallery/issues/4)) ([cef4e68](https://github.com/frostiks777/1pgWebGallery/commit/cef4e681e88644df1e7f16f430994a4aedf40c1c))

## [1.1.4](https://github.com/frostiks777/1pgWebGallery/compare/v1.1.3...v1.1.4) (2026-10-15)


### Bug Fixes

* **ci:** модель агента в Variable, таймаут ревью 20 минут, объяснение сбоя ([#40](https://github.com/frostiks777/1pgWebGallery/issues/40)) ([7526538](https://github.com/frostiks777/1pgWebGallery/commit/7526538477a894420ec4544ac06ae11ab9267fbc))
* **ci:** модель агента в Variable, таймаут ревью 20 минут, объяснение сбоя ([#40](https://github.com/frostiks777/1pgWebGallery/issues/40)) ([5a11a9e](https://github.com/frostiks777/1pgWebGallery/commit/5a11a9e164c420660c4857433236dfbebc26057b))

## [1.1.3](https://github.com/frostiks777/1pgWebGallery/compare/v1.1.2...v1.1.3) (2026-10-15)


### Bug Fixes

* **proxy:** bound the in-memory rate map ([#6](https://github.com/frostiks777/1pgWebGallery/issues/6)) ([d25437a](https://github.com/frostiks777/1pgWebGallery/commit/d25437aec57af849f57ae206258d2dc7f264e732))

## [1.1.2](https://github.com/frostiks777/1pgWebGallery/compare/v1.1.1...v1.1.2) (2026-10-15)


### Bug Fixes

* **e2e:** raise expect.timeout and rewrite the baseline docs to match reality ([#11](https://github.com/frostiks777/1pgWebGallery/issues/11), [#12](https://github.com/frostiks777/1pgWebGallery/issues/12), [#13](https://github.com/frostiks777/1pgWebGallery/issues/13), [#15](https://github.com/frostiks777/1pgWebGallery/issues/15)) ([a9bfa01](https://github.com/frostiks777/1pgWebGallery/commit/a9bfa01f71d36639cbdb16d497d11bb4c26981f0))

## [1.1.1](https://github.com/frostiks777/1pgWebGallery/compare/v1.1.0...v1.1.1) (2026-10-14)


### Bug Fixes

* **nginx:** кэш миниатюр, отключение логов /api/images и ротация логов ([#3](https://github.com/frostiks777/1pgWebGallery/issues/3), [#9](https://github.com/frostiks777/1pgWebGallery/issues/9)) ([e524a7d](https://github.com/frostiks777/1pgWebGallery/commit/e524a7dafcd4a75eeb2a1f2c3ab618334481e40c))
* **setup-nginx:** конфиг копируется из nginx.conf вместо своего шаблона ([#25](https://github.com/frostiks777/1pgWebGallery/issues/25)) ([9c08216](https://github.com/frostiks777/1pgWebGallery/commit/9c082166153014092ef38a7ee1963320b5e3fd4b))

## [1.1.0](https://github.com/frostiks777/1pgWebGallery/compare/v1.0.0...v1.1.0) (2026-10-13)


### Features

* **ci:** агент в GitHub Actions — /oc, триаж, ревью, регулярный аудит ([#17](https://github.com/frostiks777/1pgWebGallery/issues/17)) ([69df08e](https://github.com/frostiks777/1pgWebGallery/commit/69df08ec8abf05e70f751dc7414d95e2b48e2f64))


### Bug Fixes

* **ci:** narrow opencode permissions and check out the PR head ref ([#17](https://github.com/frostiks777/1pgWebGallery/issues/17)) ([71392a7](https://github.com/frostiks777/1pgWebGallery/commit/71392a79879e5f7a059d223f47afcb876651cc9e))

## 1.0.0 (2026-10-13)


### Features

* **gallery:** auto-generated video trailer previews on hover/open ([2311318](https://github.com/frostiks777/1pgWebGallery/commit/2311318db1f0f231a63037dfd4fcafbac41925ea))
* **gallery:** generate poster thumbnails for videos with no companion photo ([09f82bd](https://github.com/frostiks777/1pgWebGallery/commit/09f82bd1c125b65fc48013d2f22cad9989530946))
* **theme:** cyberpunk light palette, data-theme, and obsidian:theme storage ([5f34cdb](https://github.com/frostiks777/1pgWebGallery/commit/5f34cdbb07317f2dce013582277e7ef774a4e349))
* **theme:** cyberpunk light palette, data-theme, and obsidian:theme storage ([5f34cdb](https://github.com/frostiks777/1pgWebGallery/commit/5f34cdbb07317f2dce013582277e7ef774a4e349))
* **ui:** WebDAV status dot, auth row fix, layout tweaks (album, minimal, empire, bento), README ([a448a1a](https://github.com/frostiks777/1pgWebGallery/commit/a448a1ab68080edabd57c92fa5f08dbf745b799f))
* **ui:** индикатор WebDAV, правки Album/Minimal/Empire/Bento и README ([a448a1a](https://github.com/frostiks777/1pgWebGallery/commit/a448a1ab68080edabd57c92fa5f08dbf745b799f))


### Bug Fixes

* "Failed to load image" on fast lightbox navigation ([29452de](https://github.com/frostiks777/1pgWebGallery/commit/29452de719f022b3325cbda74926c0d820eccb7d))
* "Too Many Requests" error in gallery ([24be971](https://github.com/frostiks777/1pgWebGallery/commit/24be9710ac437b38ce181505fcddc33a5b5c116c))
* beforeunload blocks auth reload ([e03731a](https://github.com/frostiks777/1pgWebGallery/commit/e03731ae9e35fcab8f23a3e1bdfd5b996c42719e))
* **ci:** deploy user needs /bin/bash, not nologin ([62d5bd7](https://github.com/frostiks777/1pgWebGallery/commit/62d5bd796abc5e085e18fe3c1c7d98fa5f8e7f08))
* **ci:** merge static assets into release instead of nesting them ([46f5dde](https://github.com/frostiks777/1pgWebGallery/commit/46f5ddebebbb1bf0b6937d0d731eda45cb3f036a))
* **ci:** nginx static paths and .env.local both pointed at old checkout dir ([a995231](https://github.com/frostiks777/1pgWebGallery/commit/a995231dc8ef33ad34e687d711eed40ab692c06d))
* **e2e:** use localhost instead of 127.0.0.1 for the smoke test ([#13](https://github.com/frostiks777/1pgWebGallery/issues/13)) ([fb9a0f2](https://github.com/frostiks777/1pgWebGallery/commit/fb9a0f26e793262dc67ba874cbd9ca43029e20c1))
* Gallery not switching from demo after login ([b39606f](https://github.com/frostiks777/1pgWebGallery/commit/b39606fcd4211fc66dd1aa0bd52a000e17e6c71e))
* Gallery stays in demo mode after correct password ([c482ac3](https://github.com/frostiks777/1pgWebGallery/commit/c482ac3a707ea1b7a234303800a25a1090b4dac9))
* **gallery:** lightbox video controls were clipped by overflow-hidden ([27a9403](https://github.com/frostiks777/1pgWebGallery/commit/27a9403b28242674f52cf35e8c1f50ee20d4568e))
* **gallery:** trailer hover no longer permanently gives up after one failure ([45e231a](https://github.com/frostiks777/1pgWebGallery/commit/45e231a36e30060b10b802c366253ddf3cdb6cc1))
* **lint:** exclude Obsidian_Theme/ design mockups from eslint ([939a397](https://github.com/frostiks777/1pgWebGallery/commit/939a3973be5135a41c3490549f37499ef691779b))
* **lint:** restructure effects to clear react-hooks/set-state-in-effect ([#12](https://github.com/frostiks777/1pgWebGallery/issues/12)) ([8a922af](https://github.com/frostiks777/1pgWebGallery/commit/8a922af684a92a8819d4e90fd95166157d1eda16))
* **nginx:** give /_next/static/ priority over the image/font regex location ([2642342](https://github.com/frostiks777/1pgWebGallery/commit/2642342ce0a7be7b27302f8494de1d0b82dd17a7))
* **types:** make tsc --noEmit clean in video-stream route ([4370e29](https://github.com/frostiks777/1pgWebGallery/commit/4370e2936286fa59ed70885968115d545dba10e3))
* **ui:** WebDAV в шапке, отступ папок, меню сортировки, альбом и masonry ([2255417](https://github.com/frostiks777/1pgWebGallery/commit/2255417f0402ac36666a0ac3c9d1b43f8ac22b83))
* **ui:** WebDAV в шапке, отступ папок, меню сортировки, альбом и masonry ([2255417](https://github.com/frostiks777/1pgWebGallery/commit/2255417f0402ac36666a0ac3c9d1b43f8ac22b83))
* **ui:** выравнивание WebDAV, удаление Empire, отступы, Minimal/сортировка/подвал, зерно в светлой теме, README ([96395af](https://github.com/frostiks777/1pgWebGallery/commit/96395af90b333a7feb0ab8c2830e6404b72a0051))
* **ui:** выравнивание WebDAV, удаление Empire, отступы, Minimal/сортировка/подвал, зерно в светлой теме, README ([96395af](https://github.com/frostiks777/1pgWebGallery/commit/96395af90b333a7feb0ab8c2830e6404b72a0051))
