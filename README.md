# «Наука против Магии» — играбельный срез (+ headless-движок M1–M34)

«Наука против Магии» — вертикальный срез: все волны M1–M34 реализованы (389 тикетов). TypeScript, vitest, собственные форк примитивов (Result/AppError/Brand), ajv для JSON Schema, детерминированный RNG, headless-срез `demo:m34` и браузерная демо-кампания (`bun run dev`).

## Браузерная кампания (изометрия + живой мир)

Торговый капитан в **Море Латуни и Эфира**. Визуальный слой переработан под требования VD-01…VD-12:

- **Полноэкранная изометрия 2:1** — тайловое анимированное море (ромбы, барашки, «латунные» блики), архипелаги с рельефом и отмелями; высота объектов и сортировка глубины.
- **Камера** — пан перетаскиванием, зум колесом/пинчем, плавное преследование корабля (освобождается на 3.5 с после ручного осмотра).
- **Диегетический UI** — мир занимает 100% экрана; постоянный HUD сжат до чипов (место/день, золото, корпус, трюм). Всё остальное — **карточки у объектов**: клик по городу открывает карточку порта прямо над ним (рынок / судно / команда), клик по морю закрывает. Журнал и постоянные панели отменены.
- **Восемь эталонных портов** четырёх фракционных архетипов (SPEC-ART-006): латунь и пар (дым, краны, шестерни), кристаллы и руны (парящий кристалл, лей-круг), кости и туман (костяные мачты, огоньки, туман), пульсирующий металл (купола, кольцо-конструкт, волны перестройки). У каждого — своя анимация и силуэт.
- **Живой мир** — 8 NPC-судов ходят по 12 торговым маршрутам (кильватер, паруса, разворот в портах), чайки над островами, тени облаков, свет маяков.
- **Сигналы на горизонте** (нарратив через визуал) — рифт катаклизма с зелёным свечением, дым места боя со вспышками залпов, «торговый бум» над Янтарным Станом.

```bash
bun install
bun run dev     # http://localhost:5173 — dev-сервер (порт берётся из PORT, если задан)
bun run build   # статическая сборка в dist/
bun run serve   # предпросмотр собранного dist/
```

Управление: мышь/тач — панорамирование, колесо/пинч — зум, клик по городу — карточка порта, «Отчалить…» → клик по пункту назначения. В бою: `A/D` — руль, `W/S` — ход, `Пробел` — бортовой залп (стреляет только борт, смотрящий на врага и в пределах дистанции). На тач-устройствах — кокпит с экранными кнопками.

Что внутри:

- `content/web-world.json` + `content/schemas/web-world.json` — **данные мира** (острова, порты, маршруты, сигналы, палитры фракций, трафик): добавление порта — правка JSON, не кода (INT-07).
- `src/app/web/world/config.ts` — типы и загрузка конфига, инварианты ссылочной целостности.
- `src/app/web/world/iso.ts` — изопроекция, камера (пан/зум/follow), отсечение видимых тайлов.
- `src/app/web/world/sim.ts` — живой мир: трафик, чайки, облака, hit-testing, позиция игрока.
- `src/app/web/render/WorldRenderer.ts` — Canvas2D-рендерер: море, острова, фракционные порты, корабли, сигналы, бой.
- `src/app/web/GameSession.ts` — сессия: торговля, плавание, исход боя, напарники, снапшот.
- `src/app/web/battle/BattleSim.ts` — бой в реальном времени (руль/ход/залп, ИИ, урон из `calculateDamage`).
- `src/app/web/campaign.ts` — восемь портов (из конфига мира), товары, параметры судна.
- `src/app/web/companions.ts` — напарники: штурман, канонир, лекарь и их эффекты.
- `src/app/web/persistence.ts` — сохранение в `localStorage` через `SaveSnapshot` v1.
- `src/app/web/view.ts`, `main.ts`, `styles.css` — диегетический UI: тихий HUD, карточки у объектов, кокпит боя.
- `src/infrastructure/rng/WebRngService.ts` — браузерный `IRngService` (без `node:crypto`, тот же xorshift128+).
- `test/unit/web-*.test.ts` — 54 теста: конфиг мира, изопроекция, симуляция, рендер, UI.

Сохранение автоматическое в порту; в море и в бою не сохраняется. Прогресс живёт в `localStorage` браузера.

## Скрипты

```bash
bun run t:type      # typecheck (tsc -b --noEmit)
bun run t:test      # unit + contract тесты
bun run t:check     # typecheck + тесты

bun run ci:validate         # все 8 стадий CI-конвейера
bun run ci:validate -- --stage=schemas   # одна стадия
bun run ci:validate -- --reporter=json   # JSON-отчёт

bun run demo:m2     # контент → механика реагирует
bun run demo:m3     # 50 тиков → save → load → идентичное продолжение
bun run demo:full   # полный E2E walking skeleton
bun run demo:m5     # (W5) экономика → сделка → save/load
bun run demo:m8     # (W1-P) сцена/рендер пайплайн
bun run demo:m9     # (W1-P) шейдеры + quality tiers
bun run demo:m10    # (W1-P) UI framework & HUD
bun run demo:m11    # (W1-P) ввод + команды
bun run demo:m12    # (W1-P) аудио
bun run demo:m13    # (W1-P) VFX runtime
bun run demo:m14    # (W1-P) мобильная адаптация
bun run demo:m15    # (W2) флот и фракции
bun run demo:m16    # (W2) морской бой
bun run demo:m17    # (W2) доктрины и ветки
bun run demo:m18    # (W4) мир и политическая карта
bun run demo:m19    # (W4) мировые события и локации
bun run demo:m20    # (W4) катаклизмы: lifecycle и escalation
bun run demo:m21    # (W4) катаклизмы: эффекты и шрамы
bun run demo:m22    # (W5) отряд: найм, экипировка, мораль, зарплата
bun run demo:m23    # (W5) напарники: отношения, синергия, наследие
bun run demo:m24    # (W5) бой: фазы, слои урона, потери, развязка
bun run demo:m25    # (W5) дуэль: фехтование, доктрины, абордаж
bun run demo:m26    # (W5) поле боя: элита, влияние дуэли, развязка
bun run demo:m27    # (W6) капитан: старение, репутация, клятвы, пенсия
bun run demo:m28    # (W6) скрытые ветки: триггер → древо → финал
bun run demo:m29    # (W6) нарратив: пролог, вехи, арки, диалоги
bun run demo:m30    # (W6) лор: фрагменты, слои раскрытия, ключевые NPC
bun run demo:m31    # (W7) эпилог: факты → нити → текст → выбор
bun run demo:m32    # (W7) мета-угроза: выбор → угроза → перенос
bun run demo:m33    # (W8) авторинг контента: скаффолд → lint → preview
bun run demo:m34    # (W8) вертикальный срез: полный забег + чекпоинты

bun run trace:build # карта трассировки .workflow → trace/dist/index.html
bun run content:check # авторинг-линт контента: поля, ключи, граф
bun run trace:check   # то же + код 1 при разрывах уровня error
```

## Как проверить M2

```bash
bun run demo:m2
```
Ожидаемый вывод: bootstrap → content loaded (hash) → mechanics registered → publish world.tick_advanced → state { count: 1 }.

## Как проверить M3

```bash
bun run demo:m3
```
Ожидаемый вывод: эталон 50 тиков → save slot demo → load → 50 тиков → rng identical: true / runtime identical: true → DEMO M3 OK.

## Как проверить M4 (полный скелет)

```bash
bun run demo:full
bun run ci:validate
```
Ожидается: bootstrap → контент → локализация → 20 тиков → save → load → 20 тиков → identical; затем отчёт стадий schemas/graph/gameplay/events/mechanics/rng-streams/determinism/contracts — все ✅.

## Структура

```
src/
  domain/         # контракты: events, content, mechanics, rng, save, clock, localization, config
  infrastructure/ # реализации: eventbus, ajv-валидатор, json/md in-memory реестры, rng, save-репозитории, clock, локализация, механики
  application/    # use cases (Save/Load/List/Delete)
  bootstrap/      # GameBootstrap + загрузка схем
  app/slice/      # вертикальный срез: 10 шагов, 6 чекпоинтов, отчёт, швы
  shared/         # Logger, EventType/DomainEvent/DeliveryPolicy, бренды потока
  scripts → scripts/ # демо M2/M3/full
content/          # packs, events/core.json (30 событий), mechanics/stubs.json (3 stub), schemas (8), locales (en/ru), cross-refs
tools/ci/         # кли ci:validate, reporters, стадии, правила gameplay, fixtures
tools/trace/      # сборка карты трассировки .workflow
.workflow/        # INTENT → GENERAL DESIGN → DESIGN (10) → DEV-SPEC (39) → тикеты (389: M1–M34, Waves 0–8)
test/             # unit + contract тесты
```

## CI-стадии

- **schemas** — AJV-валидация всех JSON контента.
- **graph** — перекрёстные ссылки (cross-refs.json).
- **gameplay** — 11 правил Wave 0 (fleet/economy/cataclysm/combat/party/companion/transformation/narrative/epilogue/art + localization).
- **events** — core-события, namespace faction_extension, fixture design-events.json.
- **mechanics** — инварианты инвариантов mechanic-definition (AC01..03), roleTags, priority, уникальность id.
- **rng-streams** — fixture design-rng-streams.json, дубли, запрет Math.random() в src/domain и src/application.
- **determinism** — 100 тиков сценария + сравнение с expected.snapshot.json (`--update` для регенерации).
- **contracts** — bootstrap, content, EventBus публикует core-события, memento-провайдеры, Result-контракт use cases.

## Состояние документации

Статусы `.workflow` актуализированы 2026-11-16:

- `INTENT` и `GENERAL DESIGN` — утверждены;
- 10 документов `DESIGN v1.0` — ✅ утверждено;
- `DEV-SPEC-001…039` — ✅ реализовано в объёме первой сборки;
- тикеты M1–M34 (389) — ✅ выполнено, подтверждено `bun run t:check` (225 тестов), `bun run ci:validate` (8/8 стадий), `bun run demo:m34`.

Подробности и отклонения реализации — в `TICKETS-OVERVIEW` (§12) и `DEV-SPEC-OVERVIEW` (§9).

## Трассировка документации

`bun run trace:build` читает всю папку `.workflow` и строит сквозную цепочку по идентификаторам:

```
TICKET (TKT-M1-001) → DEV-SPEC (DEV-SPEC-001, §…) → DESIGN-блок (GD-01 / SPEC-ECON-001)
  → DESIGN-документ → INT-xx → INTENT
```

Результат — автономная страница `trace/dist/index.html`: дерево с корнем `INTENT` и тикетами на листьях, поиск по ID, карточка узла с цепочкой и ссылками на исходные документы, отчёт о разрывах. Рядом пишется `trace/dist/trace-data.json`.

```bash
bun run trace:build   # собрать визуализацию
bun run trace:check   # то же + ненулевой код при разрывах уровня error
```

Публикация — только вручную: workflow **Traceability Map** (`.github/workflows/trace.yml`, `workflow_dispatch`) собирает карту и деплоит её на GitHub Pages. Перед первым запуском включите Pages: **Settings → Pages → Source = GitHub Actions**.

## Отклонения от исходных спек (осознанные, Wave 0)

- DI — собственный минимальный контейнер вместо tsyringe/inversify (без декораторов под Bun).
- Logger — NoopLogger/ConsoleLogger; pino-адаптер singing позже (контракт тот же).
- AppConfig — ручная валидация вместо zod.
- пред-push hook (husky) отложен до вехи CI — под Freebuff-средой не ставится автоматически.
