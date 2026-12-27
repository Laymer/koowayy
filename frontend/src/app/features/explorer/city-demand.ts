/** Illustrative demand scenarios. The hour selects a load profile, not a simulation speed. */
export interface CityConditions {
  readonly hour: number;
  readonly weather: 'Mild' | 'Heatwave' | 'Cold snap';
  readonly electrification: number;
  readonly response: boolean;
}

export const STANDARD_CITY: CityConditions = {
  hour: 16,
  weather: 'Mild',
  electrification: 0,
  response: false,
};

export interface Feeder {
  readonly id: string;
  readonly name: string;
  readonly sector: string;
  readonly feeder: number;
  readonly demandMw: number;
}

interface Sector {
  readonly id: string;
  readonly name: string;
  readonly uses: string;
  /** Sum of the district meters in MW at the mean load of a mild day. */
  readonly mean: number;
  /** Hour of peak demand, daily swing, second daily peak. */
  readonly curve: readonly [number, number, number];
  /** Extra peak load as shares of mean demand for cooling, electric heat and new equipment. */
  readonly cooling: number;
  readonly heating: number;
  readonly expansion: number;
  /** Share of this sector's load that can be deferred. */
  readonly flexible: number;
}

// The nine meters sum to 5,708 MW on a mild day. The dedicated data centre
// is upstream of the city and excluded from commercial consumption.
const SECTORS: readonly Sector[] = [
  {
    id: 'commercial',
    name: 'Offices & shops',
    uses: 'Lighting, plugs, lifts and refrigeration',
    mean: 1550,
    curve: [14, 0.36, 0.06],
    cooling: 0.89,
    heating: 0.46,
    expansion: 0.24,
    flexible: 0.16,
  },
  {
    id: 'residential',
    name: 'Homes',
    uses: 'Heating, cooling, water heating and appliances',
    mean: 990,
    curve: [20, 0.34, 0.14],
    cooling: 0.9,
    heating: 0.72,
    expansion: 0.58,
    flexible: 0.18,
  },
  {
    id: 'transport',
    name: 'Transport',
    uses: 'Rail, ferries and EV charging',
    mean: 790,
    curve: [17, 0.04, 0.29],
    cooling: 0.35,
    heating: 0.19,
    expansion: 1.1,
    flexible: 0.23,
  },
  {
    id: 'industry',
    name: 'Industry',
    uses: 'Motors, port cranes and process heat',
    mean: 720,
    curve: [14, 0.25, 0.04],
    cooling: 0.41,
    heating: 0.24,
    expansion: 0.48,
    flexible: 0.17,
  },
  {
    id: 'leisure',
    name: 'Culture & leisure',
    uses: 'Venues, kitchens and hotels',
    mean: 460,
    curve: [19, 0.29, 0.1],
    cooling: 0.76,
    heating: 0.39,
    expansion: 0.21,
    flexible: 0.16,
  },
  {
    id: 'civic',
    name: 'Public services',
    uses: 'Public buildings, streetlights and signals',
    mean: 370,
    curve: [14, 0.24, 0.03],
    cooling: 0.58,
    heating: 0.36,
    expansion: 0.23,
    flexible: 0.09,
  },
  {
    id: 'health',
    name: 'Healthcare',
    uses: 'Hospitals, labs and ventilation',
    mean: 300,
    curve: [14, 0.1, 0],
    cooling: 0.7,
    heating: 0.31,
    expansion: 0.17,
    flexible: 0.02,
  },
  {
    id: 'education',
    name: 'Education',
    uses: 'Schools, campuses and research equipment',
    mean: 280,
    curve: [13, 0.48, 0.1],
    cooling: 0.69,
    heating: 0.42,
    expansion: 0.22,
    flexible: 0.13,
  },
  {
    id: 'utilities',
    name: 'Infrastructure',
    uses: 'Water pumps, waste treatment and telecoms',
    mean: 248,
    curve: [17, 0.08, 0],
    cooling: 0.19,
    heating: 0.1,
    expansion: 0.24,
    flexible: 0.04,
  },
];

export function cityDemand({ hour, weather, electrification, response }: CityConditions) {
  const sectors = SECTORS.map((sector) => {
    const [peak, daily, second] = sector.curve;
    const angle = ((hour - peak) * Math.PI) / 12;
    // Both harmonics average to zero over the 24 selectable hours.
    const typical = 1 + daily * Math.cos(angle) + second * Math.cos(2 * angle);
    const cooling =
      weather === 'Heatwave'
        ? sector.cooling * (0.25 + 0.75 * Math.exp(-(((hour - 16) / 5) ** 2)))
        : 0;
    const heating =
      weather === 'Cold snap'
        ? sector.heating * (0.75 + 0.25 * Math.cos(((hour - 7) * Math.PI) / 6))
        : 0;
    const expansion = (sector.expansion * electrification) / 100;
    const base = (sector.mean * (typical + cooling + heating + expansion)) / 1000;
    const deferred = response ? base * sector.flexible : 0;
    return { ...sector, gw: base - deferred, deferred };
  });
  return {
    sectors,
    requested: sectors.reduce((sum, s) => sum + s.gw, 0),
    deferred: sectors.reduce((sum, s) => sum + s.deferred, 0),
  };
}

export type CityDemand = ReturnType<typeof cityDemand>;

/** Each district follows its sector's curve, scaled by the district's own meter. */
export function districtLoads(city: CityDemand, feeders: readonly Feeder[]) {
  return feeders.map((feeder) => {
    const sector = city.sectors.find((s) => s.id === feeder.sector);
    const gw = sector ? (sector.gw * feeder.demandMw) / sector.mean : 0;
    return { ...feeder, gw };
  });
}
