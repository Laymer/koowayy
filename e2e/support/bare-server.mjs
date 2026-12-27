// Started as a worker by request-limits.mjs. Sends as many bytes as the address says and does nothing else.
import { createServer } from 'node:http';
import { parentPort } from 'node:worker_threads';

const answers = new Map();
const server = createServer(({ url, headers }, response) => {
  if (headers.cookie !== undefined || headers.authorization !== undefined) {
    response.writeHead(400).end();
    return;
  }
  const size = Number(url.slice(1));
  if (!answers.has(size)) answers.set(size, Buffer.alloc(size, 'x'));
  response.writeHead(200, { 'Content-Length': size }).end(answers.get(size));
});
server.listen(0, '127.0.0.1', () => parentPort.postMessage(server.address().port));
