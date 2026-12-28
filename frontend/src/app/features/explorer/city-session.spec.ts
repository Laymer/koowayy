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

  it('keeps city settings and the direct link when reopening the same plant', () => {
    const session = new NetworkSession();
    session.enter('plant');
    session.connect('city');
    const before = session.meters;
    before.conditions.update((current) => ({ ...current, hour: 3, weather: 'Cold snap' }));
    session.enter('plant');
    expect(session.meters).toBe(before);
    session.enter('city');
    expect(session.meters.conditions()).toMatchObject({ hour: 3, weather: 'Cold snap' });
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup(reserve = false) {
    const generation = {
      unitCount: 10,
      netPowerPerUnitGw: 2,
      ...(reserve && { reserveUnits: 16, reserveUnitMw: 300 }),
    };
    const feeders = [
      { id: 'one', name: 'Maple Heights', sector: 'residential', feeder: 1, demandMw: 200 },
      { id: 'two', name: 'College Hill', sector: 'education', feeder: 2, demandMw: 280 },
    ];
    const flows: NetworkFlow[] = [];
    const showSite = vi.fn();
    const showOverview = vi.fn();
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
          showOverview,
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
    const input = (name: string, value: string) => {
      const el = host.querySelector<HTMLInputElement | HTMLSelectElement>(
        '[aria-label="' + name + '"]',
      );
      if (!el) throw new Error('Missing ' + name);
      el.value = value;
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
    };
    const change = (name: string, value: string) => {
      input(name, value);
      tick(100);
    };
    return {
      fixture,
      host,
      open,
      tick,
      click,
      read,
      input,
      change,
      flows,
      showSite,
      showOverview,
      setEnergyFlow,
    };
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

  it('compares base and upgraded supply without closing the city demand chart', () => {
    const { open, click, tick, read, change } = setup(true);
    open('harbor');
    click('Power generation');
    click('City demand');
    change('Weather', 'Heatwave');
    change('Electrification', '100');
    tick(7600);
    expect(read('demand-reserve')).toBeGreaterThan(0);
    expect(read('demand-reserve')).toBe(read('reserve-power'));
    click('Use base only');
    tick(3000);
    expect(read('demand-reserve')).toBe(0);
    expect(read('city-shortfall')).toBeGreaterThan(0);
    click('Enable reserve');
    tick(3000);
    expect(read('city-shortfall')).toBe(0);
    expect(read('demand-reserve')).toBeGreaterThan(0);
  });

  it('dispatches reserve once, carries it between sites and powers down the entire grid', () => {
    const { open, tick, click, read, change, flows } = setup(true);
    open('plant');
    expect(read('plant-capacity')).toBe(24.8);
    click('Power generation');
    tick(5000);
    expect(read('plant-power')).toBe(20);
    expect(read('reserve-power')).toBe(0);
    expect(flows.at(-1)?.reserve).toBe(0);

    change('Workload', '100');
    click('City demand');
    change('Weather', 'Heatwave');
    change('Electrification', '100');
    expect(read('city-shortfall')).toBeGreaterThan(1);
    tick(3000);
    const boosted = read('plant-power');
    expect(boosted).toBeGreaterThan(23);
    expect(boosted).toBeLessThan(24.8);
    expect(read('city-shortfall')).toBe(0);
    expect(read('city-power')).toBe(read('city-demand'));
    expect(read('net-output')).toBe(boosted);
    expect(read('reserve-power')).toBeCloseTo(boosted - 20, 2);
    expect(flows.at(-1)?.reserve).toBeCloseTo((boosted - 20) / 4.8, 2);
    expect(flows.at(-1)?.exported).toBeCloseTo(boosted / 24.8, 2);
    const energy = read('plant-energy');
    expect(read('session-energy')).toBe(energy);
    click('Close city demand');
    click('Collapse energy flow');
    expect(read('compact-output')).toBe(boosted);

    open('harbor');
    expect(read('plant-power')).toBe(boosted);
    expect(read('session-energy')).toBe(energy);
    click('Automatic reserve');
    tick(2500);
    expect(read('plant-power')).toBe(20);
    expect(read('plant-energy')).toBeGreaterThan(energy);
    click('City demand');
    expect(read('city-shortfall')).toBeGreaterThan(2);
    click('Close city demand');
    open('plant');
    tick(1000);
    expect(read('reserve-power')).toBe(0);
    click('Automatic reserve');
    tick(3000);
    expect(read('plant-power')).toBeGreaterThan(23);

    click('Power grid');
    tick(4000);
    expect(read('net-output')).toBe(0);
    expect(read('reserve-power')).toBe(0);
    expect(read('session-energy')).toBe(read('plant-energy'));
    expect(flows.at(-1)).toMatchObject({ exported: 0, reserve: 0, city: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves Home to the time slider and resets the camera from the scene', () => {
    const { host, open, click, showOverview } = setup();
    open('plant');
    click('City demand');
    const hour = host.querySelector('[aria-label="Time of day"]');
    const scene = host.querySelector('[role="img"]');
    if (!hour || !scene) throw new Error('Missing time slider or 3D view');
    const home = () =>
      new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true });
    expect(hour.dispatchEvent(home())).toBe(true);
    expect(showOverview).not.toHaveBeenCalled();
    expect(scene.dispatchEvent(home())).toBe(false);
    expect(showOverview).toHaveBeenCalledOnce();
  });

  it('keeps rapid changes to the hour and weather between renders', () => {
    const { open, tick, click, read, input, change, host } = setup();
    open('plant');
    click('City demand');
    const mild = read('city-demand');
    change('Time of day', '0');
    input('Time of day', '16');
    input('Weather', 'Heatwave');
    tick();
    expect(host.querySelector('[aria-label="Time of day"]')?.getAttribute('aria-valuetext')).toBe(
      '16:00',
    );
    expect(read('city-demand')).toBeGreaterThan(mild);
    input('Electrification', '100');
    const response = host.querySelector<HTMLInputElement>('[aria-label="Demand response"]');
    if (!response) throw new Error('Missing demand response control');
    response.click();
    response.click();
    tick();
    expect(read('city-demand')).toBeCloseTo(13.42, 2);
    expect(host.querySelector('[data-testid="city-deferred"]')).toBeNull();
  });

  it('closes city demand only when the keyboard reaches a control that it covers', () => {
    const { host, open, click, tick } = setup();
    open('harbor');
    click('City demand');
    const find = (selector: string) => {
      const element = host.querySelector<HTMLElement>(selector);
      if (!element) throw new Error('Missing ' + selector);
      return element;
    };
    const place = (element: HTMLElement, x: number, y: number, width: number, height: number) =>
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(x, y, width, height));
    const panel = find('kw-city-demand');
    const workload = find('[aria-label="Workload"]');
    place(panel, 100, 100, 400, 300);
    for (const [x, y] of [
      [80, 200],
      [500, 200],
      [200, 80],
      [200, 400],
    ] as const) {
      place(workload, x, y, 20, 20);
      workload.focus();
      tick();
      expect(panel.isConnected, `beside the panel at ${String(x)}, ${String(y)}`).toBe(true);
      find('[aria-label="Time of day"]').focus();
      tick();
      expect(panel.isConnected).toBe(true);
    }
    place(workload, 490, 200, 20, 20);
    const matches = vi.spyOn(workload, 'matches').mockReturnValue(false);
    workload.focus();
    tick();
    expect(panel.isConnected, 'focused with a pointer').toBe(true);
    workload.blur();
    matches.mockRestore();
    workload.focus();
    tick();
    expect(panel.isConnected).toBe(false);
    expect(document.activeElement).toBe(workload);
  });

  it.each(['.toolbar button', '[aria-label="Power generation"]', '.fold'])(
    'closes city demand when %s ends up behind it',
    (selector) => {
      const { host, open, click } = setup();
      open('harbor');
      click('City demand');
      const control = host.querySelector<HTMLElement>(selector);
      const panel = host.querySelector('kw-city-demand');
      if (!control || !panel) throw new Error('Missing ' + selector);
      vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 300));
      const box = vi.spyOn(control, 'getBoundingClientRect');
      if (selector === '.fold') {
        // Focused beside the panel, and moved by its own click.
        box.mockReturnValue(new DOMRect(500, 0, 20, 20));
        control.focus();
        box.mockReturnValue(new DOMRect(300, 0, 20, 20));
        expect(panel.isConnected).toBe(true);
        click('Hide network meters');
      } else {
        box.mockReturnValue(new DOMRect(300, 0, 20, 20));
        control.focus();
      }
      TestBed.tick();
      expect(host.querySelector('kw-city-demand')).toBeNull();
      expect(document.activeElement).toBe(control);
    },
  );

  it('closes city demand with Escape from any control before clearing the selection', () => {
    const { fixture, host, open, click, tick } = setup();
    const pinned = vi.fn();
    fixture.componentInstance.pinned.subscribe(pinned);
    open('harbor');
    const escape = (selector: string, init?: KeyboardEventInit) => {
      const control = host.querySelector<HTMLElement>(selector);
      if (!control) throw new Error('Missing ' + selector);
      control.focus();
      control.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, ...init }),
      );
      tick();
    };
    for (const selector of ['[aria-label="Workload"]', '.toolbar button', '.demand']) {
      click('City demand');
      escape(selector, { ctrlKey: true });
      expect(host.querySelector('kw-city-demand')).not.toBeNull();
      escape(selector);
      expect(host.querySelector('kw-city-demand'), selector).toBeNull();
      expect(document.activeElement).toBe(host.querySelector('.demand'));
    }
    expect(pinned).not.toHaveBeenCalled();
    escape('[aria-label="Workload"]');
    expect(pinned).not.toHaveBeenCalled();
    escape('.demand');
    expect(pinned).toHaveBeenCalledExactlyOnceWith(null);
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
