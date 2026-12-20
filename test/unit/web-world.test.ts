import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv } from 'ajv';
import {
  WORLD,
  validateWorldConfig,
  portTile,
  WORLD_PORT_BY_ID,
} from '../../src/app/web/world/config.js';
import { PORTS, GOODS, START_PORT, assertWorldPorts } from '../../src/app/web/campaign.js';

const contentRoot = join(process.cwd(), 'content');

describe('web world config (VD-07, VD-12)', () => {
  it('content/web-world.json проходит JSON Schema', () => {
    const schema = JSON.parse(readFileSync(join(contentRoot, 'schemas/web-world.json'), 'utf8')) as object;
    const data = JSON.parse(readFileSync(join(contentRoot, 'web-world.json'), 'utf8')) as unknown;
    const ajv = new Ajv({ allErrors: true });
    const validate = ajv.compile(schema);
    const ok = validate(data);
    if (!ok) throw new Error(ajv.errorsText(validate.errors ?? []));
    expect(ok).toBe(true);
  });

  it('инварианты ссылочной целостности соблюдены', () => {
    expect(validateWorldConfig(WORLD)).toEqual([]);
  });

  it('минимум 8 портов, все уникальны и лежат в пределах сетки', () => {
    expect(WORLD.ports.length).toBeGreaterThanOrEqual(8);
    const ids = new Set(WORLD.ports.map((p) => p.id));
    expect(ids.size).toBe(WORLD.ports.length);
    for (const port of WORLD.ports) {
      const tile = portTile(port);
      expect(tile.i).toBeGreaterThan(0);
      expect(tile.i).toBeLessThan(WORLD.grid.tiles);
      expect(tile.j).toBeGreaterThan(0);
      expect(tile.j).toBeLessThan(WORLD.grid.tiles);
    }
  });

  it('все четыре фракционных архетипа представлены (SPEC-ART-006)', () => {
    const factions = new Set(WORLD.ports.map((p) => p.faction));
    expect(factions.has('industrial-steam')).toBe(true);
    expect(factions.has('ancient-arcane')).toBe(true);
    expect(factions.has('necromantic-corpse')).toBe(true);
    expect(factions.has('living-artifact')).toBe(true);
  });

  it('фонового трафика хватает для «живого мира» (VD-08)', () => {
    expect(WORLD.traffic.ships).toBeGreaterThanOrEqual(6);
    expect(WORLD.routes.length).toBeGreaterThanOrEqual(8);
  });

  it('сигналы нарратива присутствуют (VD-10)', () => {
    const types = new Set(WORLD.signals.map((s) => s.type));
    expect(types.has('cataclysm')).toBe(true);
    expect(types.has('battle')).toBe(true);
    expect(types.has('boom')).toBe(true);
  });

  it('кампания согласована с миром: 8 портов, товары покрывают экономику', () => {
    expect(() => assertWorldPorts()).not.toThrow();
    expect(PORTS.length).toBe(WORLD.ports.length);
    expect(WORLD_PORT_BY_ID[START_PORT]).toBeDefined();
    for (const port of WORLD.ports) {
      for (const good of GOODS) {
        expect(port.prices[good.id]).toBeGreaterThan(0);
        expect(port.stock[good.id]).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
