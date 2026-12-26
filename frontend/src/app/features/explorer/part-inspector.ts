import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Category } from '../../core/contracts/api';
import { ScenePart } from '../../rendering/scene/instance-batch';
import { FailureProbability } from '../../shared/failure-probability/failure-probability';
import {
  describeProperties,
  formatDimensions,
  formatWeight,
  Property,
} from '../../shared/format/format';
import { PropertyList } from '../../shared/property-list/property-list';

/** Properties of the pinned part. All of them come with the scene. */
@Component({
  selector: 'kw-part-inspector',
  imports: [FailureProbability, PropertyList, RouterLink],
  template: `
    @let instance = part().instance;
    @let definition = part().definition;
    <h2>{{ instance.instanceCode }}</h2>
    <p>{{ definition.name }}</p>
    <div class="probability">
      <span class="kw-muted">Failure probability</span>
      <kw-failure-probability [probability]="instance.failureProbability" />
    </div>
    <kw-property-list [properties]="general()" />
    @if (specific().length > 0) {
      <section>
        <h3>Specific properties</h3>
        <kw-property-list [properties]="specific()" />
      </section>
    }
    <a routerLink="/catalogue" [queryParams]="{ definition: definition.id }">Show in catalogue</a>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--kw-space-4);
    }

    h2 {
      margin: 0;
      padding-left: var(--kw-space-2);
      border-left: 4px solid var(--kw-color-selection);
      font-family: var(--kw-font-mono);
      font-size: var(--kw-text-lg);
    }

    h3 {
      margin: 0 0 var(--kw-space-1);
      font-size: var(--kw-text-md);
    }

    .probability {
      display: flex;
      flex-direction: column;
    }
  `,
})
export class PartInspector {
  readonly part = input.required<ScenePart>();
  readonly categories = input<readonly Category[]>([]);

  protected readonly general = computed((): Property[] => {
    const { definition, assembly } = this.part();
    return [
      ...(assembly ? [{ label: 'Assembly', value: `${assembly.code} ${assembly.name}` }] : []),
      { label: 'Catalogue code', value: definition.code },
      { label: 'Material', value: definition.material },
      { label: 'Length × width × height', value: formatDimensions(definition.dimensionsMm) },
      { label: 'Weight', value: formatWeight(definition.weightKg) },
    ];
  });
  protected readonly specific = computed(() => {
    const { definition, instance } = this.part();
    const category = this.categories().find(({ id }) => id === definition.categoryId);
    return describeProperties(
      { ...definition.specificProperties, ...instance.properties },
      category?.propertyMetadata,
    );
  });
}
