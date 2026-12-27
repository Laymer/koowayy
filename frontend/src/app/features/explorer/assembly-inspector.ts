import { Component, computed, input, output } from '@angular/core';
import { Assembly } from '../../core/contracts/api';
import { ScenePart } from '../../rendering/scene/instance-batch';
import { describeProperties, formatNumber, Property } from '../../shared/format/format';
import { PropertyList } from '../../shared/property-list/property-list';
import { hasGeneration, reserveCapacity } from './energy-flow';

/** Keeps the list short. Larger assemblies are explored in the tree and the 3D view. */
const MAX_LISTED_PARTS = 100;

/** Properties of the selected assembly, and its own parts that are loaded in the 3D view. */
@Component({
  selector: 'kw-assembly-inspector',
  imports: [PropertyList],
  template: `
    <h2>{{ assembly().code }}</h2>
    <p>{{ assembly().name }}</p>
    @if (assembly().description) {
      <p class="kw-muted">{{ assembly().description }}</p>
    }
    <kw-property-list [properties]="general()" />
    @if (parts().length > 0) {
      <section>
        <h3>Parts</h3>
        <ul>
          @for (part of listed(); track part.instance.id) {
            <li>
              <button type="button" (click)="partSelected.emit(part.instance.id)">
                <span class="code">{{ part.instance.instanceCode }}</span>
                <span class="kw-muted">{{ part.definition.name }}</span>
              </button>
            </li>
          }
        </ul>
        @if (parts().length > listed().length) {
          <p class="kw-muted">
            The first {{ listed().length }} of {{ formatNumber(parts().length) }} loaded parts.
          </p>
        }
      </section>
    }
  `,
  styleUrl: './inspector.css',
  styles: `
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    button {
      display: flex;
      justify-content: space-between;
      gap: var(--kw-space-3);
      width: 100%;
      padding: var(--kw-space-1) 0;
      border: 0;
      border-bottom: 1px solid var(--kw-color-border);
      background: none;
      color: var(--kw-color-text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    button:hover .code {
      color: var(--kw-color-primary);
    }

    .code {
      font-family: var(--kw-font-mono);
    }
  `,
})
export class AssemblyInspector {
  readonly assembly = input.required<Assembly>();
  readonly parts = input<readonly ScenePart[]>([]);
  readonly partSelected = output<string>();

  protected readonly listed = computed(() => this.parts().slice(0, MAX_LISTED_PARTS));
  protected readonly general = computed((): Property[] => {
    const { assemblyType, directChildCount, descendantPartCount, properties, bounds } =
      this.assembly();
    const { energyFlow, cityGrid, ...details } = properties;
    const generation = energyFlow ?? cityGrid;
    const size = (['x', 'y', 'z'] as const).map((axis) =>
      formatNumber(Math.round((bounds.max[axis] - bounds.min[axis]) * 100) / 100),
    );
    return [
      { label: 'Type', value: assemblyType },
      { label: 'Assemblies inside', value: formatNumber(directChildCount) },
      { label: 'Parts in total', value: formatNumber(descendantPartCount) },
      { label: 'Size (X × Y × Z)', value: `${size.join(' × ')} m` },
      ...describeProperties(details, {
        demandMw: { label: 'Mean demand', unit: 'MW' },
        netPowerMw: { label: 'Net capacity', unit: 'MW' },
      }),
      ...networkProperties(generation),
    ];
  });
  protected readonly formatNumber = formatNumber;
}

/** Network geometry is for the renderer. Show the ratings and feeder count in the inspector. */
function networkProperties(value: unknown): Property[] {
  if (!hasGeneration(value)) return [];
  const base = value.unitCount * value.netPowerPerUnitGw;
  const reserve = reserveCapacity(value);
  const summary: Property[] = [{ label: 'Simulated capacity', value: `${formatNumber(base)} GW` }];
  if (reserve)
    summary.push(
      {
        label: 'Modular reserve',
        value: `${String(value.reserveUnits)} × ${String(value.reserveUnitMw)} MW`,
      },
      { label: 'With reserve', value: `${(base + reserve).toFixed(2)} GW` },
    );
  if (value.plantId && 'paths' in value && Array.isArray(value.paths))
    summary.push({ label: 'District feeders', value: formatNumber(value.paths.length) });
  return summary;
}
