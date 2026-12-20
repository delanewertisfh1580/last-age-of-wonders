import { describe, expect, it } from 'vitest';
import {
  createWorld,
  updateWorld,
  gullTile,
  hitTestPort,
  hitTestShip,
  playerTile,
  portDistanceTiles,
} from '../../src/app/web/world/sim.js';
import { GEO } from '../../src/app/web/render/WorldRenderer.js';
import { tileToScreen, type Camera, type Viewport } from '../../src/app/web/world/iso.js';
import { WORLD, portTile, WORLD_PORT_BY_ID } from '../../src/app/web/world/config.js';

const VP: Viewport = { width: 960, height: 600 };

describe('living world simulation (VD-08…VD-10)', () => {
  it('мир детерминирован по сиду', () => {
    const a = createWorld('seed-x');
    const b = createWorld('seed-x');
    for (let step = 0; step < 120; step += 1) {
      updateWorld(a, 0.05);
      updateWorld(b, 0.05);
    }
    expect(a.ships.map((s) => [s.i, s.j, s.t, s.direction])).toEqual(b.ships.map((s) => [s.i, s.j, s.t, s.direction]));
    expect(a.clouds.map((c) => [c.i, c.j])).toEqual(b.clouds.map((c) => [c.i, c.j]));
  });

  it('NPC-корабли держатся на маршрутах между существующими портами', () => {
    const world = createWorld('seed-y');
    for (let step = 0; step < 300; step += 1) updateWorld(world, 0.05);
    for (const ship of world.ships) {
      const [aId, bId] = WORLD.routes[ship.routeIndex];
      const pa = portTile(WORLD_PORT_BY_ID[aId]);
      const pb = portTile(WORLD_PORT_BY_ID[bId]);
      const minI = Math.min(pa.i, pb.i) - 0.01;
      const maxI = Math.max(pa.i, pb.i) + 0.01;
      const minJ = Math.min(pa.j, pb.j) - 0.01;
      const maxJ = Math.max(pa.j, pb.j) + 0.01;
      expect(ship.i).toBeGreaterThanOrEqual(minI);
      expect(ship.i).toBeLessThanOrEqual(maxI);
      expect(ship.j).toBeGreaterThanOrEqual(minJ);
      expect(ship.j).toBeLessThanOrEqual(maxJ);
    }
  });

  it('трафик увёртывается от краёв: направление меняется, а не телепортирует', () => {
    const world = createWorld('seed-z');
    const first = world.ships[0];
    first.t = 0.999;
    first.direction = 1;
    for (let step = 0; step < 6; step += 1) updateWorld(world, 0.1);
    expect(first.direction).toBe(-1);
    expect(first.t).toBeLessThanOrEqual(1);
    expect(first.t).toBeGreaterThan(0.9);
  });

  it('количество судов соответствует конфигу (VD-08)', () => {
    const world = createWorld('seed-count');
    expect(world.ships.length).toBe(WORLD.traffic.ships);
    expect(world.gulls.length).toBe(WORLD.ambient.gulls);
    expect(world.clouds.length).toBe(WORLD.ambient.clouds);
  });

  it('чайки летают по орбите и хлопают крыльями', () => {
    const world = createWorld('seed-gulls');
    const gull = world.gulls[0];
    const t1 = gullTile(gull, 1);
    const t2 = gullTile(gull, 5);
    expect(t1.h).toBeGreaterThan(0);
    expect(Math.abs(t1.i - t2.i) + Math.abs(t1.j - t2.j)).toBeGreaterThan(0.01);
  });

  it('hitTestPort находит порт по экранной точке и отдаёт null в море', () => {
    const cam: Camera = { fi: 20, fj: 20, zoom: 1 };
    const port = WORLD.ports[0];
    const tile = portTile(port);
    const pt = tileToScreen(tile.i, tile.j, 0.4, cam, VP, GEO);
    expect(hitTestPort(pt.x, pt.y, cam, VP, GEO)).toBe(port.id);
    expect(hitTestPort(-500, -500, cam, VP, GEO)).toBeNull();
  });

  it('hitTestShip находит ближайший корабль', () => {
    const world = createWorld('seed-hit');
    const cam: Camera = { fi: 20, fj: 20, zoom: 1 };
    const ship = world.ships[0];
    const pt = tileToScreen(ship.i, ship.j, 0.3, cam, VP, GEO);
    const hit = hitTestShip(world, pt.x, pt.y, cam, VP, GEO);
    expect(hit?.id).toBe(ship.id);
  });

  it('playerTile ведёт корабль вдоль маршрута перехода', () => {
    const at = playerTile('brasshaven', null);
    const port = WORLD_PORT_BY_ID['brasshaven'];
    const tile = portTile(port);
    expect(at.i).toBeCloseTo(tile.i + 0.9, 6);

    const mid = playerTile('brasshaven', { from: 'brasshaven', to: 'ironcove', progress: 0.5 });
    const target = portTile(WORLD_PORT_BY_ID['ironcove']);
    expect(mid.i).toBeGreaterThan(Math.min(tile.i, target.i));
    expect(mid.i).toBeLessThan(Math.max(tile.i, target.i));
  });

  it('portDistanceTiles считает расстояние между портами', () => {
    expect(portDistanceTiles('brasshaven', 'brasshaven')).toBe(0);
    expect(portDistanceTiles('brasshaven', 'aetherport')).toBeGreaterThan(1);
  });
});
