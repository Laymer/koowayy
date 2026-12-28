import {
  advanceNetwork,
  balance,
  dataCentreDemand,
  IDLE_NETWORK,
  NetworkState,
  reserveTarget,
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
  it('uses the smallest whole MW even at an exact dispatch boundary', () => {
    // At 21 GW, losses are 0.6615 GW. After computing, 75% of 15.3385 GW serves the city.
    expect(reserveTarget(20, 4.8, 5, 11.503875)).toBe(1);
    expect(reserveTarget(20, 4.8, 5, 11.5038750001)).toBe(1.001);
  });

  it('matches all 4,801 modular dispatch thresholds from the forward grid equation', () => {
    // Use the documented equation in the direction opposite to the dispatch calculation.
    // Probe the threshold itself and either side, with perturbations below the meter resolution.
    for (let mw = 0; mw <= 4800; mw++) {
      const output = 20 + mw / 1000;
      const threshold = (output - 0.0015 * output ** 2 - 5) * 0.75;
      const dispatch = (shift: number) => reserveTarget(20, 4.8, 5, threshold + shift);
      expect(dispatch(-1e-10)).toBe(mw / 1000);
      expect(dispatch(0)).toBe(mw / 1000);
      expect(dispatch(1e-10)).toBe(Math.min(4800, mw + 1) / 1000);
    }
  });

  it('conserves power and energy over a full day with irregular sampling and load changes', () => {
    // At 20 GW sustained for a day with a 4-second startup, two full-power seconds are lost.
    const day = 86_400_000;
    const intervals = [23, 971, 60_109, 119_989, 300_003];
    let state: NetworkState = IDLE_NETWORK;
    let iteration = 0;
    while (state.elapsedMs < day) {
      const elapsedMs = Math.min(
        intervals[iteration % intervals.length] ?? 0,
        day - state.elapsedMs,
      );
      const next = advanceNetwork(
        state,
        CAPACITY,
        {
          dataCentreOn: iteration % 3 !== 0,
          workload: (iteration % 101) / 100,
          city: iteration % 7 === 0 ? 0 : 13.42426,
          reserve: iteration % 2 === 0 ? 4.8 : 0,
        },
        { from: state.generation, on: true, elapsedMs },
      );
      for (const { exported, losses, delivered, dataCentre, city, region } of [
        next.power,
        next.energy,
      ]) {
        expect(exported).toBeCloseTo(losses + delivered, 7);
        expect(delivered).toBeCloseTo(dataCentre + city + region, 7);
        expect(region).toBeGreaterThanOrEqual((delivered - dataCentre) / 4 - 1e-7);
      }
      expect(next.energy.exported).toBeGreaterThanOrEqual(state.energy.exported);
      state = next;
      iteration++;
    }
    expect(state.energy.exported - state.energy.reserve).toBeCloseTo(20 * (24 - 2 / 3600), 7);
  });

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
