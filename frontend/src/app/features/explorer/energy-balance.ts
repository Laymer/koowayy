/** Share of the export that heats the lines when the plant runs at full power. */
export const LOSS_AT_FULL_POWER = 0.03;
/** A 3% loss at 20 GW sets the line coefficient even when the annex supplies extra power. */
const LOSS_PER_GW = LOSS_AT_FULL_POWER / 20;
const CITY_SHARE = 0.75;
const RESERVE_GW_PER_MS = 2 / 1000;
/** Share of the plant's capacity that the data centre draws at full workload. */
export const DATA_CENTRE_SHARE = 0.25;
/** Total power of the data centre divided by the power of its computers. */
export const POWER_USAGE_EFFECTIVENESS = 1.2;
const DATA_CENTRE_RAMP_MS = 2500;
const STEP_MS = 100;
const RAMP_MS = 4000;
const HOUR_MS = 3600000;

/** Integrate the linear ramp and any remaining time at constant power, including delayed ticks. */
export function advanceGeneration(from: number, on: boolean, elapsedMs: number) {
  const target = on ? 1 : 0;
  const rampMs = Math.abs(target - from) * RAMP_MS;
  const changing = Math.min(elapsedMs, rampMs);
  const fraction = changing === rampMs ? target : from + (on ? changing : -changing) / RAMP_MS;
  const fullPowerHours =
    (((from + fraction) * changing) / 2 + target * (elapsedMs - changing)) / HOUR_MS;
  return { fraction, fullPowerHours };
}

/** Everything the user can change, besides the plant's own switch. */
export interface Demand {
  readonly dataCentreOn: boolean;
  /** Computing work, from 0 to 1. Idle computers still need power. */
  readonly workload: number;
  /** Harbor City request in GW. Disconnected or absent districts draw nothing. */
  readonly city?: number;
  /** Available modular supply in GW. Zero when automatic reserve is disabled. */
  readonly reserve?: number;
}

/** Power in GW at one moment. Export = losses + data centre + city + region. */
export interface PowerBalance {
  readonly exported: number;
  /** Included in exported power. */
  readonly reserve: number;
  readonly losses: number;
  readonly delivered: number;
  readonly dataCentre: number;
  readonly city: number;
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

const NOTHING: PowerBalance = {
  exported: 0,
  reserve: 0,
  losses: 0,
  delivered: 0,
  dataCentre: 0,
  city: 0,
  region: 0,
};
export const IDLE_NETWORK: NetworkState = {
  generation: 0,
  dataCentre: 0,
  elapsedMs: 0,
  power: NOTHING,
  energy: NOTHING,
};

/** Resistive losses grow with the square of the transmitted power. */
export function balance(
  capacity: number,
  generation: number,
  demand: number,
  cityRequest = 0,
  reserve = 0,
): PowerBalance {
  const exported = capacity * generation + reserve;
  const losses = LOSS_PER_GW * exported ** 2;
  const delivered = exported - losses;
  const dataCentre = Math.min(demand, delivered);
  // Towns retain at least one quarter of the remaining power and take any surplus.
  const remaining = delivered - dataCentre;
  const city = Math.min(cityRequest, remaining * CITY_SHARE);
  return { exported, reserve, losses, delivered, dataCentre, city, region: remaining - city };
}

/** Smallest whole MW that supplies both loads, keeping the towns' share intact.
 * Inverting delivered = exported − k × exported² finds the nearest whole MW. Delivery at
 * that output then decides, as roundoff in the inverse can cross an exact threshold. */
export function reserveTarget(
  base: number,
  available: number,
  dataCentre: number,
  city: number,
): number {
  const supplies = (megawatts: number) => {
    const power = balance(base, 1, dataCentre, city, megawatts / 1000);
    return power.dataCentre === dataCentre && power.city === city;
  };
  if (!available || supplies(0)) return 0;
  const needed = dataCentre + city / CITY_SHARE;
  const discriminant = 1 - 4 * LOSS_PER_GW * needed;
  if (discriminant <= 0) return available;
  const required = (2 * needed) / (1 + Math.sqrt(discriminant));
  const nearest = Math.round((required - base) * 1000);
  return Math.min(available, (supplies(nearest) ? nearest : nearest + 1) / 1000);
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
  { dataCentreOn, workload, city = 0, reserve = 0 }: Demand,
  tick: GenerationTick,
): NetworkState {
  let { dataCentre, elapsedMs, power, energy } = state;
  let generation = tick.from;
  for (let left = tick.elapsedMs; left > 0; left -= STEP_MS) {
    const step = Math.min(left, STEP_MS);
    const ready = tick.on && generation === 1;
    const next = advanceGeneration(generation, tick.on, step);
    generation = next.fraction;
    elapsedMs += step;
    const change = step / DATA_CENTRE_RAMP_MS;
    dataCentre = Math.max(0, Math.min(1, dataCentre + (dataCentreOn ? change : -change)));
    const demand = dataCentreDemand(capacity, workload, elapsedMs) * dataCentre;
    const target = ready ? reserveTarget(capacity, reserve, demand, city) : 0;
    const delta = RESERVE_GW_PER_MS * step;
    const suppliedReserve =
      generation === 0
        ? 0
        : Math.max(power.reserve - delta, Math.min(target, power.reserve + delta));
    const now = balance(capacity, generation, demand, city, suppliedReserve);
    const hours = step / HOUR_MS;
    const mean = (key: 'losses' | 'dataCentre' | 'city' | 'reserve') =>
      ((power[key] + now[key]) / 2) * hours;
    // The base meter is exact. Each change in reserve is linear over this step.
    const reserveEnergy = mean('reserve');
    const exported = capacity * next.fullPowerHours + reserveEnergy;
    const losses = Math.min(mean('losses'), exported);
    const consumed = Math.min(mean('dataCentre'), exported - losses);
    const supplied = Math.min(mean('city'), exported - losses - consumed);
    energy = {
      exported: energy.exported + exported,
      reserve: energy.reserve + reserveEnergy,
      losses: energy.losses + losses,
      delivered: energy.delivered + exported - losses,
      dataCentre: energy.dataCentre + consumed,
      city: energy.city + supplied,
      region: energy.region + (exported - losses - consumed - supplied),
    };
    power = now;
  }
  return { generation, dataCentre, elapsedMs, power, energy };
}
