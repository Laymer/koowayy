export const nuclearParts: number;
export const demoNuclearParts: number;
export const cityParts: number;
export function identifyFixture(plants: readonly {
  id: string;
  code: string;
  name: string;
  description: string;
  partCount: number;
  assemblyCount: number;
}[]): 'joint' | 'station' | 'nuclear' | 'demo' | 'stress' | 'stress-million';
export function seedUuid(kind: 'instance' | 'assembly', code: string, plant?: string): string;
