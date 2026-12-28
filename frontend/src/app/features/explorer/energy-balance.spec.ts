import {
  advanceNetwork,
  balance,
  dataCentreDemand,
  IDLE_NETWORK,
  NetworkState,
  PowerBalance,
} from './energy-balance';

const CAPACITY = 20;
const FULL = { dataCentreOn: true, workload: 1 };

function expectBalanced({ exported, losses, delivered, dataCentre, region }: PowerBalance) {
  expect(losses + delivered).toBeCloseTo(exported, 10);
  expect(dataCentre + region).toBeCloseTo(delivered, 10);
  for (const value of [exported, losses, delivered, dataCentre, region])
    expect(value).toBeGreaterThanOrEqual(0);
}

describe('energy balance', () => {
  it('distributes the export and loses a quarter as much at half the power', () => {
    const full = balance(CAPACITY, 1, 5);
    expect(full.losses).toBeCloseTo(0.6);
    expect(full.region).toBeCloseTo(14.4);
    expect(balance(CAPACITY, 0.5, 5).losses).toBeCloseTo(0.15);
    expectBalanced(full);
  });

  it('never supplies more than the plant delivers', () => {
    const start = balance(CAPACITY, 0.1, 5);
    expect(start.dataCentre).toBe(start.delivered);
    expect(start.region).toBe(0);
    expectBalanced(balance(CAPACITY, 0, 5));
  });

  it('needs power for idle computers and more for work', () => {
    expect(dataCentreDemand(CAPACITY, 0, 1234)).toBeCloseTo(1.5);
    for (let ms = 0; ms < 20_000; ms += 250) {
      const demand = dataCentreDemand(CAPACITY, 1, ms);
      expect(Math.abs(demand - 5)).toBeLessThanOrEqual(0.15);
    }
  });

  it('stays balanced through the ramps of the plant and of the data centre', () => {
    let state: NetworkState = IDLE_NETWORK;
    for (let i = 0; i < 200; i++) {
      const on = i < 120;
      const demand = { dataCentreOn: i < 60 || i > 90, workload: (i % 10) / 10 };
      state = advanceNetwork(state, CAPACITY, demand, {
        from: state.generation,
        on,
        elapsedMs: 97,
      });
      expectBalanced(state.power);
      expectBalanced(state.energy);
    }
    expect(state.power.exported).toBe(0);
    expect(state.energy.dataCentre).toBeGreaterThan(0);
  });

  it.each([400, 1000])('stops drawing after a delayed %d ms partial shutdown', (elapsedMs) => {
    const running = advanceNetwork(IDLE_NETWORK, CAPACITY, FULL, { from: 0, on: true, elapsedMs });
    expect(running.power.exported).toBeGreaterThan(0);
    const stopped = advanceNetwork(running, CAPACITY, FULL, {
      from: running.generation,
      on: false,
      elapsedMs,
    });
    expect(stopped.generation).toBe(0);
    expect(stopped.power).toEqual(IDLE_NETWORK.power);
    expect(stopped.energy.exported).toBeGreaterThan(running.energy.exported);
    expectBalanced(stopped.energy);
  });

  it('gives the same result for one long tick as for many short ones', () => {
    const long = advanceNetwork(IDLE_NETWORK, CAPACITY, FULL, {
      from: 0,
      on: true,
      elapsedMs: 60_000,
    });
    let short: NetworkState = IDLE_NETWORK;
    for (let i = 0; i < 600; i++)
      short = advanceNetwork(short, CAPACITY, FULL, {
        from: short.generation,
        on: true,
        elapsedMs: 100,
      });
    expect(long.energy.exported).toBeCloseTo((20 * 58) / 3600, 8);
    expect(long.energy.dataCentre).toBeCloseTo(short.energy.dataCentre, 8);
    expect(long.power.region).toBeCloseTo(short.power.region, 8);
  });
});
