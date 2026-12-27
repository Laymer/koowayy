import { Box3, Group, Vector3 } from 'three';
import { DataCentre } from './data-centre';
import { EnergyMaterials } from './energy-materials';
import { Harbor, HarborLink } from './harbor';
import { PowerGrid } from './power-grid';
import { Point } from './structure-builder';

/** Power in relation to the plant's capacity, from 0 to 1. */
export interface NetworkFlow {
  readonly exported: number;
  readonly city?: number;
  /** Fraction of the modular annex capacity dispatched above the base output. */
  readonly reserve?: number;
  readonly cityLoad?: number;
  readonly cityFeeders?: readonly number[];
  readonly region: number;
  readonly dataCentre: number;
  /** Power of the data centre in relation to its own maximum. */
  readonly dataCentreLoad: number;
}

export type NetworkSite = 'system' | 'plant' | 'grid' | 'dataCentre' | 'city';

export const NO_FLOW: NetworkFlow = { exported: 0, region: 0, dataCentre: 0, dataCentreLoad: 0 };

/**
 * The power grid and the data centre beside a generating facility. They continue the export lines of
 * the facility, are illustrative and are not part of its inventory, so nothing here can be picked.
 */
export class EnergyNetwork {
  private readonly group = new Group();
  private readonly materials = new EnergyMaterials();
  private readonly grid: PowerGrid;
  private readonly dataCentre: DataCentre;
  private readonly city: Harbor | HarborLink | null;
  private active = false;
  private lastTime = 0;

  private constructor(
    container: Group,
    ends: readonly Vector3[],
    skyline: unknown,
    intake?: Point | null,
  ) {
    const origin = new Box3().setFromPoints([...ends]).getCenter(new Vector3());
    origin.x = Math.max(...ends.map(({ x }) => x));
    origin.y = 0;
    this.group.position.copy(origin);
    const lines = ends.map((end) => end.clone().sub(origin).toArray() as Point);
    this.grid = new PowerGrid(this.group, this.materials, lines);
    this.dataCentre = new DataCentre(this.group, this.materials);
    this.city = intake
      ? new HarborLink(this.group, this.materials, new Vector3(...intake).sub(origin))
      : intake === undefined && Array.isArray(skyline)
        ? new Harbor(this.group, this.materials, skyline)
        : null;
    container.add(this.group);
  }

  /**
   * Returns null unless the metadata tells where the facility's export lines end.
   * Supply the real intake for a shared world, or null if no feeder route is available.
   * A standalone station with a skyline keeps its model of Harbor.
   */
  static create(container: Group, metadata: unknown, intake?: Point | null): EnergyNetwork | null {
    const ends = lineEnds(metadata);
    return ends.length > 0
      ? new EnergyNetwork(container, ends, (metadata as { skyline?: unknown }).skyline, intake)
      : null;
  }

  /** World bounds of one site. */
  boundsOf(site: 'grid' | 'dataCentre' | 'city'): Box3 {
    return (this[site] ?? this.grid).bounds.clone().translate(this.group.position);
  }

  get bytes(): number {
    return this.grid.bytes + this.dataCentre.bytes + (this.city?.bytes ?? 0);
  }

  setFlow(flow: NetworkFlow): void {
    const { exported, region, dataCentre, dataCentreLoad } = flow;
    this.city?.setFlow(flow);
    this.active = exported > 0;
    this.grid.setPower(exported, region);
    this.dataCentre.setPower(dataCentre, dataCentreLoad);
  }

  /** Returns true while something moves. Without animation, the markers stay where they are. */
  update(now: number, animate: boolean): boolean {
    const elapsed = animate ? now - this.lastTime : 0;
    this.lastTime = now;
    if (!this.active) return false;
    this.city?.update(elapsed);
    this.grid.update(elapsed);
    this.dataCentre.update(elapsed);
    return animate;
  }

  dispose(): void {
    this.city?.dispose();
    this.grid.dispose();
    this.dataCentre.dispose();
    this.materials.dispose();
    this.group.removeFromParent();
  }
}

function lineEnds(metadata: unknown): Vector3[] {
  const paths = (metadata as { paths?: unknown } | null)?.paths;
  const ends = new Map<string, Vector3>();
  for (const path of Array.isArray(paths) ? (paths as unknown[]) : []) {
    const end: unknown = Array.isArray(path) ? path.at(-1) : null;
    if (!Array.isArray(end) || end.length !== 3 || !end.every(Number.isFinite)) continue;
    const [x, y, z] = end as [number, number, number];
    ends.set(`${String(y)} ${String(z)}`, new Vector3(x, y, z));
  }
  return [...ends.values()];
}
