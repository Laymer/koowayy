import type { Plant } from '../core/contracts/api';

const MATRA = 'MNP-001';
const HARBOR = 'HBC-001';
export const COMBINED_NAME = 'Mátra & Harbor City';
export type FacilitySite = 'plant' | 'city';

export interface FacilityPair {
  readonly plant: Plant;
  readonly city: Plant;
}

export function isNetworkSite({ code }: Plant): boolean {
  return code === MATRA || code === HARBOR;
}

/** The standalone nuclear fixture keeps its original card and explorer. */
export function facilityPair(plants: readonly Plant[]): FacilityPair | null {
  const plant = plants.find(({ code }) => code === MATRA);
  const city = plants.find(({ code }) => code === HARBOR);
  return plant && city ? { plant, city } : null;
}

/** Display totals belong to the card. Each source keeps its own bounds and scene revision. */
export type FacilityCard = Pick<
  Plant,
  'id' | 'name' | 'code' | 'description' | 'assemblyCount' | 'partCount'
> & { readonly combined?: boolean };

export function facilityCards(plants: readonly Plant[]): FacilityCard[] {
  const pair = facilityPair(plants);
  if (!pair) return [...plants];
  const { plant, city } = pair;
  const cards: FacilityCard[] = [];
  let grouped = false;
  for (const site of plants) {
    if (site !== plant && site !== city) {
      cards.push(site);
    } else if (!grouped) {
      cards.push({
        id: plant.id,
        name: COMBINED_NAME,
        code: `${plant.code} · ${city.code}`,
        description:
          'Follow electricity from Mátra’s nuclear generating units through the grid to Harbor City’s districts.',
        assemblyCount: plant.assemblyCount + city.assemblyCount,
        partCount: plant.partCount + city.partCount,
        combined: true,
      });
      grouped = true;
    }
  }
  return cards;
}
