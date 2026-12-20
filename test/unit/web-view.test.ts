import { describe, expect, it } from 'vitest';
import { GameSession } from '../../src/app/web/GameSession.js';
import { uiHtml, type UiState } from '../../src/app/web/view.js';

function baseState(overrides: Partial<UiState>): UiState {
  return {
    screen: 'start',
    view: null,
    hasSave: false,
    message: null,
    card: null,
    destinationPicking: false,
    battle: null,
    menuOpen: false,
    ...overrides,
  };
}

describe('diegetic UI (VD-04…VD-06)', () => {
  it('стартовый экран живёт поверх мира и предлагает кампанию', () => {
    const html = uiHtml(baseState({ hasSave: true }));
    expect(html).toContain('Наука');
    expect(html).toContain('data-action="new"');
    expect(html).toContain('data-action="continue"');
    expect(html).toContain('Море Латуни и Эфира');
  });

  it('HUD тихий: золото, корпус, трюм и место — без панелей рынка', () => {
    const session = GameSession.create('ui-1');
    const html = uiHtml(baseState({ screen: 'game', view: session.view() }));
    expect(html).toContain('data-hud="money"');
    expect(html).toContain('data-bar="hull"');
    expect(html).toContain('data-bar="cargo"');
    expect(html).toContain('Латунная Гавань');
    // Постоянных панелей нет (VD-05): рынок не показан без карточки.
    expect(html).not.toContain('data-action="buy"');
    expect(html).not.toContain('market-panel');
  });

  it('карточка порта привязана к объекту карты и содержит контекстные действия', () => {
    const session = GameSession.create('ui-2');
    const html = uiHtml(
      baseState({
        screen: 'game',
        view: session.view(),
        card: { portId: 'brasshaven', anchor: { x: 300, y: 220 }, tab: 'market', current: true, distanceDays: 0 },
      }),
    );
    expect(html).toContain('data-card');
    expect(html).toContain('left:300px');
    expect(html).toContain('top:220px');
    expect(html).toContain('data-action="buy"');
    expect(html).toContain('data-action="sell"');
    expect(html).toContain('data-action="sail-from"');
  });

  it('карточка чужого порта предлагает курс, а не рынок', () => {
    const session = GameSession.create('ui-3');
    const html = uiHtml(
      baseState({
        screen: 'game',
        view: session.view(),
        card: { portId: 'aetherport', anchor: { x: 500, y: 300 }, tab: 'port', current: false, distanceDays: 2.5 },
      }),
    );
    expect(html).toContain('Плыть сюда');
    expect(html).toContain('2.5');
    expect(html).not.toContain('data-action="buy"');
    expect(html).toContain('Эфирный Порт');
    expect(html).toContain('Магистериум');
  });

  it('карточка «Судно» и «Команда» дают ремонт, трюм и найм', () => {
    const session = GameSession.create('ui-4');
    const ship = uiHtml(
      baseState({
        screen: 'game',
        view: session.view(),
        card: { portId: 'brasshaven', anchor: { x: 1, y: 2 }, tab: 'ship', current: true, distanceDays: 0 },
      }),
    );
    expect(ship).toContain('data-action="repair"');
    expect(ship).toContain('data-action="upgrade"');

    const crew = uiHtml(
      baseState({
        screen: 'game',
        view: session.view(),
        card: { portId: 'brasshaven', anchor: { x: 1, y: 2 }, tab: 'crew', current: true, distanceDays: 0 },
      }),
    );
    expect(crew).toContain('data-action="recruit"');
    expect(crew).toContain('Штурман Ирма');
  });

  it('режим выбора пункта назначения подсвечен и отменяем', () => {
    const session = GameSession.create('ui-5');
    const html = uiHtml(
      baseState({ screen: 'game', view: session.view(), destinationPicking: true }),
    );
    expect(html).toContain('pick-banner');
    expect(html).toContain('data-action="close"');
  });

  it('бой показывает кокпит с органами управления и баннер врага', () => {
    const session = GameSession.create('ui-6');
    const html = uiHtml(
      baseState({
        screen: 'game',
        view: session.view(),
        battle: {
          enemyName: '«Соляной Кит»',
          hp: 80,
          maxHp: 100,
          enemyHp: 40,
          enemyMaxHp: 90,
          ready: true,
        },
      }),
    );
    expect(html).toContain('battle__cockpit');
    expect(html).toContain('data-hold="left"');
    expect(html).toContain('data-hold="fire"');
    expect(html).toContain('«Соляной Кит»');
  });

  it('тосты и меню-поповер работают', () => {
    const session = GameSession.create('ui-7');
    const html = uiHtml(
      baseState({
        screen: 'game',
        view: session.view(),
        message: { text: 'Сделка закрыта.', tone: 'ok' },
        menuOpen: true,
      }),
    );
    expect(html).toContain('Сделка закрыта.');
    expect(html).toContain('toast--ok');
    expect(html).toContain('data-popover');
    expect(html).toContain('data-action="save"');
  });

  it('в море сохранение недоступно (механика не изменилась)', () => {
    const session = GameSession.create('ui-8');
    session.setSail('ironcove');
    const html = uiHtml(
      baseState({ screen: 'game', view: session.view(), menuOpen: true }),
    );
    expect(html).toContain('data-action="save" disabled');
    expect(html).toContain('В море');
  });
});
