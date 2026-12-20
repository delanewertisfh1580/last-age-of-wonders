/**
 * Кампания демо: товары и экономика портов.
 * Порты и их экономика — из `content/web-world.json` (единый источник данных);
 * здесь — сопоставление с доменным контрактом рынка и параметры судна.
 */
import { createMarket, type GoodId, type MarketState } from '../../domain/economy/Economy.js';
import { WORLD, portTile, WORLD_PORT_BY_ID } from './world/config.js';

/** Товары кампании: зерно → железо → эфир (дешёвое сырьё → дорогая магия). */
export interface GoodDef {
  readonly id: GoodId;
  readonly name: string;
  readonly icon: string;
  readonly base: number;
}

export const GOODS: readonly GoodDef[] = [
  { id: 'grain', name: 'Зерно', icon: '🌾', base: 14 },
  { id: 'iron', name: 'Железо', icon: '⛓', base: 30 },
  { id: 'aether', name: 'Эфир', icon: '✦', base: 72 },
];

export const GOOD_BY_ID: Readonly<Record<string, GoodDef>> = Object.fromEntries(
  GOODS.map((good) => [good.id, good]),
);

export interface PortDef {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly faction: string;
  readonly x: number;
  readonly y: number;
  readonly prices: Readonly<Record<GoodId, number>>;
  readonly stock: Readonly<Record<GoodId, number>>;
  readonly demand: Readonly<Record<GoodId, number>>;
  readonly tariff: number;
}

/** Восемь портов кампании — данные мира, приведённые к контракту рынка. */
export const PORTS: readonly PortDef[] = WORLD.ports.map((port) => {
  const tile = portTile(port);
  return {
    id: port.id,
    name: port.name,
    tagline: port.tagline,
    faction: port.faction,
    x: tile.i,
    y: tile.j,
    prices: { ...port.prices } as Readonly<Record<GoodId, number>>,
    stock: { ...port.stock } as Readonly<Record<GoodId, number>>,
    demand: { ...port.demand } as Readonly<Record<GoodId, number>>,
    tariff: port.tariff,
  };
});

export const PORT_BY_ID: Readonly<Record<string, PortDef>> = Object.fromEntries(
  PORTS.map((port) => [port.id, port]),
);

/** Рынок каждого порта в начальном состоянии кампании. */
export function createPortMarkets(): Map<string, MarketState> {
  const markets = new Map<string, MarketState>();
  for (const port of PORTS) {
    markets.set(port.id, createMarket(port.id, port.prices, port.stock, port.demand, port.tariff));
  }
  return markets;
}

export const START_PORT = 'brasshaven';
export const START_MONEY = 320;
export const MAX_HULL = 100;
export const START_CARGO = 20;
export const MAX_CARGO = 40;
export const SHIP_POWER = 16;
export const SHIP_ARMOR = 3;

/** Проверка для сценариев: порт кампании существует в мире. */
export function assertWorldPorts(): void {
  for (const port of PORTS) {
    if (!WORLD_PORT_BY_ID[port.id]) throw new Error(`Порт ${port.id} отсутствует в web-world.json`);
  }
}
