import { readFileSync } from 'node:fs';
import { qualify } from './budgets.mjs';
console.log(qualify(process.argv.slice(2).map(file => JSON.parse(readFileSync(file, 'utf8')))));
