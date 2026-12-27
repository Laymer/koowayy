import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { Plant } from '../../core/contracts/api';
import { ApiClient } from '../../core/http/api-client';
import { facilityCards, facilityPair, isNetworkSite } from '../../shared/facilities';
import { FacilityViewers } from '../explorer/facility-viewers';
import { PlantsPage } from './plants-page';

const plant: Plant = {
  id: 'matra',
  code: 'MNP-001',
  name: 'Mátra Nuclear Power Station',
  description: 'Nuclear station',
  assemblyCount: 123,
  partCount: 3210,
  sceneRevision: 4,
  bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 5, y: 5, z: 5 } },
};
const city = {
  ...plant,
  id: 'city',
  code: 'HBC-001',
  name: 'Harbor City',
  assemblyCount: 90,
  partCount: 5800,
};
const heating = { ...plant, id: 'heating', code: 'KDH-001', name: 'Kőris' };

describe('Facilities', () => {
  it('only pairs the two network sites when both are installed', () => {
    expect([heating, city, plant].filter(isNetworkSite)).toEqual([city, plant]);
    expect(facilityPair([plant, heating, city])).toEqual({ plant, city });
    for (const list of [[], [plant], [city], [heating, plant]]) {
      expect(facilityPair(list)).toBeNull();
      expect(facilityCards(list)).toEqual(list);
    }
    expect(facilityCards([heating, plant, city]).map(({ id }) => id)).toEqual(['heating', 'matra']);
  });

  it('shows one network card at the first site and never prepares a single site for it', async () => {
    const get = vi.fn(() => of([city, heating, plant]));
    const prepare = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ApiClient, useValue: { get } },
        { provide: FacilityViewers, useValue: { prepare } },
      ],
    });
    const fixture = TestBed.createComponent(PlantsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(get).toHaveBeenCalledWith('/plants');
    expect(Array.from(host.querySelectorAll('h2'), (title) => title.textContent)).toEqual([
      'Mátra & Harbor City',
      'Kőris',
    ]);
    const card = host.querySelector('li');
    const link = card?.querySelector('a');
    if (!card || !link) throw new Error('Missing combined facility');
    expect(card.textContent).toContain('MNP-001 · HBC-001');
    expect(Array.from(card.querySelectorAll('dd'), (dd) => dd.textContent)).toEqual([
      '213',
      '9,010',
    ]);
    expect(link.getAttribute('href')).toBe('/plants/matra');
    expect(link.getAttribute('aria-label')).toBe('Open facility Mátra & Harbor City');
    link.focus();
    link.dispatchEvent(new Event('pointerenter'));
    host.querySelector<HTMLAnchorElement>('li:last-child a')?.focus();
    await vi.waitFor(() => {
      expect(prepare).toHaveBeenCalledWith(heating.id, 'chosen');
    });
    expect(prepare).toHaveBeenCalledOnce();
  });
});
