/**
 * Точка входа демо-кампании (VD-01…VD-06):
 * полноэкранный изометрический мир, камера с пан/зумом/преследованием,
 * диегетические карточки у портов, бой с «кокпитом» и тихий HUD.
 */
import { GameSession } from './GameSession.js';
import { BattleSim } from './battle/BattleSim.js';
import { GEO, WorldRenderer, portAnchor, type RenderState } from './render/WorldRenderer.js';
import {
  clampCamera,
  clampZoom,
  followCamera,
  type Camera,
} from './world/iso.js';
import {
  createWorld,
  updateWorld,
  playerTile,
  hitTestPort,
  portDistanceTiles,
  type WorldState,
} from './world/sim.js';
import { WebRngService } from '../../infrastructure/rng/WebRngService.js';
import { clearSave, hasSave, loadSession, saveSession } from './persistence.js';
import {
  render,
  positionCard,
  updateLiveHud,
  type CardState,
  type UiState,
} from './view.js';

const root = document.getElementById('app');
if (!root) throw new Error('Не найден контейнер #app');

let session: GameSession | null = null;
let battle: BattleSim | null = null;
let screen: 'start' | 'game' = 'start';
let message: { text: string; tone: 'ok' | 'bad' } | null = null;
let saved = hasSave(localStorage);
let toastTimer: number | undefined;

let cardPortId: string | null = null;
let cardTab: CardState['tab'] = 'market';
let destinationPicking = false;
let menuOpen = false;

const world: WorldState = createWorld('brass-sea-1');
const cam: Camera = { fi: 12, fj: 12, zoom: 1 };
let freeLookUntil = 0;

// ── ввод: пан, зум, клики ──────────────────────────────────────────────────

const held = new Set<string>();
const touch = { left: false, right: false, forward: false, back: false, fire: false };

const pointers = new Map<number, { x: number; y: number }>();
let dragOrigin: { x: number; y: number } | null = null;
let dragMoved = false;
let pinchStartDist = 0;
let pinchStartZoom = 1;

function canvasElement(): HTMLCanvasElement | null {
  return root?.querySelector<HTMLCanvasElement>('[data-canvas]') ?? null;
}

function canvasPoint(event: PointerEvent | MouseEvent): { x: number; y: number } {
  const canvas = canvasElement();
  if (!canvas) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

// ── UI-состояние и отрисовка ───────────────────────────────────────────────

let renderer: WorldRenderer | null = null;

function buildUiState(): UiState {
  const view = session && screen === 'game' ? session.view() : null;
  const battleUi =
    battle && session?.status === 'combat'
      ? {
          enemyName: battle.enemyName,
          hp: battle.player.hp,
          maxHp: battle.player.maxHp,
          enemyHp: battle.enemy.hp,
          enemyMaxHp: battle.enemy.maxHp,
          ready: battle.player.reload <= 0,
        }
      : null;

  let card: CardState | null = null;
  if (cardPortId && view && !battleUi) {
    const anchor = portAnchor(cardPortId, cam, renderer?.viewport() ?? { width: 960, height: 600 });
    const current = cardPortId === session?.portId;
    card = {
      portId: cardPortId,
      anchor: anchor ?? { x: 480, y: 300 },
      tab: current ? cardTab : 'port',
      current,
      distanceDays: session ? portDistanceTiles(session.portId, cardPortId) / 5 : 0,
    };
  }

  return {
    screen,
    view,
    hasSave: saved,
    message,
    card,
    destinationPicking,
    battle: battleUi,
    menuOpen,
  };
}

function drawUi(): void {
  render(root as HTMLElement, buildUiState());
}

function notify(text: string, tone: 'ok' | 'bad'): void {
  message = { text, tone };
  drawUi();
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    message = null;
    drawUi();
  }, 3800);
}

// ── сохранения ─────────────────────────────────────────────────────────────

function persist(): boolean {
  if (!session) return false;
  const result = saveSession(localStorage, session);
  if (result.ok) saved = true;
  return result.ok;
}

function persistIfPossible(): void {
  if (session && (session.status === 'port' || session.status === 'gameover')) persist();
}

function applyResult(result: { ok: boolean; message: string }): void {
  persistIfPossible();
  notify(result.message, result.ok ? 'ok' : 'bad');
}

// ── жизненный цикл кампании ────────────────────────────────────────────────

function newGame(): void {
  session = GameSession.create(`run-${Date.now()}`);
  battle = null;
  screen = 'game';
  message = null;
  cardPortId = null;
  destinationPicking = false;
  menuOpen = false;
  const start = playerTile(session.portId, null);
  cam.fi = start.i;
  cam.fj = start.j;
  cam.zoom = 1.25;
  persist();
  drawUi();
}

function continueGame(): void {
  const loaded = loadSession(localStorage);
  if (!loaded.ok) {
    saved = false;
    notify('Сохранение не прочитано — начните новую кампанию.', 'bad');
    return;
  }
  session = loaded.value;
  battle = null;
  screen = 'game';
  message = null;
  cardPortId = null;
  destinationPicking = false;
  menuOpen = false;
  const start = playerTile(session.portId, null);
  cam.fi = start.i;
  cam.fj = start.j;
  cam.zoom = 1.25;
  drawUi();
}

function startBattle(): void {
  if (!session) return;
  const setup = session.combatSetup();
  if (!setup) return;
  battle = new BattleSim(
    {
      playerHp: setup.playerHull,
      playerPower: setup.playerPower,
      playerArmor: setup.playerArmor,
      enemyName: setup.enemyName,
      enemyHp: setup.enemyHp,
      enemyPower: setup.enemyPower,
      enemyArmor: setup.enemyArmor,
      turnMultiplier: setup.turnMultiplier,
      reloadMultiplier: setup.reloadMultiplier,
      doctrine: setup.doctrine,
    },
    new WebRngService(`${session.seed}:battle:${session.day}`),
    setup.loot,
  );
  cardPortId = null;
  const at = playerTile(session.portId, null);
  cam.fi = at.i;
  cam.fj = at.j;
  cam.zoom = 1.15;
  drawUi();
}

function finishBattle(won: boolean): void {
  if (!session || !battle) return;
  const result = session.finishCombat(won, battle.player.hp);
  battle = null;
  persistIfPossible();
  notify(result.message, result.ok ? 'ok' : 'bad');
}

function setSail(portId: string): void {
  if (!session) return;
  const result = session.setSail(portId);
  if (!result.ok) {
    notify(result.message, 'bad');
    return;
  }
  cardPortId = null;
  destinationPicking = false;
  message = null;
  drawUi();
}

// ── действия UI ────────────────────────────────────────────────────────────

function handleAction(action: string, element: HTMLElement): void {
  const current = session;
  switch (action) {
    case 'new':
    case 'restart':
      newGame();
      return;
    case 'continue':
      continueGame();
      return;
    case 'delete':
      clearSave(localStorage);
      saved = false;
      session = null;
      battle = null;
      screen = 'start';
      cardPortId = null;
      menuOpen = false;
      notify('Сохранение удалено.', 'ok');
      return;
    case 'menu':
      menuOpen = !menuOpen;
      drawUi();
      return;
    case 'close':
      cardPortId = null;
      destinationPicking = false;
      menuOpen = false;
      drawUi();
      return;
    case 'save': {
      if (!current) {
        notify('Нет активной кампании.', 'bad');
        return;
      }
      if (current.status === 'combat' || current.status === 'sailing') {
        notify('В море и в бою не сохраняемся — дойдите до порта.', 'bad');
        return;
      }
      const ok = persist();
      notify(ok ? 'Кампания сохранена.' : 'Не удалось сохранить кампанию.', ok ? 'ok' : 'bad');
      return;
    }
    case 'tab': {
      const tab = element.dataset.tab;
      if (tab === 'market' || tab === 'ship' || tab === 'crew') cardTab = tab;
      drawUi();
      return;
    }
    case 'sail-from':
      cardPortId = null;
      destinationPicking = true;
      drawUi();
      return;
    default:
      break;
  }

  if (!current) return;

  switch (action) {
    case 'sail': {
      if (cardPortId) setSail(cardPortId);
      return;
    }
    case 'buy': {
      const goodId = element.dataset.good;
      const qty = Number(element.dataset.qty ?? 1);
      if (goodId) applyResult(current.buy(goodId as never, qty));
      return;
    }
    case 'sell': {
      const goodId = element.dataset.good;
      const qty = Number(element.dataset.qty ?? 1);
      if (goodId) applyResult(current.sell(goodId as never, qty));
      return;
    }
    case 'repair':
      applyResult(current.repair());
      return;
    case 'upgrade':
      applyResult(current.upgradeCargo());
      return;
    case 'recruit': {
      const companion = element.dataset.companion;
      if (companion) applyResult(current.recruit(companion));
      return;
    }
    default:
      return;
  }
}

function actionElement(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>('[data-action]') : null;
}

root.addEventListener('click', (event) => {
  const element = actionElement(event.target);
  if (element) {
    handleAction(element.dataset.action ?? '', element);
    return;
  }
  if (dragMoved) return;
});

// ── мышь/тач на canvas: клик по объектам карты ─────────────────────────────

function handleWorldTap(x: number, y: number): void {
  if (screen !== 'game' || !session) return;
  const vp = renderer?.viewport() ?? { width: 960, height: 600 };
  const portId = hitTestPort(x, y, cam, vp, GEO);
  if (destinationPicking) {
    if (portId && portId !== session.portId) setSail(portId);
    else {
      destinationPicking = false;
      drawUi();
    }
    return;
  }
  if (portId) {
    cardPortId = portId;
    cardTab = 'market';
    menuOpen = false;
  } else {
    cardPortId = null;
    menuOpen = false;
  }
  drawUi();
}

root.addEventListener('pointerdown', (event) => {
  const holdElement = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-hold]') : null;
  if (holdElement) {
    event.preventDefault();
    const key = holdElement.dataset.hold;
    if (key && key in touch) (touch as unknown as Record<string, boolean>)[key] = true;
    return;
  }

  const canvas = event.target instanceof Element ? event.target.closest('[data-canvas]') : null;
  if (!canvas) return;

  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y);
    pinchStartZoom = cam.zoom;
    dragOrigin = null;
    return;
  }
  dragOrigin = { x: event.clientX, y: event.clientY };
  dragMoved = false;
});

root.addEventListener('pointermove', (event) => {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

  if (pointers.size === 2 && pinchStartDist > 0) {
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    cam.zoom = clampZoom(pinchStartZoom * (dist / pinchStartDist));
    freeLookUntil = performance.now() + 3600;
    return;
  }

  if (dragOrigin) {
    const dx = event.clientX - dragOrigin.x;
    const dy = event.clientY - dragOrigin.y;
    if (!dragMoved && Math.hypot(dx, dy) > 6) dragMoved = true;
    if (dragMoved) {
      const k = cam.zoom;
      cam.fi -= (dx / (32 * k) + dy / (16 * k)) * 0.5;
      cam.fj -= (dy / (16 * k) - dx / (32 * k)) * 0.5;
      dragOrigin = { x: event.clientX, y: event.clientY };
      freeLookUntil = performance.now() + 3600;
    }
  }
});

function endPointer(event: PointerEvent): void {
  const holdElement = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-hold]') : null;
  if (holdElement) {
    const key = holdElement.dataset.hold;
    if (key && key in touch) (touch as unknown as Record<string, boolean>)[key] = false;
    return;
  }
  const wasTap = dragOrigin !== null && !dragMoved && pointers.size === 1;
  pointers.delete(event.pointerId);
  if (pointers.size < 2) pinchStartDist = 0;
  dragOrigin = null;
  if (wasTap) {
    const pt = canvasPoint(event);
    handleWorldTap(pt.x, pt.y);
  }
}
root.addEventListener('pointerup', endPointer);
root.addEventListener('pointercancel', (event) => {
  pointers.delete(event.pointerId);
  dragOrigin = null;
  const key = (event.target instanceof Element ? event.target.closest<HTMLElement>('[data-hold]') : null)?.dataset.hold;
  if (key && key in touch) (touch as unknown as Record<string, boolean>)[key] = false;
});

root.addEventListener(
  'wheel',
  (event) => {
    const canvas = event.target instanceof Element ? event.target.closest('[data-canvas]') : null;
    if (!canvas) return;
    event.preventDefault();
    cam.zoom = clampZoom(cam.zoom * (event.deltaY > 0 ? 0.92 : 1.08));
    freeLookUntil = performance.now() + 3600;
  },
  { passive: false },
);

// ── клавиатура ─────────────────────────────────────────────────────────────

function setHeld(name: string, pressed: boolean): void {
  if (pressed) held.add(name);
  else held.delete(name);
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    cardPortId = null;
    destinationPicking = false;
    menuOpen = false;
    drawUi();
    return;
  }
  if (screen !== 'game') return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
    setHeld(event.code, true);
  }
});

window.addEventListener('keyup', (event) => setHeld(event.code, false));

window.addEventListener('blur', () => {
  held.clear();
  touch.left = touch.right = touch.forward = touch.back = touch.fire = false;
});

function readInput(): { throttle: number; turn: number; fire: boolean } {
  const forward = held.has('KeyW') || held.has('ArrowUp') || touch.forward;
  const back = held.has('KeyS') || held.has('ArrowDown') || touch.back;
  const left = held.has('KeyA') || held.has('ArrowLeft') || touch.left;
  const right = held.has('KeyD') || held.has('ArrowRight') || touch.right;
  return {
    throttle: forward ? 1 : back ? -0.6 : 0,
    turn: right ? 1 : left ? -1 : 0,
    fire: held.has('Space') || touch.fire,
  };
}

// ── главный цикл ───────────────────────────────────────────────────────────

function frame(now: number): void {
  const dt = Math.min(0.06, (now - lastTime) / 1000);
  lastTime = now;

  updateWorld(world, dt);

  if (screen === 'game' && session) {
    if (session.status === 'sailing') {
      const result = session.tickVoyage(dt);
      if (result === 'ambush') startBattle();
      else if (result === 'arrived') {
        persistIfPossible();
        notify(`Ошвартовались: ${session.view().portName}.`, 'ok');
      } else if (session.voyage) {
        updateLiveHud(root as HTMLElement, session.hull, session.maxHull, session.voyage.progress);
      }
    } else if (session.status === 'combat' && battle) {
      battle.update(dt, readInput());
      updateLiveHud(root as HTMLElement, battle.player.hp, battle.player.maxHp, null);
      if (battle.status === 'victory') finishBattle(true);
      else if (battle.status === 'defeat') finishBattle(false);
    }

    // Камера: преследование игрока, если пользователь не осматривается.
    if (now > freeLookUntil && session.status !== 'combat') {
      const at = playerTile(session.portId, session.status === 'sailing' ? session.voyage : null);
      const followed = followCamera(cam, at.i + 2, at.j + 2, dt);
      cam.fi = followed.fi;
      cam.fj = followed.fj;
    }
    const clamped = clampCamera(cam, renderer?.viewport() ?? { width: 960, height: 600 }, GEO);
    cam.fi = clamped.fi;
    cam.fj = clamped.fj;
    cam.zoom = clamped.zoom;
  }

  if (renderer) {
    const battleView =
      battle && session?.status === 'combat'
        ? {
            player: {
              x: battle.player.x,
              y: battle.player.y,
              heading: battle.player.heading,
              hp: battle.player.hp,
              maxHp: battle.player.maxHp,
              reload01: 1 - Math.min(1, battle.player.reload / Math.max(0.01, battle.player.reloadTime)),
            },
            enemy: {
              x: battle.enemy.x,
              y: battle.enemy.y,
              heading: battle.enemy.heading,
              hp: battle.enemy.hp,
              maxHp: battle.enemy.maxHp,
              reload01: 0,
            },
            shots: battle.drainShots(),
          }
        : null;

    const playerPos =
      session && screen === 'game' && session.status !== 'combat'
        ? playerTile(session.portId, session.status === 'sailing' ? session.voyage : null)
        : null;

    const state: RenderState = {
      world,
      mode: battleView ? 'battle' : 'world',
      player: playerPos,
      portId: session?.portId ?? '',
      selectedPort: cardPortId,
      destinationPicking,
      battle: battleView,
    };
    renderer.draw(state, cam, now / 1000);
  }

  // Карточка держится за объектом при движении камеры.
  if (cardPortId && session) {
    const anchor = portAnchor(cardPortId, cam, renderer?.viewport() ?? { width: 960, height: 600 });
    if (anchor) positionCard(root as HTMLElement, anchor);
  }

  requestAnimationFrame(frame);
}

// ── запуск ─────────────────────────────────────────────────────────────────

function ensureRenderer(): void {
  const canvas = canvasElement();
  if (canvas && !renderer) renderer = new WorldRenderer(canvas);
}

drawUi();
ensureRenderer();

// render() мог пересоздать canvas — перепроверяем после первой сборки.
const observer = new MutationObserver(() => ensureRenderer());
observer.observe(root as HTMLElement, { childList: true });

let lastTime = performance.now();
requestAnimationFrame(frame);
