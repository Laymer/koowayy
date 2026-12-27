import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { NetworkFlow, NetworkSite } from '../../rendering/energy/energy-network';
import { EnergyFlow } from './energy-flow';
import { EnergyNetworkPanel } from './energy-network-panel';

/** Connects both panels as the 3D view does. */
@Component({
  imports: [EnergyFlow, EnergyNetworkPanel],
  template: `
    <kw-energy-flow #plant [generation]="generation()" (advanced)="network.advance($event)" />
    <kw-energy-network
      #network
      [generation]="generation()"
      [plantOn]="plant.enabled()"
      [plantPhase]="plant.phase()"
      (plantToggle)="plant.toggle()"
      (flowChange)="flows.push($event)"
      (siteShown)="sites.push($event)"
    />
  `,
})
class Host {
  readonly generation = signal({ unitCount: 10, netPowerPerUnitGw: 2 });
  readonly plant = viewChild.required(EnergyFlow);
  readonly flows: NetworkFlow[] = [];
  readonly sites: NetworkSite[] = [];
}

describe('EnergyNetworkPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const panel = element.querySelector('kw-energy-network');
    if (!panel) throw new Error('Missing panel');
    const find = (name: string) => {
      const control = panel.querySelector<HTMLButtonElement>(`[role=switch][aria-label="${name}"]`);
      if (!control) throw new Error(`Missing switch ${name}`);
      return control;
    };
    return {
      host: fixture.componentInstance,
      panel,
      isOn: (name: string) => find(name).getAttribute('aria-checked') === 'true',
      click: (name: string) => {
        find(name).click();
        fixture.detectChanges();
      },
      tick: (ms: number) => {
        vi.advanceTimersByTime(ms);
        fixture.detectChanges();
      },
      power: (site: string) =>
        parseFloat(panel.querySelector(`[data-testid="${site}"]`)?.textContent ?? ''),
    };
  }

  it('follows the plant and accounts for all of its power', () => {
    const { host, click, tick, power, isOn } = setup();
    expect(power('plant-power')).toBe(0);
    click('Nuclear plant');
    expect(host.sites).toEqual(['system']);
    tick(5000);
    expect(isOn('Nuclear plant')).toBe(true);
    expect(power('plant-power')).toBe(20);
    expect(power('data-centre-power')).toBeGreaterThan(4);
    const total = power('grid-losses') + power('region-power') + power('data-centre-power');
    expect(total).toBeCloseTo(20, 1);
    const flow = host.flows.at(-1);
    expect(flow?.exported).toBe(1);
    expect((flow?.region ?? 0) + (flow?.dataCentre ?? 0)).toBeCloseTo(0.97, 10);
  });

  it('also follows the switch of the plant panel', () => {
    const { host, tick, power } = setup();
    host.plant().toggle();
    tick(2000);
    expect(power('plant-power')).toBe(10);
    expect(host.sites).toEqual([]);
  });

  it('returns the power of the data centre to the region when it is switched off', () => {
    const { click, tick, power, panel } = setup();
    click('Nuclear plant');
    tick(5000);
    click('Data centre');
    expect(panel.textContent).toContain('Shutting down');
    tick(3000);
    expect(power('data-centre-power')).toBe(0);
    expect(power('region-power')).toBe(19.4);
    click('Data centre');
    tick(3000);
    expect(power('data-centre-power')).toBeGreaterThan(4);
  });

  it('consumes less with less work', () => {
    const { click, tick, power, panel } = setup();
    click('Nuclear plant');
    tick(5000);
    const slider = panel.querySelector('input');
    if (!slider) throw new Error('Missing workload');
    slider.value = '0';
    slider.dispatchEvent(new Event('input'));
    tick(200);
    expect(power('data-centre-power')).toBe(1.5);
  });

  it('ramps the plant down with the grid, and connects the grid when the plant starts', () => {
    const { click, tick, power, isOn, panel } = setup();
    click('Nuclear plant');
    tick(5000);
    click('Power grid');
    expect(isOn('Nuclear plant')).toBe(false);
    expect(panel.textContent).toContain('Disconnecting');
    tick(5000);
    expect(power('plant-power')).toBe(0);
    expect(panel.textContent).toContain('Disconnected');
    expect(isOn('Power grid')).toBe(false);
    click('Nuclear plant');
    expect(isOn('Power grid')).toBe(true);
  });

  it('starts without the data centre if it was switched off meanwhile', () => {
    const { host, click, tick } = setup();
    click('Nuclear plant');
    tick(5000);
    click('Nuclear plant');
    tick(5000);
    click('Data centre');
    host.flows.length = 0;
    click('Nuclear plant');
    tick(5000);
    expect(host.flows.every(({ dataCentre }) => dataCentre === 0)).toBe(true);
  });
});
