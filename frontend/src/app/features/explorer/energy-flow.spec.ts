import { TestBed } from '@angular/core/testing';
import { advanceGeneration, EnergyFlow, hasGeneration } from './energy-flow';

const generation = { unitCount: 10, netPowerPerUnitGw: 2 };

describe('generation metadata', () => {
  it('only enables the optional simulation for usable parameters', () => {
    expect(hasGeneration(generation)).toBe(true);
    for (const bad of [
      null,
      undefined,
      {},
      { unitCount: 2 },
      { ...generation, unitCount: 1.5 },
      { ...generation, unitCount: 0 },
      { ...generation, unitCount: 1e9 },
      { ...generation, cityId: {} },
      { ...generation, plantId: 123 },
      { ...generation, feeders: 'bad' },
      { ...generation, feeders: [null] },
      {
        ...generation,
        feeders: [{ id: 'a', name: 'Test', sector: 'residential', feeder: 1, demandMw: 0 }],
      },
      { ...generation, netPowerPerUnitGw: -1 },
      { ...generation, netPowerPerUnitGw: Infinity },
    ]) {
      expect(hasGeneration(bad)).toBe(false);
    }
  });

  it('accounts for elapsed time beyond either ramp even when the browser throttles timers', () => {
    const start = advanceGeneration(0, true, 62000);
    expect(start.fraction).toBe(1);
    expect(start.fullPowerHours).toBeCloseTo(60 / 3600, 10);
    const stop = advanceGeneration(1, false, 62000);
    expect(stop.fraction).toBe(0);
    expect(stop.fullPowerHours).toBeCloseTo(2 / 3600, 10);
  });

  it('reverses a partial ramp without jumping to full power or double counting energy', () => {
    const up = advanceGeneration(0, true, 1000);
    const down = advanceGeneration(up.fraction, false, 2000);
    expect(up.fraction).toBe(0.25);
    expect(down.fraction).toBe(0);
    expect(up.fullPowerHours + down.fullPowerHours).toBeCloseTo(0.25 / 3600, 10);
  });
});

describe('EnergyFlow', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup() {
    const fixture = TestBed.createComponent(EnergyFlow);
    fixture.componentRef.setInput('generation', generation);
    const fractions: number[] = [];
    fixture.componentInstance.fractionChange.subscribe((value) => fractions.push(value));
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const power = host.querySelector<HTMLButtonElement>('[role=switch]');
    const collapse = host.querySelector<HTMLButtonElement>('[aria-expanded]');
    if (!power || !collapse) throw new Error('Missing controls');
    const read = (name: string) =>
      host.querySelector(`[data-testid="${name}"]`)?.textContent.trim();
    const tick = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };
    return { fixture, host, power, collapse, fractions, tick, read };
  }

  it('shows each unit and generator, drives the scene, then holds accumulated energy offline', () => {
    const { host, power, tick, fractions, read } = setup();
    expect(power.getAttribute('aria-checked')).toBe('false');
    expect(host.querySelectorAll('svg rect')).toHaveLength(10);
    expect(host.querySelectorAll('svg circle')).toHaveLength(10);
    expect(host.querySelector('.pulses')).toBeNull();
    expect(read('net-output')).toBe('0.00 GW');
    expect(read('session-energy')).toBe('0.0000 GWh');
    power.click();
    tick(2000);
    expect(power.getAttribute('aria-checked')).toBe('true');
    expect(read('net-output')).toBe('10.00 GW');
    expect(fractions.at(-1)).toBeCloseTo(0.5);
    expect(host.querySelector('.pulses')).not.toBeNull();
    tick(3000);
    expect(read('net-output')).toBe('20.00 GW');
    expect(fractions.at(-1)).toBe(1);
    expect(read('session-energy')).toBe('0.0167 GWh');
    power.click();
    tick(4100);
    expect(read('net-output')).toBe('0.00 GW');
    expect(fractions.at(-1)).toBe(0);
    expect(host.querySelector('.pulses')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    tick(20000);
    expect(read('session-energy')).toBe('0.0278 GWh');
  });

  it('keeps the switch available when a small window starts with the diagram collapsed', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { power, collapse, tick, read } = setup();
    expect(collapse.getAttribute('aria-expanded')).toBe('false');
    power.click();
    tick(2000);
    expect(power.getAttribute('aria-checked')).toBe('true');
    expect(read('net-output')).toBeUndefined();
    expect(read('compact-output')).toBe('10.00 GW');
    collapse.click();
    tick(0);
    expect(read('compact-output')).toBeUndefined();
    expect(read('net-output')).toBe('10.00 GW');
  });

  it('keeps measuring while collapsed and stops on departure', () => {
    const { fixture, power, collapse, tick, read, fractions } = setup();
    power.click();
    collapse.click();
    tick(1000);
    expect(collapse.getAttribute('aria-expanded')).toBe('false');
    expect(read('net-output')).toBeUndefined();
    collapse.click();
    tick(1000);
    expect(read('net-output')).toBe('10.00 GW');
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(fractions.at(-1)).toBeCloseTo(0.5);
  });
});
