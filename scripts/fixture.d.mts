export function identifyFixture(plants: readonly {
  id: string;
  code: string;
  name: string;
  description: string;
  partCount: number;
  assemblyCount: number;
}[]): 'joint' | 'station' | 'nuclear' | 'demo' | 'stress';
