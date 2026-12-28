import { TestBed } from '@angular/core/testing';
import { AssemblyInspector } from './assembly-inspector';
import { cityDemand, STANDARD_CITY } from './city-demand';
import { reserveCapacity } from './energy-flow';
import {
  advanceNetwork,
  balance,
  dataCentreDemand,
  Demand,
  IDLE_NETWORK,
  NetworkState,
  PowerBalance,
  reserveTarget,
} from './energy-balance';

const generation = { unitCount: 10, netPowerPerUnitGw: 2, reserveUnits: 16, reserveUnitMw: 300 };
const peak = cityDemand({ ...STANDARD_CITY, weather: 'Heatwave', electrification: 100 }).requested;
const high: Demand = { dataCentreOn: true, workload: 1, reserve: 4.8, city: peak };

function advance(state: NetworkState, elapsedMs: number, demand = high, on = true) {
  return advanceNetwork(state, 20, demand, { from: state.generation, elapsedMs, on });
}

function checkBalance({ exported, losses, delivered, city, region, dataCentre }: PowerBalance) {
  expect(delivered + losses).toBeCloseTo(exported, 10);
  expect(city + region + dataCentre).toBeCloseTo(delivered, 10);
  expect(region).toBeGreaterThanOrEqual((delivered - dataCentre) / 4 - 1e-10);
}

describe('modular reserve', () => {
  it('covers the hottest hour even at maximum computing draw and preserves the towns’ share', () => {
    const reserve = reserveTarget(20, 4.8, 5.15, peak);
    expect(reserve).toBe(3.907);
    const boosted = balance(20, 1, 5.15, peak, reserve);
    expect(boosted.exported).toBeCloseTo(23.907);
    expect(boosted.losses).toBeCloseTo(0.0015 * boosted.exported ** 2, 10);
    expect(boosted.city).toBe(peak);
    expect(balance(20, 1, 5.15, peak, reserve - 0.001).city).toBeLessThan(peak);
    checkBalance(boosted);
  });

  it('covers every city scenario and computing workload at steady supply', () => {
    // At each workload use the upper bound of both computer activity waves.
    const computing = [
      0,
      ...Array.from({ length: 101 }, (_, percent) => {
        const work = percent / 100;
        return 5 * (0.3 + 0.7 * work) * (1 + 0.03 * work);
      }),
    ];
    let worstShortfall = 0;
    let maximumOutput = 0;
    let smallestTownMargin = Infinity;
    for (const weather of ['Mild', 'Heatwave', 'Cold snap'] as const) {
      for (let hour = 0; hour < 24; hour++) {
        for (let electrification = 0; electrification <= 100; electrification += 5) {
          for (const response of [false, true]) {
            const { requested } = cityDemand({ hour, weather, electrification, response });
            for (const draw of computing) {
              const reserve = reserveTarget(20, 4.8, draw, requested);
              const power = balance(20, 1, draw, requested, reserve);
              worstShortfall = Math.max(
                worstShortfall,
                requested - power.city,
                draw - power.dataCentre,
              );
              maximumOutput = Math.max(maximumOutput, power.exported);
              smallestTownMargin = Math.min(
                smallestTownMargin,
                power.region - (power.delivered - draw) / 4,
              );
            }
          }
        }
      }
    }
    expect(worstShortfall).toBe(0);
    expect(maximumOutput).toBeCloseTo(23.907, 6);
    expect(smallestTownMargin).toBeGreaterThanOrEqual(-1e-10);
  });

  it('dispatches exactly the output that a request needs at a whole MW', () => {
    // At 21 GW, losses are 0.6615 GW. After computing, 75% of 15.3385 GW serves the city.
    expect(reserveTarget(20, 4.8, 5, 11.503875)).toBe(1);
    expect(reserveTarget(20, 4.8, 5, 11.5038750001)).toBe(1.001);
    expect(reserveTarget(20, 4.8, 5, 10.800704998875)).toBe(0.001);
  });

  it('selects the smallest whole MW below, at and above all 4,801 thresholds', () => {
    const wrong: string[] = [];
    for (let mw = 0; mw <= 4800; mw++) {
      const output = 20 + mw / 1000;
      const threshold = (output - 0.0015 * output ** 2 - 5) * 0.75;
      for (const [shift, expected] of [
        [-1e-10, mw],
        [0, mw],
        [1e-10, Math.min(4800, mw + 1)],
      ] as const) {
        const reserve = reserveTarget(20, 4.8, 5, threshold + shift);
        if (reserve !== expected / 1000) wrong.push(`${mw} MW ${shift}: ${reserve}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('keeps the original base and caps dispatch when a request exceeds the reserve', () => {
    expect(reserveTarget(20, 4.8, 5.15, cityDemand(STANDARD_CITY).requested)).toBe(0);
    expect(reserveTarget(20, 0, 5.15, peak)).toBe(0);
    const capped = advance(IDLE_NETWORK, 8000, { ...high, city: 100 });
    expect(capped.power.exported).toBe(24.8);
    expect(capped.power.reserve).toBe(4.8);
    expect(capped.power.dataCentre).toBe(dataCentreDemand(20, 1, 8000));
    checkBalance(capped.power);
    checkBalance(capped.energy);
  });

  it('integrates reserve once, even when a delayed browser tick spans startup and dispatch', () => {
    const partial = advance(IDLE_NETWORK, 5000);
    expect(partial.power.exported).toBe(22);
    expect(partial.energy.reserve).toBeCloseTo(1 / 3600, 10);
    expect(partial.energy.exported).toBeCloseTo(61 / 3600, 10);
    const delayed = advance(IDLE_NETWORK, 8000);
    let regular = IDLE_NETWORK;
    for (let i = 0; i < 80; i++) regular = advance(regular, 100);
    expect(regular).toEqual(delayed);
    expect(regular.power.city).toBe(peak);
    expect(regular.energy.exported - regular.energy.reserve).toBeCloseTo(120 / 3600, 10);
    checkBalance(regular.power);
    checkBalance(regular.energy);
  });

  it('winds down when demand drops, and stops with the plant even during the reserve ramp', () => {
    const partial = advance(IDLE_NETWORK, 5000);
    const stopped = advance(partial, 4000, high, false);
    expect(stopped.power).toEqual(IDLE_NETWORK.power);
    expect(stopped.energy.reserve - partial.energy.reserve).toBeCloseTo(1 / 3600, 10);
    expect(stopped.energy.exported - partial.energy.exported).toBeCloseTo(41 / 3600, 10);
    checkBalance(stopped.energy);
    const running = advance(partial, 3000);
    for (const demand of [
      { ...high, city: 0 },
      { ...high, dataCentreOn: false },
      { ...high, reserve: 0 },
    ]) {
      const first = advance(running, 100, demand);
      expect(first.power.reserve).toBeGreaterThanOrEqual(running.power.reserve - 0.2);
      const idle = advance(first, 3000, demand);
      expect(idle.power.reserve).toBe(0);
      expect(idle.power.exported).toBe(20);
      checkBalance(idle.energy);
      expect(advance(idle, 3000).power.city).toBe(peak);
    }
  });
});

describe('reserve manifest metadata', () => {
  it('ignores malformed optional ratings', () => {
    expect(reserveCapacity(generation)).toBe(4.8);
    for (const bad of [0, -1, Infinity, NaN]) {
      expect(reserveCapacity({ ...generation, reserveUnits: bad })).toBe(0);
      expect(reserveCapacity({ ...generation, reserveUnitMw: bad })).toBe(0);
    }
    expect(reserveCapacity({ ...generation, reserveUnits: 1.5 })).toBe(0);
  });

  it('shows both capacities and counts city feeders without printing the skyline or path coordinates', () => {
    const fixture = TestBed.createComponent(AssemblyInspector);
    const host = fixture.nativeElement as HTMLElement;
    for (const name of ['energyFlow', 'cityGrid']) {
      fixture.componentRef.setInput('assembly', {
        code: name === 'cityGrid' ? 'INTAKE' : 'GRID',
        name: 'Grid',
        assemblyType: 'SYSTEM',
        directChildCount: 0,
        descendantPartCount: 1,
        bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } },
        properties: {
          netPowerMw: 300,
          demandMw: 590,
          [name]: {
            ...generation,
            ...(name === 'cityGrid' ? { plantId: 'plant' } : { cityId: 'harbor' }),
            paths: Array(18).fill([[0, 123456, 0]]),
            skyline: Array(620).fill([0, 543210, 0]),
          },
        },
      });
      fixture.detectChanges();
      expect(host.textContent).toMatch(/Net capacity\s*300 MW/);
      expect(host.textContent).toMatch(/Mean demand\s*590 MW/);
      expect(host.textContent).toContain('20 GW');
      expect(host.textContent).toContain('16 × 300 MW');
      expect(host.textContent).toContain('24.80 GW');
      expect(host.textContent).not.toMatch(/123456|543210|skyline/);
      if (name === 'cityGrid') expect(host.textContent).toMatch(/District feeders\s*18/);
    }
  });
});
