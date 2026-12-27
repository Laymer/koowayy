import { advanceGeneration } from './energy-flow';

/** Share of the export that heats the lines when the plant runs at full power. */
export const LOSS_AT_FULL_POWER = 0.03;
/** Share of the plant's capacity that the data centre draws at full workload. */
export const DATA_CENTRE_SHARE = 0.25;
/** Total power of the data centre divided by the power of its computers. */
export const POWER_USAGE_EFFECTIVENESS = 1.2;
const DATA_CENTRE_RAMP_MS = 2500;
const STEP_MS = 100;
const HOUR_MS = 3_600_000;

/** Everything the user can change, besides the plant's own switch. */
export interface Demand {
  readonly dataCentreOn: boolean;
  /** Computing work, from 0 to 1. Idle computers still need power. */
  readonly workload: number;
}

/** Power in GW at one moment. Export = losses + data centre + region. */
export interface PowerBalance {
  readonly exported: number;
  readonly losses: number;
  readonly delivered: number;
  readonly dataCentre: number;
  readonly region: number;
}

/** Energy in GWh since the view was opened. */
export type EnergyTotals = PowerBalance;

export interface NetworkState {
  readonly generation: number;
  /** Progress of the data centre's own start, from 0 to 1. */
  readonly dataCentre: number;
  readonly elapsedMs: number;
  readonly power: PowerBalance;
  readonly energy: EnergyTotals;
}

/** Time that passed in the plant's simulation, whose clock drives the whole network. */
export interface GenerationTick {
  readonly from: number;
  readonly on: boolean;
  readonly elapsedMs: number;
}

const NOTHING: PowerBalance = { exported: 0, losses: 0, delivered: 0, dataCentre: 0, region: 0 };
export const IDLE_NETWORK: NetworkState = {
  generation: 0,
  dataCentre: 0,
  elapsedMs: 0,
  power: NOTHING,
  energy: NOTHING,
};

/** Resistive losses grow with the square of the transmitted power. */
export function balance(capacity: number, generation: number, demand: number): PowerBalance {
  const exported = capacity * generation;
  const losses = LOSS_AT_FULL_POWER * capacity * generation ** 2;
  const delivered = exported - losses;
  const dataCentre = Math.min(demand, delivered);
  return { exported, losses, delivered, dataCentre, region: delivered - dataCentre };
}

/** Idle computers and cooling need 30 %. Jobs that start and end move the rest by up to 3 %. */
export function dataCentreDemand(capacity: number, workload: number, elapsedMs: number): number {
  const seconds = elapsedMs / 1000;
  const jobs = 0.02 * Math.sin(seconds * 0.9) + 0.01 * Math.sin(seconds * 2.3 + 1);
  return capacity * DATA_CENTRE_SHARE * (0.3 + 0.7 * workload) * (1 + jobs * workload);
}

/** Advances in short steps, so that a throttled browser tab still adds up the right energy. */
export function advanceNetwork(
  state: NetworkState,
  capacity: number,
  { dataCentreOn, workload }: Demand,
  tick: GenerationTick,
): NetworkState {
  let { dataCentre, elapsedMs, power, energy } = state;
  let generation = tick.from;
  for (let left = tick.elapsedMs; left > 0; left -= STEP_MS) {
    const step = Math.min(left, STEP_MS);
    const next = advanceGeneration(generation, tick.on, step);
    generation = next.fraction;
    elapsedMs += step;
    const change = step / DATA_CENTRE_RAMP_MS;
    dataCentre = Math.max(0, Math.min(1, dataCentre + (dataCentreOn ? change : -change)));
    const demand = dataCentreDemand(capacity, workload, elapsedMs) * dataCentre;
    const now = balance(capacity, generation, demand);
    const hours = step / HOUR_MS;
    const mean = (key: 'losses' | 'dataCentre') => ((power[key] + now[key]) / 2) * hours;
    // The plant's own meter is exact. The region receives what remains, so the totals always agree.
    const exported = capacity * next.fullPowerHours;
    const losses = Math.min(mean('losses'), exported);
    const consumed = Math.min(mean('dataCentre'), exported - losses);
    energy = {
      exported: energy.exported + exported,
      losses: energy.losses + losses,
      delivered: energy.delivered + exported - losses,
      dataCentre: energy.dataCentre + consumed,
      region: energy.region + exported - losses - consumed,
    };
    power = now;
  }
  return { generation, dataCentre, elapsedMs, power, energy };
}
