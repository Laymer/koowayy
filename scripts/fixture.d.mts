export function identifyFixture(plants: readonly {
  id: string;
  code: string;
  description: string;
  partCount: number;
}[]): 'joint' | 'station' | 'stress' | 'stress-million';
