import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Category, Material } from '../../core/contracts/api';
import { ApiClient } from '../../core/http/api-client';
import {
  describeProperties,
  formatDimensions,
  formatProbability,
  formatWeight,
  Property,
} from '../../shared/format/format';
import { PropertyList } from '../../shared/property-list/property-list';
import { RequestError } from '../../shared/request-error/request-error';
import { OccurrenceList } from './occurrence-list';

/** Shared properties of a catalogue definition, and the parts that use it. */
@Component({
  selector: 'kw-definition-inspector',
  imports: [OccurrenceList, PropertyList, RequestError],
  templateUrl: './definition-inspector.html',
  styleUrl: './definition-inspector.css',
})
export class DefinitionInspector {
  readonly definitionId = input.required<string>();
  readonly categories = input<readonly Category[]>([]);
  readonly materials = input<readonly Material[]>([]);

  private readonly api = inject(ApiClient);

  protected readonly definition = rxResource({
    params: () => this.definitionId(),
    stream: ({ params: id }) => this.api.get('/catalogue/definitions/{id}', { path: { id } }),
  });
  private readonly loaded = computed(() =>
    this.definition.hasValue() ? this.definition.value() : null,
  );
  private readonly category = computed(() =>
    this.categories().find(({ id }) => id === this.loaded()?.categoryId),
  );
  protected readonly categoryName = computed(
    () => this.category()?.name ?? this.loaded()?.category,
  );
  protected readonly colour = computed(
    () => this.materials().find(({ id }) => id === this.loaded()?.materialId)?.baseColour,
  );
  protected readonly general = computed((): Property[] => {
    const definition = this.loaded();
    return definition
      ? [
          { label: 'Length × width × height', value: formatDimensions(definition.dimensionsMm) },
          { label: 'Weight', value: formatWeight(definition.weightKg) },
          {
            label: 'Default failure probability',
            value: formatProbability(definition.defaultFailureProbability),
          },
        ]
      : [];
  });
  protected readonly specific = computed(() =>
    describeProperties(this.loaded()?.specificProperties ?? {}, this.category()?.propertyMetadata),
  );
}
