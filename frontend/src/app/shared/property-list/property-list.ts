import { Component, input } from '@angular/core';
import { Property } from '../format/format';

/** Engineering properties as label and value pairs. */
@Component({
  selector: 'kw-property-list',
  template: `
    <dl>
      @for (property of properties(); track $index) {
        <div>
          <dt>{{ property.label }}</dt>
          <dd>{{ property.value }}</dd>
        </div>
      }
    </dl>
  `,
  styles: `
    dl {
      margin: 0;
    }

    div {
      display: flex;
      justify-content: space-between;
      gap: var(--kw-space-4);
      padding: var(--kw-space-1) 0;
      border-bottom: 1px solid var(--kw-color-border);
    }

    dt {
      color: var(--kw-color-text-muted);
    }

    dd {
      margin: 0;
      font-family: var(--kw-font-mono);
      text-align: right;
      overflow-wrap: anywhere;
    }
  `,
})
export class PropertyList {
  readonly properties = input.required<readonly Property[]>();
}
