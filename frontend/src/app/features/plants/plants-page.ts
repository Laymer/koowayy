import { Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiClient } from '../../core/http/api-client';
import { formatNumber } from '../../shared/format/format';
import { RequestError } from '../../shared/request-error/request-error';

@Component({
  selector: 'kw-plants-page',
  imports: [RequestError, RouterLink],
  host: { class: 'kw-page' },
  templateUrl: './plants-page.html',
  styleUrl: './plants-page.css',
})
export class PlantsPage {
  private readonly api = inject(ApiClient);

  protected readonly plants = rxResource({ stream: () => this.api.get('/plants') });
  protected readonly formatNumber = formatNumber;
}
