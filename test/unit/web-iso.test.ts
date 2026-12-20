import { describe, expect, it } from 'vitest';
import {
  clampCamera,
  clampZoom,
  followCamera,
  screenToTile,
  tileToScreen,
  visibleTileRange,
  type Camera,
  type TileGeometry,
  type Viewport,
} from '../../src/app/web/world/iso.js';

const GEO: TileGeometry = { tileW: 64, tileH: 32, blockH: 14, tiles: 46 };
const VP: Viewport = { width: 960, height: 600 };

describe('iso projection & camera (VD-02, VD-03)', () => {
  it('tileToScreen → screenToTile — точное обратное преобразование', () => {
    const cam: Camera = { fi: 12, fj: 8, zoom: 1.3 };
    for (const [i, j] of [[0, 0], [10, 4], [30, 30], [45, 2], [7, 40]]) {
      const pt = tileToScreen(i, j, 0, cam, VP, GEO);
      const back = screenToTile(pt.x, pt.y, cam, VP, GEO);
      expect(back.i).toBeCloseTo(i, 6);
      expect(back.j).toBeCloseTo(j, 6);
    }
  });

  it('высота поднимает точку вверх на blockH × zoom', () => {
    const cam: Camera = { fi: 10, fj: 10, zoom: 1 };
    const ground = tileToScreen(10, 10, 0, cam, VP, GEO);
    const raised = tileToScreen(10, 10, 2, cam, VP, GEO);
    expect(ground.x).toBeCloseTo(raised.x, 6);
    expect(ground.y - raised.y).toBeCloseTo(2 * GEO.blockH, 6);
  });

  it('фокус камеры попадает в центр экрана', () => {
    const cam: Camera = { fi: 21, fj: 17, zoom: 0.8 };
    const pt = tileToScreen(21, 17, 0, cam, VP, GEO);
    expect(pt.x).toBeCloseTo(VP.width / 2, 6);
    expect(pt.y).toBeCloseTo(VP.height / 2, 6);
  });

  it('зум ограничен коридором', () => {
    expect(clampZoom(10)).toBeLessThanOrEqual(2.2);
    expect(clampZoom(0.01)).toBeGreaterThanOrEqual(0.45);
  });

  it('clampCamera не уводит фокус далеко за сетку', () => {
    const clamped = clampCamera({ fi: -100, fj: 500, zoom: 5 }, VP, GEO);
    expect(clamped.fi).toBeGreaterThan(-30);
    expect(clamped.fj).toBeLessThan(GEO.tiles + 30);
    expect(clamped.zoom).toBeLessThanOrEqual(2.2);
  });

  it('followCamera экспоненциально приближает цель', () => {
    let cam: Camera = { fi: 0, fj: 0, zoom: 1 };
    cam = followCamera(cam, 10, 10, 0.5);
    expect(cam.fi).toBeGreaterThan(0);
    expect(cam.fi).toBeLessThan(10);
    for (let step = 0; step < 40; step += 1) cam = followCamera(cam, 10, 10, 0.25);
    expect(cam.fi).toBeCloseTo(10, 1);
  });

  it('visibleTileRange покрывает фокус', () => {
    const cam: Camera = { fi: 23, fj: 23, zoom: 1 };
    const range = visibleTileRange(cam, VP, GEO);
    expect(range.i0).toBeLessThan(23);
    expect(range.i1).toBeGreaterThan(23);
    expect(range.j0).toBeLessThan(23);
    expect(range.j1).toBeGreaterThan(23);
  });
});
