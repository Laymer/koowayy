import { cityDemand, districtLoads, STANDARD_CITY } from './city-demand';
import { advanceNetwork, balance, IDLE_NETWORK } from './energy-balance';

describe('Harbor City demand', () => {
  it('averages 5,708 MW on a mild day and reaches a summer peak near 11 GW', () => {
    const hours = Array.from({ length: 24 }, (_, hour) => hour);
    const mild = hours.map((hour) => cityDemand({ ...STANDARD_CITY, hour }).requested);
    const hot = hours.map(
      (hour) => cityDemand({ ...STANDARD_CITY, hour, weather: 'Heatwave' }).requested,
    );
    expect(mild.reduce((a, b) => a + b) / 24).toBeCloseTo(5.708, 10);
    expect(Math.max(...hot)).toBeGreaterThan(10.8);
    expect(Math.max(...hot)).toBeLessThan(11);
    expect(Math.max(...hot)).toBe(hot[16]);
    expect(mild[3]).toBeLessThan(mild[16] ?? 0);
  });

  it('adds winter heating and new equipment, then accounts for each deferred load once', () => {
    const cold = { ...STANDARD_CITY, weather: 'Cold snap' as const, hour: 7 };
    const allElectric = { ...cold, electrification: 100 };
    const before = cityDemand(allElectric);
    const after = cityDemand({ ...allElectric, response: true });
    expect(cityDemand(cold).requested).toBeGreaterThan(
      cityDemand({ ...STANDARD_CITY, hour: 7 }).requested,
    );
    expect(before.requested).toBeGreaterThan(cityDemand(cold).requested);
    expect(before.requested - after.requested).toBeCloseTo(after.deferred, 10);
    expect(after.deferred).toBeGreaterThan(0);
    expect(after.sectors).toHaveLength(9);
    expect(after.sectors.every((s) => s.gw > 0 && s.deferred > 0)).toBe(true);
  });

  it('allocates the sector totals across the 18 district meters', () => {
    const districtMeters: [string, number][] = [
      ['residential', 200],
      ['education', 280],
      ['transport', 320],
      ['leisure', 290],
      ['health', 300],
      ['industry', 340],
      ['industry', 380],
      ['commercial', 420],
      ['commercial', 590],
      ['commercial', 540],
      ['civic', 370],
      ['residential', 300],
      ['transport', 190],
      ['leisure', 170],
      ['residential', 230],
      ['residential', 260],
      ['transport', 280],
      ['utilities', 248],
    ];
    const demand = cityDemand({ ...STANDARD_CITY, weather: 'Heatwave', response: true });
    const loads = districtLoads(
      demand,
      districtMeters.map(([sector, demandMw], i) => ({
        sector,
        demandMw,
        id: String(i),
        feeder: i + 1,
        name: String(i),
      })),
    );
    expect(loads.reduce((sum, d) => sum + d.gw, 0)).toBeCloseTo(demand.requested, 10);
    expect(loads.every((d) => d.gw > 0)).toBe(true);
  });

  it('reserves one quarter for towns and sends them unused power', () => {
    const full = balance(20, 1, 5, 13);
    expect(full.city).toBeCloseTo(10.8);
    expect(full.region).toBeCloseTo(3.6);
    expect(balance(20, 1, 5, 4).region).toBeCloseTo(10.4);
    expect(balance(20, 1, 5, 0).region).toBeCloseTo(14.4);
    expect(balance(20, 0.1, 5, 13).city).toBe(0);
  });

  it('conserves power and energy through changing demand, disconnection and shutdown', () => {
    let state = IDLE_NETWORK;
    for (const [ms, on, city] of [
      [1200, true, 7],
      [2000, false, 7],
      [11000, true, 14],
      [4000, true, 0],
      [9000, false, 9],
    ] as const) {
      state = advanceNetwork(
        state,
        20,
        { city, dataCentreOn: true, workload: 0.8 },
        { from: state.generation, on, elapsedMs: ms },
      );
      for (const { exported, losses, delivered, dataCentre, region, city: consumed } of [
        state.power,
        state.energy,
      ]) {
        expect(exported).toBeCloseTo(losses + delivered, 10);
        expect(delivered).toBeCloseTo(consumed + region + dataCentre, 10);
        expect(region).toBeGreaterThanOrEqual(0);
        expect(consumed).toBeGreaterThanOrEqual(0);
      }
      expect(state.power.city).toBeLessThanOrEqual(city);
    }
    expect(state.energy.city).toBeGreaterThan(0);
    expect(state.power.city).toBe(0);
  });
});
