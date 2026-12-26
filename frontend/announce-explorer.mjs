// Runs after `ng build`. Angular asks for the 3D explorer only when the program has started. The page
// names the two large files of the explorer, so that the browser fetches them at the same time as the
// program. Naming more files would delay the program itself, because browsers open few connections.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const folder = resolve(process.argv[2] ?? 'dist/koowayy');
const { outputs } = JSON.parse(await readFile(`${folder}/browser-stats.json`, 'utf8'));
const explorer = Object.keys(outputs).find((file) =>
  outputs[file].entryPoint?.endsWith('/explorer-page.ts'),
);
if (!explorer) throw new Error('The explorer page has no file of its own any more');
const [library] = outputs[explorer].imports
  .map(({ path }) => path)
  .filter((path) => !outputs[path].entryPoint)
  .sort((a, b) => outputs[b].bytes - outputs[a].bytes);

const page = `${folder}/browser/index.html`;
const html = await readFile(page, 'utf8');
if (html.includes('modulepreload')) throw new Error('This build already names its files');
const links = [explorer, library].map((file) => `<link rel="modulepreload" href="${file}">`);
await writeFile(page, html.replace('</head>', `${links.join('')}</head>`));
