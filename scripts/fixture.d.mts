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
export function stressRoute(
  fixture: 'stress' | 'stress-million',
  roots: readonly { id: string; code: string; descendantPartCount: number }[],
): {
  root: { id: string; code: string };
  child: { id: string; code: string };
  bolt: { id: string; instanceCode: string };
}[];
