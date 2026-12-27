import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { NetworkFlow } from '../../rendering/energy/energy-network';
import type { SceneListener } from '../../rendering/scene-viewer';
import { FacilityViewers } from './facility-viewers';
import { SceneViewport } from './scene-viewport';
import { NetworkSession } from './network-session';

describe('a linked city and generating station', () => {
  it('keeps the original meters if the user goes back while the city is loading', () => {
    const session = new NetworkSession();
    session.enter('plant');
    session.connect('city');
    const previous = session.meters;
    session.enter('city');
    session.enter('plant');
    expect(session.meters).toBe(previous);
    session.enter('heating');
    expect(session.meters).not.toBe(previous);
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup() {
    const generation = { unitCount: 10, netPowerPerUnitGw: 2 };
    const feeders = [
      { id: 'one', name: 'Maple Heights', sector: 'residential', feeder: 1, demandMw: 200 },
      { id: 'two', name: 'College Hill', sector: 'education', feeder: 2, demandMw: 280 },
    ];
    const flows: NetworkFlow[] = [];
    const showSite = vi.fn();
    const setEnergyFlow = vi.fn();
    const viewers = {
      show(id: string, _host: HTMLElement, listener: SceneListener) {
        listener.onStatus({ phase: 'ready', loadedParts: 1, totalParts: 20, failedParts: 0 });
        return {
          energyFlow: id === 'plant' ? { ...generation, cityId: 'harbor' } : null,
          cityGrid: id === 'harbor' ? { ...generation, plantId: 'plant', feeders } : null,
          select: vi.fn(),
          preview: vi.fn(),
          showSite,
          setEnergyFlow,
          setNetworkFlow: (flow: NetworkFlow) => flows.push(flow),
        };
      },
      hide: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: FacilityViewers, useValue: viewers }],
    });
    const fixture = TestBed.createComponent(SceneViewport);
    const host = fixture.nativeElement as HTMLElement;
    const tick = (ms = 0) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };
    const open = (id: string) => {
      fixture.componentRef.setInput('plantId', id);
      tick();
    };
    const click = (label: string) => {
      const element = Array.from(
        host.querySelectorAll<HTMLElement>('button,input[role=switch]'),
      ).find((el) => (el.getAttribute('aria-label') ?? el.textContent.trim()) === label);
      if (!element) throw new Error('Missing ' + label);
      element.click();
      tick();
    };
    const read = (id: string) =>
      parseFloat(host.querySelector('[data-testid="' + id + '"]')?.textContent ?? '');
    const change = (name: string, value: string) => {
      const el = host.querySelector<HTMLInputElement | HTMLSelectElement>(
        '[aria-label="' + name + '"]',
      );
      if (!el) throw new Error('Missing ' + name);
      el.value = value;
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
      tick(100);
    };
    return { fixture, host, open, tick, click, read, change, flows, showSite, setEnergyFlow };
  }

  it('carries the clock through both direct links and discards it at an unrelated facility', () => {
    const { fixture, host, open, tick, click, read, flows, showSite, setEnergyFlow } = setup();
    open('plant');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/plants/harbor');
    click('City');
    expect(showSite).toHaveBeenCalledWith('city');
    click('Nuclear plant');
    tick(2000);
    expect(read('plant-power')).toBe(10);
    open('harbor');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/plants/plant');
    tick(3000);
    expect(read('plant-power')).toBe(20);
    expect(read('plant-energy')).toBeCloseTo(60 / 3600, 4);
    expect(read('city-energy')).toBeGreaterThan(0);
    expect(flows.at(-1)?.cityLoad).toBe(1);
    const strengths = flows.at(-1)?.cityFeeders;
    expect(strengths).toHaveLength(2);
    expect(strengths?.[0]).not.toBe(strengths?.[1]);
    click('City demand');
    expect(host.querySelectorAll('.daily i')).toHaveLength(24);
    expect(host.querySelector('.daily i.selected')?.getAttribute('title')).toContain('16:00');
    expect(read('city-peak')).toBeGreaterThanOrEqual(read('city-demand'));
    click('Districts');
    expect(host.querySelector('a[aria-label="Maple Heights"]')?.getAttribute('href')).toContain(
      'assembly=one',
    );
    open('plant');
    setEnergyFlow.mockClear();
    tick(100);
    expect(setEnergyFlow).toHaveBeenCalledWith(1);
    expect(read('plant-energy')).toBeCloseTo(62 / 3600, 4);
    open('heating');
    expect(host.querySelector('kw-energy-network')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    open('harbor');
    expect(read('plant-power')).toBe(0);
    expect(read('city-energy')).toBe(0);
    click('Power generation');
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows shortages, defers flexible load and preserves the controls across views', () => {
    const { open, tick, click, read, change, flows, host } = setup();
    open('harbor');
    click('Power generation');
    tick(5000);
    click('City demand');
    expect(host.querySelectorAll('[data-testid=city-sector]')).toHaveLength(9);
    change('Time of day', '3');
    const night = read('city-demand');
    change('Time of day', '16');
    expect(read('city-demand')).toBeGreaterThan(night);
    change('Weather', 'Heatwave');
    change('Electrification', '100');
    const shortage = read('city-shortfall');
    expect(shortage).toBeGreaterThan(1);
    expect(flows.at(-1)?.cityLoad).toBeLessThan(1);
    click('Demand response');
    tick(100);
    expect(read('city-shortfall')).toBeLessThan(shortage);
    expect(read('city-deferred')).toBeGreaterThan(0);
    click('Close city demand');
    expect(document.activeElement?.textContent.trim()).toBe('City demand');
    click('Hide network meters');
    expect(host.querySelector<HTMLElement>('.chain')?.hidden).toBe(true);
    click('Show network meters');
    expect(host.querySelector<HTMLElement>('.chain')?.hidden).toBe(false);
    click('Harbor City supply');
    tick(100);
    expect(flows.at(-1)?.cityFeeders).toEqual([0, 0]);
    open('plant');
    tick(100);
    click('City demand');
    expect(read('city-power')).toBe(0);
    expect(read('city-shortfall')).toBe(read('city-demand'));
    expect(read('city-deferred')).toBeGreaterThan(0);
    expect(read('region-power') + read('data-centre-power')).toBeCloseTo(19.4, 1);
  });
});
