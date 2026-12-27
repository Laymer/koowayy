// Runs after `ng build`, first on the page and then on all files.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const folder = resolve(process.argv[2] ?? 'dist/koowayy');

// Angular asks for the 3D explorer only when the program has started. The page names the two large
// files of the explorer, so that the browser fetches them at the same time as the program. Naming more
// files would delay the program itself, because browsers open few connections.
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

// The server sends these copies as they are. Compressing here once can take the time for the smallest
// result. Browsers accept Brotli only from this computer or over HTTPS, and gzip from everywhere.
const files = (await readdir(`${folder}/browser`)).filter((file) => /\.(js|css)$/.test(file));
await Promise.all(
  files.map(async (file) => {
    const path = `${folder}/browser/${file}`;
    const content = await readFile(path);
    const text = { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT };
    const size = { [constants.BROTLI_PARAM_SIZE_HINT]: content.length };
    await Promise.all([
      writeFile(
        `${path}.br`,
        await promisify(brotliCompress)(content, { params: { ...text, ...size } }),
      ),
      writeFile(
        `${path}.gz`,
        await promisify(gzip)(content, { level: constants.Z_BEST_COMPRESSION }),
      ),
    ]);
  }),
);
