import { readFileSync } from 'node:fs';
import type { components } from '../../frontend/src/app/core/contracts/api.generated';

export type Schemas = components['schemas'];

/** Reads an approved contract example, so that mocks cannot drift from the API. */
export function example<Name extends keyof Schemas>(name: Name): Schemas[Name] {
  const file = new URL(`../../contracts/examples/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(file, 'utf8')) as Schemas[Name];
}
