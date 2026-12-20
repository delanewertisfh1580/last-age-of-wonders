import { describe, expect, it } from 'vitest';
import { GEO, WorldRenderer, portAnchor, type RenderState } from '../../src/app/web/render/WorldRenderer.js';
import { createWorld } from '../../src/app/web/world/sim.js';
import { BattleSim } from '../../src/app/web/battle/BattleSim.js';
import { WebRngService } from '../../src/infrastructure/rng/WebRngService.js';
import type { Camera } from '../../src/app/web/world/iso.js';

interface FakeCanvas {
  clientWidth: number;
  clientHeight: number;
  width: number;
  height: number;
  getContext: () => unknown;
  getBoundingClientRect: () => { left: number; top: number; width: number; height: number };
}

function makeCanvas(): { canvas: FakeCanvas; calls: string[] } {
  const calls: string[] = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(
    {},
    {
      get(_target, property: string) {
        return (..._args: unknown[]) => {
          calls.push(property);
          if (property === 'createLinearGradient' || property === 'createRadialGradient') return gradient;
          if (property === 'measureText') return { width: 12 };
          return undefined;
        };
      },
      set() {
        return true;
      },
    },
  );
  const canvas: FakeCanvas = {
    clientWidth: 960,
    clientHeight: 600,
    width: 960,
    height: 600,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 600 }),
  };
  return { canvas, calls };
}

function worldState(): RenderState {
  return {
    world: createWorld('render-test'),
    mode: 'world',
    player: { i: 12, j: 12, heading: 0.6 },
    portId: 'brasshaven',
    selectedPort: null,
    destinationPicking: false,
    battle: null,
  };
}

describe('world renderer (VD-01, VD-02, VD-06, VD-07, VD-09, VD-10)', () => {
  it('рисует изометрический мир без исключений', () => {
    const { canvas, calls } = makeCanvas();
    const renderer = new WorldRenderer(canvas as unknown as HTMLCanvasElement);
    const cam: Camera = { fi: 12, fj: 12, zoom: 1 };
    renderer.draw(worldState(), cam, 12.5);
    expect(calls.length).toBeGreaterThan(100);
    expect(calls).toContain('fill');
    expect(calls).toContain('stroke');
  });

  it('пишет подписи портов диегетически на карту (VD-06)', () => {
    const { canvas, calls } = makeCanvas();
    const renderer = new WorldRenderer(canvas as unknown as HTMLCanvasElement);
    renderer.draw(worldState(), { fi: 10, fj: 10, zoom: 1.2 }, 3);
    expect(calls).toContain('fillText');
  });

  it('режим боя рисует трассеры и полосы HP', () => {
    const { canvas, calls } = makeCanvas();
    const renderer = new WorldRenderer(canvas as unknown as HTMLCanvasElement);
    const battle = new BattleSim(
      {
        playerHp: 100,
        playerPower: 16,
        playerArmor: 3,
        enemyName: '«Пират»',
        enemyHp: 80,
        enemyPower: 10,
        enemyArmor: 1,
      },
      new WebRngService('render-battle'),
      30,
    );
    battle.update(0.5, { throttle: 1, turn: 0, fire: true });
    const state: RenderState = {
      ...worldState(),
      mode: 'battle',
      player: null,
      battle: {
        player: {
          x: battle.player.x,
          y: battle.player.y,
          heading: battle.player.heading,
          hp: battle.player.hp,
          maxHp: battle.player.maxHp,
          reload01: 0.5,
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
      },
    };
    renderer.draw(state, { fi: 20, fj: 20, zoom: 1.1 }, 7);
    expect(calls.length).toBeGreaterThan(50);
    expect(calls).toContain('arc');
  });

  it('portAnchor отдаёт экранные координаты над портом', () => {
    const cam: Camera = { fi: 10, fj: 10, zoom: 1 };
    const anchor = portAnchor('brasshaven', cam, { width: 960, height: 600 });
    expect(anchor).not.toBeNull();
    expect(anchor!.x).toBeGreaterThan(0);
    expect(anchor!.y).toBeGreaterThan(0);
    expect(portAnchor('unknown-port', cam, { width: 960, height: 600 })).toBeNull();
  });

  it('геометрия соответствует конфигу мира', () => {
    expect(GEO.tileW / GEO.tileH).toBeCloseTo(2, 6);
    expect(GEO.tiles).toBeGreaterThanOrEqual(16);
  });
});
