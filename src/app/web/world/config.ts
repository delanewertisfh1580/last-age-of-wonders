/**
 * Визуальный конфиг демо-кампании: типы и загрузка `content/web-world.json`.
 * Данные отделены от кода (INT-07): добавление порта/острова/маршрута — правка JSON,
 * валидация — по схеме `content/schemas/web-world.json` (см. test/unit/web-world.test.ts).
 */
import rawWorld from '../../../../content/web-world.json' with { type: 'json' };

export type FactionId = 'industrial-steam' | 'ancient-arcane' | 'necromantic-corpse' | 'living-artifact';
export type IslandTone = 'rock' | 'crystal' | 'metal' | 'field' | 'bone';
export type PortSize = 'capital' | 'town';
export type SignalType = 'cataclysm' | 'battle' | 'boom';

export interface FactionVisual {
  readonly displayName: string;
  readonly accent: string;
  readonly accent2: string;
  readonly roof: string;
  readonly wall: string;
  readonly glow: string;
  readonly fog: string;
}

export interface IslandDef {
  readonly id: string;
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly wobble: number;
  readonly seed: number;
  readonly tone: IslandTone;
}

export interface PortEconomy {
  readonly prices: Readonly<Record<string, number>>;
  readonly stock: Readonly<Record<string, number>>;
  readonly demand: Readonly<Record<string, number>>;
  readonly tariff: number;
}

export interface PortDef extends PortEconomy {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly faction: FactionId;
  readonly size: PortSize;
  readonly island: string;
  readonly di: number;
  readonly dj: number;
}

export interface SignalDef {
  readonly id: string;
  readonly type: SignalType;
  readonly label: string;
  readonly i?: number;
  readonly j?: number;
  readonly port?: string;
}

export interface WebWorldConfig {
  readonly version: 1;
  readonly meta?: { readonly title?: string; readonly seed?: string; readonly note?: string };
  readonly grid: {
    readonly tiles: number;
    readonly tileW: number;
    readonly tileH: number;
    readonly blockH: number;
  };
  readonly palette: {
    readonly seaDeep: string;
    readonly seaMid: string;
    readonly seaShallow: string;
    readonly seaFoam: string;
    readonly seaCrest: string;
    readonly horizon: string;
    readonly vignette: string;
    readonly label: string;
    readonly labelShadow: string;
  };
  readonly factions: Readonly<Record<FactionId, FactionVisual>>;
  readonly islands: readonly IslandDef[];
  readonly ports: readonly PortDef[];
  readonly routes: readonly (readonly [string, string])[];
  readonly traffic: {
    readonly ships: number;
    readonly speedMin: number;
    readonly speedMax: number;
  };
  readonly signals: readonly SignalDef[];
  readonly ambient: {
    readonly gulls: number;
    readonly clouds: number;
    readonly crestsPerIsland: number;
  };
}

export const WORLD: WebWorldConfig = rawWorld as unknown as WebWorldConfig;

export const ISLAND_BY_ID: Readonly<Record<string, IslandDef>> = Object.fromEntries(
  WORLD.islands.map((isle) => [isle.id, isle]),
);

export const WORLD_PORT_BY_ID: Readonly<Record<string, PortDef>> = Object.fromEntries(
  WORLD.ports.map((port) => [port.id, port]),
);

/** Абсолютные координаты порта в тайлах: центр острова + смещение. */
export function portTile(port: PortDef): { i: number; j: number } {
  const isle = ISLAND_BY_ID[port.island];
  if (!isle) return { i: port.di, j: port.dj };
  return { i: isle.cx + port.di, j: isle.cy + port.dj };
}

export function worldSeed(): string {
  return WORLD.meta?.seed ?? 'brass-sea-1';
}

export interface WorldIssue {
  readonly rule: string;
  readonly message: string;
}

/** Инварианты конфига, выходящие за рамки JSON Schema (целостность ссылок). */
export function validateWorldConfig(config: WebWorldConfig): WorldIssue[] {
  const issues: WorldIssue[] = [];
  const portIds = new Set<string>();
  const isleIds = new Set<string>();

  for (const isle of config.islands) {
    if (isleIds.has(isle.id)) issues.push({ rule: 'island-unique', message: `дубль острова ${isle.id}` });
    isleIds.add(isle.id);
    if (isle.cx < 0 || isle.cy < 0 || isle.cx > config.grid.tiles || isle.cy > config.grid.tiles) {
      issues.push({ rule: 'island-bounds', message: `остров ${isle.id} вне сетки` });
    }
  }

  for (const port of config.ports) {
    if (portIds.has(port.id)) issues.push({ rule: 'port-unique', message: `дубль порта ${port.id}` });
    portIds.add(port.id);
    if (!isleIds.has(port.island)) {
      issues.push({ rule: 'port-island', message: `порт ${port.id} ссылается на несуществующий остров ${port.island}` });
    }
    if (!(port.faction in config.factions)) {
      issues.push({ rule: 'port-faction', message: `порт ${port.id}: неизвестная фракция ${port.faction}` });
    }
  }

  config.routes.forEach((route, index) => {
    const [a, b] = route;
    if (a === b) issues.push({ rule: 'route-loop', message: `маршрут #${index}: ${a} → ${a}` });
    if (!portIds.has(a) || !portIds.has(b)) {
      issues.push({ rule: 'route-ports', message: `маршрут #${index}: неизвестные порты ${a}, ${b}` });
    }
  });

  for (const signal of config.signals) {
    if (signal.type === 'boom' && (!signal.port || !portIds.has(signal.port))) {
      issues.push({ rule: 'signal-port', message: `сигнал ${signal.id}: неизвестный порт ${signal.port ?? '—'}` });
    }
    if ((signal.type === 'cataclysm' || signal.type === 'battle') && (signal.i === undefined || signal.j === undefined)) {
      issues.push({ rule: 'signal-coords', message: `сигнал ${signal.id}: нет координат` });
    }
  }

  return issues;
}
