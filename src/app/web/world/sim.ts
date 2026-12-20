/**
 * Симуляция живого мира (VD-08…VD-10): фоновый трафик NPC-судов, чайки, облака.
 * Детерминирована: начальное состояние — из сида, эволюция — от времени и dt.
 */
import { WebRngService } from '../../../infrastructure/rng/WebRngService.js';
import type { IRngService } from '../../../domain/rng/IRngService.js';
import { makeStreamName } from '../../../domain/rng/RngStreamName.js';
import {
  WORLD,
  portTile,
  WORLD_PORT_BY_ID,
  type PortDef,
} from './config.js';
import type { Camera, TileGeometry, Viewport } from './iso.js';
import { screenToTile, tileToScreen } from './iso.js';

export interface TrafficShip {
  readonly id: number;
  readonly name: string;
  routeIndex: number;
  /** 0..1 вдоль маршрута. */
  t: number;
  direction: 1 | -1;
  speed: number;
  /** Последняя позиция в тайлах (для heading и отрисовки). */
  i: number;
  j: number;
  heading: number;
}

export interface Gull {
  readonly id: number;
  ci: number;
  cj: number;
  radius: number;
  phase: number;
  speed: number;
  height: number;
}

export interface CloudShadow {
  readonly id: number;
  i: number;
  j: number;
  ri: number;
  rj: number;
  drift: number;
}

export interface WorldState {
  time: number;
  ships: TrafficShip[];
  gulls: Gull[];
  clouds: CloudShadow[];
}

const SHIP_NAMES: readonly string[] = [
  '«Медный Гонец»', '«Соляной Кит»', '«Тихий Прилив»', '«Ржавый Шкив»',
  '«Эфирная Чайка»', '«Пепельный Парус»', '«Зерновой Лот»', '«Янтарный Страж»',
  '«Латунный Курьер»', '«Полуночный Плут»', '«Дымный Клипер»', '«Садовый Барк»',
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function routeEndpoints(routeIndex: number): { a: PortDef; b: PortDef } {
  const [aId, bId] = WORLD.routes[routeIndex] ?? WORLD.routes[0];
  return { a: WORLD_PORT_BY_ID[aId], b: WORLD_PORT_BY_ID[bId] };
}

/** Позиция корабля на маршруте. */
export function shipTile(ship: TrafficShip): { i: number; j: number; heading: number } {
  const { a, b } = routeEndpoints(ship.routeIndex);
  const pa = portTile(a);
  const pb = portTile(b);
  const i = lerp(pa.i, pb.i, ship.t);
  const j = lerp(pa.j, pb.j, ship.t);
  const heading = Math.atan2((pb.j - pa.j) * ship.direction, (pb.i - pa.i) * ship.direction);
  return { i, j, heading };
}

/** Создание мира из сида — полностью детерминировано. */
export function createWorld(seed: string): WorldState {
  const rng: IRngService = new WebRngService(`${seed}:web-world`);
  const ships: TrafficShip[] = [];
  for (let k = 0; k < WORLD.traffic.ships; k += 1) {
    const routeIndex = k % WORLD.routes.length;
    const tRoll = rng.nextFloat(makeStreamName(`rng.world.traffic_${k}`));
    const sRoll = rng.nextFloat(makeStreamName(`rng.world.speed_${k}`));
    const dRoll = rng.nextFloat(makeStreamName(`rng.world.dir_${k}`));
    const nRoll = rng.nextInt(makeStreamName(`rng.world.name_${k}`), 0, SHIP_NAMES.length - 1);
    ships.push({
      id: k,
      name: nRoll.ok ? SHIP_NAMES[nRoll.value] : SHIP_NAMES[k % SHIP_NAMES.length],
      routeIndex,
      t: tRoll.ok ? tRoll.value : (k + 0.5) / WORLD.traffic.ships,
      direction: dRoll.ok && dRoll.value > 0.5 ? 1 : -1,
      speed: lerp(WORLD.traffic.speedMin, WORLD.traffic.speedMax, sRoll.ok ? sRoll.value : 0.5),
      i: 0,
      j: 0,
      heading: 0,
    });
    const tile = shipTile(ships[k]);
    ships[k].i = tile.i;
    ships[k].j = tile.j;
    ships[k].heading = tile.heading;
  }

  const gulls: Gull[] = [];
  for (let k = 0; k < WORLD.ambient.gulls; k += 1) {
    const isle = WORLD.islands[k % WORLD.islands.length];
    const p1 = rng.nextFloat(makeStreamName(`rng.world.gull_i_${k}`));
    const p2 = rng.nextFloat(makeStreamName(`rng.world.gull_j_${k}`));
    const p3 = rng.nextFloat(makeStreamName(`rng.world.gull_s_${k}`));
    gulls.push({
      id: k,
      ci: isle.cx + (p1.ok ? p1.value - 0.5 : 0) * 3,
      cj: isle.cy + (p2.ok ? p2.value - 0.5 : 0) * 3,
      radius: 1.6 + (p3.ok ? p3.value : 0.5) * 2.4,
      phase: k * 1.7,
      speed: 0.22 + (p3.ok ? p3.value : 0.5) * 0.2,
      height: 1.6 + (p1.ok ? p1.value : 0.5) * 1.4,
    });
  }

  const clouds: CloudShadow[] = [];
  for (let k = 0; k < WORLD.ambient.clouds; k += 1) {
    const p1 = rng.nextFloat(makeStreamName(`rng.world.cloud_i_${k}`));
    const p2 = rng.nextFloat(makeStreamName(`rng.world.cloud_j_${k}`));
    const p3 = rng.nextFloat(makeStreamName(`rng.world.cloud_r_${k}`));
    clouds.push({
      id: k,
      i: (p1.ok ? p1.value : 0.5) * WORLD.grid.tiles,
      j: (p2.ok ? p2.value : 0.5) * WORLD.grid.tiles,
      ri: 2.6 + (p3.ok ? p3.value : 0.5) * 3.4,
      rj: 1.2 + (p3.ok ? p3.value : 0.5) * 1.6,
      drift: 0.12 + (p3.ok ? p3.value : 0.5) * 0.1,
    });
  }

  return { time: 0, ships, gulls, clouds };
}

/** Шаг симуляции: трафик, чайки, облака. */
export function updateWorld(world: WorldState, dt: number): void {
  const step = Math.min(0.1, Math.max(0, dt));
  world.time += step;

  for (const ship of world.ships) {
    // Ping-pong по маршруту: t всегда в [0, 1], у концов корабль разворачивается.
    ship.t += ((ship.speed * step) / 12) * ship.direction;
    if (ship.t >= 1) {
      ship.t = 1;
      ship.direction = -1;
    } else if (ship.t <= 0) {
      ship.t = 0;
      ship.direction = 1;
    }
    const tile = shipTile(ship);
    ship.i = tile.i;
    ship.j = tile.j;
    ship.heading = tile.heading;
  }

  for (const cloud of world.clouds) {
    cloud.i += cloud.drift * step * 0.35;
    if (cloud.i > WORLD.grid.tiles + 4) cloud.i = -4;
  }
}

/** Позиция чайки в момент времени (по орбите). */
export function gullTile(gull: Gull, time: number): { i: number; j: number; h: number; flap: number } {
  const angle = gull.phase + time * gull.speed;
  return {
    i: gull.ci + Math.cos(angle) * gull.radius,
    j: gull.cj + Math.sin(angle) * gull.radius * 0.62,
    h: gull.height + Math.sin(angle * 2.3) * 0.28,
    flap: Math.sin(time * 6 + gull.phase),
  };
}

/** Ближайший порт к точке экрана (в радиусе pickRadius пикселей), либо null. */
export function hitTestPort(
  screenX: number,
  screenY: number,
  cam: Camera,
  vp: Viewport,
  geo: TileGeometry,
  pickRadius = 46,
): string | null {
  let best: string | null = null;
  let bestDist = pickRadius;
  for (const port of WORLD.ports) {
    const tile = portTile(port);
    const pt = tileToScreen(tile.i, tile.j, 0.4, cam, vp, geo);
    const dist = Math.hypot(pt.x - screenX, pt.y - screenY);
    if (dist < bestDist) {
      bestDist = dist;
      best = port.id;
    }
  }
  return best;
}

/** Ближайший NPC-корабль к точке экрана (для подсказок), либо null. */
export function hitTestShip(
  world: WorldState,
  screenX: number,
  screenY: number,
  cam: Camera,
  vp: Viewport,
  geo: TileGeometry,
  pickRadius = 34,
): TrafficShip | null {
  let best: TrafficShip | null = null;
  let bestDist = pickRadius;
  for (const ship of world.ships) {
    const pt = tileToScreen(ship.i, ship.j, 0.3, cam, vp, geo);
    const dist = Math.hypot(pt.x - screenX, pt.y - screenY);
    if (dist < bestDist) {
      bestDist = dist;
      best = ship;
    }
  }
  return best;
}

/** Позиция игрока в тайлах: в порту — у причала, в море — вдоль маршрута. */
export function playerTile(
  portId: string,
  voyage: { from: string; to: string; progress: number } | null,
): { i: number; j: number; heading: number } {
  if (!voyage) {
    const port = WORLD_PORT_BY_ID[portId];
    const tile = port ? portTile(port) : { i: 0, j: 0 };
    return { i: tile.i + 0.9, j: tile.j + 1.1, heading: Math.PI / 4 };
  }
  const from = WORLD_PORT_BY_ID[voyage.from];
  const to = WORLD_PORT_BY_ID[voyage.to];
  if (!from || !to) return { i: 0, j: 0, heading: 0 };
  const pa = portTile(from);
  const pb = portTile(to);
  return {
    i: lerp(pa.i, pb.i, voyage.progress) + 0.4,
    j: lerp(pa.j, pb.j, voyage.progress) + 0.5,
    heading: Math.atan2(pb.j - pa.j, pb.i - pa.i),
  };
}

/** Дистанция между портами в тайлах (для карточки «сколько идти»). */
export function portDistanceTiles(fromId: string, toId: string): number {
  const a = WORLD_PORT_BY_ID[fromId];
  const b = WORLD_PORT_BY_ID[toId];
  if (!a || !b) return 0;
  const pa = portTile(a);
  const pb = portTile(b);
  return Math.hypot(pa.i - pb.i, pa.j - pb.j);
}

/** Видима ли точка мира на экране (для отсечения тяжёлых эффектов). */
export function isTileOnScreen(
  i: number,
  j: number,
  cam: Camera,
  vp: Viewport,
  geo: TileGeometry,
  pad = 120,
): boolean {
  const pt = tileToScreen(i, j, 0, cam, vp, geo);
  return pt.x > -pad && pt.x < vp.width + pad && pt.y > -pad && pt.y < vp.height + pad;
}

/** Утилита для рендера: экранные координаты точки мира. */
export function tileScreen(
  i: number,
  j: number,
  h: number,
  cam: Camera,
  vp: Viewport,
  geo: TileGeometry,
): { x: number; y: number } {
  return tileToScreen(i, j, h, cam, vp, geo);
}

/** Утилита для кликов: тайл из точки экрана. */
export function screenTile(
  x: number,
  y: number,
  cam: Camera,
  vp: Viewport,
  geo: TileGeometry,
): { i: number; j: number } {
  return screenToTile(x, y, cam, vp, geo);
}
