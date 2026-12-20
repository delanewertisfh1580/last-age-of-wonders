/**
 * Диегетический UI (VD-04…VD-06): мир занимает весь экран, интерфейс —
 * тихая строка HUD и карточки-оверлеи, привязанные к объектам карты.
 * Постоянных панелей нет: клик по городу открывает карточку у города.
 */
import type { GameView, GoodView, CompanionView } from './GameSession.js';
import { WORLD } from './world/config.js';

export interface Message {
  readonly text: string;
  readonly tone: 'ok' | 'bad';
}

export interface CardState {
  readonly portId: string;
  readonly anchor: { readonly x: number; readonly y: number };
  readonly tab: 'port' | 'market' | 'ship' | 'crew';
  readonly current: boolean;
  readonly distanceDays: number;
}

export interface BattleUi {
  readonly enemyName: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly enemyHp: number;
  readonly enemyMaxHp: number;
  readonly ready: boolean;
}

export interface UiState {
  readonly screen: 'start' | 'game';
  readonly view: GameView | null;
  readonly hasSave: boolean;
  readonly message: Message | null;
  readonly card: CardState | null;
  readonly destinationPicking: boolean;
  readonly battle: BattleUi | null;
  readonly menuOpen: boolean;
}

function money(value: number): string {
  return value.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

function pct(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((value / max) * 100)));
}

function factionOf(portId: string): { name: string; accent: string } {
  const port = WORLD.ports.find((p) => p.id === portId);
  const faction = port ? WORLD.factions[port.faction] : null;
  return {
    name: faction?.displayName ?? 'Вольные воды',
    accent: faction?.accent ?? '#e9c27a',
  };
}

function hud(view: GameView): string {
  return `
  <header class="hud">
    <button class="hud__gear" data-action="menu" aria-label="Меню">⚙</button>
    <div class="hud__place">
      <span class="hud__port">${view.status === 'sailing' ? 'В море' : view.portName}</span>
      <span class="hud__day">день ${view.day}</span>
    </div>
    <div class="hud__stats">
      <span class="chip" data-hud="money" title="Золото">◉ ${money(view.money)}</span>
      <span class="chip chip--bar" title="Корпус">
        <span class="chip__label">⚓</span>
        <span class="bar bar--hull"><span class="bar__fill" data-bar="hull" style="width:${pct(view.hull, view.maxHull)}%"></span></span>
        <span data-hud="hull-text">${view.hull}</span>
      </span>
      <span class="chip chip--bar" title="Трюм">
        <span class="chip__label">▤</span>
        <span class="bar bar--cargo"><span class="bar__fill" data-bar="cargo" style="width:${pct(view.cargoUsed, view.cargoCapacity)}%"></span></span>
        <span data-hud="cargo-text">${view.cargoUsed}/${view.cargoCapacity}</span>
      </span>
    </div>
  </header>`;
}

function menuPopover(hasSave: boolean, canSave: boolean): string {
  return `
  <div class="popover" data-popover>
    <button class="popover__item" data-action="save" ${canSave ? '' : 'disabled'}>Сохранить</button>
    <button class="popover__item" data-action="menu">В главное меню</button>
    ${hasSave ? '<button class="popover__item popover__item--danger" data-action="delete">Удалить сохранение</button>' : ''}
  </div>`;
}

function goodsRows(goods: readonly GoodView[]): string {
  return goods
    .map((good) => {
      const maxBuy = Math.max(0, Math.min(good.stock, 20));
      return `
      <div class="good">
        <span class="good__icon">${good.icon}</span>
        <span class="good__name">${good.name}<small>в трюме: ${good.qty}</small></span>
        <span class="good__price">Купить ${money(good.buy)} · Продать ${money(good.sell)}</span>
        <span class="good__actions">
          <button class="chip chip--act" data-action="buy" data-good="${good.id}" data-qty="1" ${maxBuy < 1 ? 'disabled' : ''}>+1</button>
          <button class="chip chip--act" data-action="buy" data-good="${good.id}" data-qty="5" ${maxBuy < 5 ? 'disabled' : ''}>+5</button>
          <button class="chip chip--act chip--sell" data-action="sell" data-good="${good.id}" data-qty="1" ${good.qty < 1 ? 'disabled' : ''}>−1</button>
          <button class="chip chip--act chip--sell" data-action="sell" data-good="${good.id}" data-qty="${good.qty}" ${good.qty < 1 ? 'disabled' : ''}>всё</button>
        </span>
      </div>`;
    })
    .join('');
}

function crewRows(companions: readonly CompanionView[]): string {
  return companions
    .map(
      (c) => `
      <div class="crew">
        <span class="crew__icon">${c.icon}</span>
        <span class="crew__name">${c.name}<small>${c.role} · ${c.perk}</small></span>
        <span class="crew__actions">
          ${
            c.owned
              ? '<span class="chip chip--owned">в команде</span>'
              : `<button class="chip chip--act" data-action="recruit" data-companion="${c.id}" ${c.affordable ? '' : 'disabled'}>нанять ${money(c.cost)}</button>`
          }
        </span>
      </div>`,
    )
    .join('');
}

function cardHtml(state: UiState): string {
  const card = state.card;
  const view = state.view;
  if (!card || !view) return '';
  const faction = factionOf(card.portId);
  const isCurrent = card.current;
  const port = view.ports.find((p) => p.id === card.portId);
  const portName = isCurrent ? view.portName : (port?.name ?? card.portId);
  const tagline = isCurrent ? view.tagline : (port?.tagline ?? '');

  const tabs = isCurrent
    ? `<nav class="card__tabs">
        <button class="card__tab ${card.tab === 'market' ? 'is-active' : ''}" data-action="tab" data-tab="market">Рынок</button>
        <button class="card__tab ${card.tab === 'ship' ? 'is-active' : ''}" data-action="tab" data-tab="ship">Судно</button>
        <button class="card__tab ${card.tab === 'crew' ? 'is-active' : ''}" data-action="tab" data-tab="crew">Команда</button>
      </nav>`
    : '';

  let body = '';
  if (!isCurrent) {
    body = `
      <p class="card__copy">До порта ${card.distanceDays.toFixed(1)} дн. пути. Переход займёт день из календаря кампании.</p>
      <div class="card__row">
        <button class="btn btn--primary" data-action="sail">Плыть сюда</button>
        <button class="btn btn--ghost" data-action="close">Закрыть</button>
      </div>`;
  } else if (card.tab === 'market') {
    body = `
      <div class="goods">${goodsRows(view.goods)}</div>
      <div class="card__row">
        <button class="btn btn--ghost" data-action="sail-from">Отчалить…</button>
        <button class="btn btn--ghost" data-action="close">Закрыть</button>
      </div>`;
  } else if (card.tab === 'ship') {
    body = `
      <p class="card__copy">Корпус ${view.hull}/${view.maxHull} · трюм ${view.cargoUsed}/${view.cargoCapacity} · P&amp;L ${view.profit >= 0 ? '+' : ''}${money(view.profit)}</p>
      <div class="card__row">
        <button class="chip chip--act" data-action="repair" ${view.repairCost <= 0 ? 'disabled' : ''}>Ремонт ${money(view.repairCost)}</button>
        <button class="chip chip--act" data-action="upgrade" ${view.upgradeCost <= 0 ? 'disabled' : ''}>Трюм +4 за ${money(view.upgradeCost)}</button>
      </div>
      <div class="card__row">
        <button class="btn btn--ghost" data-action="sail-from">Отчалить…</button>
        <button class="btn btn--ghost" data-action="close">Закрыть</button>
      </div>`;
  } else {
    body = `
      <div class="crew-list">${crewRows(view.companions)}</div>
      <div class="card__row">
        <button class="btn btn--ghost" data-action="sail-from">Отчалить…</button>
        <button class="btn btn--ghost" data-action="close">Закрыть</button>
      </div>`;
  }

  return `
  <aside class="card" data-card style="left:${card.anchor.x}px; top:${card.anchor.y}px">
    <header class="card__head" style="--accent:${faction.accent}">
      <span class="card__flag"></span>
      <div>
        <strong>${portName}</strong>
        <small>${tagline} · ${faction.name}</small>
      </div>
      <button class="card__close" data-action="close" aria-label="Закрыть">×</button>
    </header>
    ${tabs}
    <div class="card__body">${body}</div>
  </aside>`;
}

function startOverlay(hasSave: boolean): string {
  return `
  <section class="start">
    <div class="start__panel">
      <span class="eyebrow">Изометрическая кампания · торговый капитан</span>
      <h1>Наука<br />против <em>Магии</em></h1>
      <p class="lead">Море Латуни и Эфира: восемь живых портов, торговые маршруты, пиратские залпы и туман над Пепельным Рифом.</p>
      <div class="start__actions">
        <button class="btn btn--primary" data-action="new">Новая кампания</button>
        <button class="btn" data-action="continue" ${hasSave ? '' : 'disabled'}>Продолжить</button>
      </div>
      ${hasSave ? '<button class="link-btn" data-action="delete">удалить сохранение</button>' : ''}
      <p class="start__hint">Клик по городу — карточка порта. В бою: A/D руль, W/S ход, Пробел — бортовой залп.</p>
    </div>
  </section>`;
}

function battleOverlay(battle: BattleUi): string {
  return `
  <div class="battle">
    <div class="battle__banner">
      <span class="eyebrow">Бортовой бой</span>
      <strong>${battle.enemyName}</strong>
      <span class="bar bar--enemy"><span class="bar__fill" style="width:${pct(battle.enemyHp, battle.enemyMaxHp)}%"></span></span>
    </div>
    <div class="battle__cockpit" data-hold-zone>
      <button class="touch" data-hold="left" aria-label="Руль влево">◀</button>
      <div class="battle__stack">
        <button class="touch" data-hold="forward" aria-label="Полный ход">▲</button>
        <button class="touch" data-hold="back" aria-label="Задний ход">▼</button>
      </div>
      <button class="touch" data-hold="right" aria-label="Руль вправо">▶</button>
      <button class="touch touch--fire" data-hold="fire" ${battle.ready ? '' : 'data-reloading'}>🔥 Залп</button>
    </div>
    <p class="battle__hint">A/D — руль · W/S — ход · Пробел — залп</p>
  </div>`;
}

function voyageChip(view: GameView): string {
  if (view.status !== 'sailing' || !view.voyage) return '';
  return `
  <div class="voyage">
    <span>Курс: ${view.voyage.fromName} → ${view.voyage.toName}</span>
    <span class="bar bar--cargo voyage__bar"><span class="bar__fill" data-voyage-bar style="width:${pct(view.voyage.progress, 1)}%"></span></span>
    <span class="voyage__note">${view.voyage.danger ? 'В тумане слышны барабаны…' : 'Море спокойно'}</span>
  </div>`;
}

/**
 * Чистая сборка разметки UI (тестируется без DOM).
 * Canvas в разметку не входит: мир рисуется на персистентном канвасе (VD-01).
 */
export function uiHtml(state: UiState): string {
  const parts: string[] = [];
  if (state.screen === 'start') {
    parts.push(startOverlay(state.hasSave));
  } else if (state.view) {
    parts.push(hud(state.view));
    parts.push(voyageChip(state.view));
    if (state.card) parts.push(cardHtml(state));
    if (state.destinationPicking) {
      parts.push('<div class="pick-banner">Выберите порт назначения на карте <button class="chip chip--act" data-action="close">отмена</button></div>');
    }
    if (state.battle) parts.push(battleOverlay(state.battle));
    if (state.message) {
      parts.push(`<div class="toast toast--${state.message.tone}">${state.message.text}</div>`);
    }
    if (state.menuOpen) parts.push(menuPopover(state.hasSave, state.view.status === 'port'));
  }
  return parts.join('');
}

/**
 * Сборка DOM поверх персистентного canvas.
 * Canvas создаётся один раз и не пересобирается (VD-01).
 */
export function render(root: HTMLElement, state: UiState): void {
  let canvas = root.querySelector<HTMLCanvasElement>('[data-canvas]');
  if (!canvas) {
    root.innerHTML = '<canvas class="world" data-canvas aria-label="Изометрическая карта моря"></canvas><div class="overlay" data-overlay></div>';
  }
  const overlay = root.querySelector<HTMLElement>('[data-overlay]');
  if (!overlay) return;
  overlay.innerHTML = uiHtml(state);
}

/** Позиционирование карточки при движении камеры (без пересборки DOM). */
export function positionCard(root: HTMLElement, anchor: { x: number; y: number }): void {
  const card = root.querySelector<HTMLElement>('[data-card]');
  if (!card) return;
  card.style.left = `${anchor.x}px`;
  card.style.top = `${anchor.y}px`;
}

/** Лёгкое обновление HUD без пересборки (каждый кадр боя/перехода). */
export function updateLiveHud(root: HTMLElement, hp: number, maxHp: number, voyageProgress: number | null): void {
  const hull = root.querySelector<HTMLElement>('[data-bar="hull"]');
  if (hull) hull.style.width = `${pct(hp, maxHp)}%`;
  const hullText = root.querySelector<HTMLElement>('[data-hud="hull-text"]');
  if (hullText) hullText.textContent = String(Math.round(hp));
  const voyageBar = root.querySelector<HTMLElement>('[data-voyage-bar]');
  if (voyageBar && voyageProgress !== null) voyageBar.style.width = `${pct(voyageProgress, 1)}%`;
}
