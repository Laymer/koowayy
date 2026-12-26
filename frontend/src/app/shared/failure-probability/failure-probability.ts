import { Component, computed, input } from '@angular/core';
import { EffectiveProbability } from '../../core/contracts/api';
import { formatProbability } from '../format/format';

/** Effective failure probability of one part, and whether it overrides the catalogue default. */
@Component({
  selector: 'kw-failure-probability',
  template: `
    <span class="value">{{ text() }}</span>
    <span class="source" [class.override]="overridden()">
      {{ overridden() ? 'Part override' : 'Catalogue default' }}
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--kw-space-2);
    }

    .value {
      font-family: var(--kw-font-mono);
    }

    .source {
      color: var(--kw-color-text-muted);
      font-size: var(--kw-text-xs);
    }

    .override {
      padding: 0 var(--kw-space-1);
      border: 1px solid currentColor;
      border-radius: var(--kw-radius);
      color: var(--kw-color-text);
    }
  `,
})
export class FailureProbability {
  readonly probability = input.required<EffectiveProbability>();

  protected readonly text = computed(() => formatProbability(this.probability()));
  protected readonly overridden = computed(() => this.probability().source === 'INSTANCE_OVERRIDE');
}
