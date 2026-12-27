// Started as a worker by request-limits.mjs. Sends as many bytes as the address says and does nothing else.
import { createServer } from 'node:http';
import { parentPort } from 'node:worker_threads';

// Reuse one buffer, even if a different local client connects during the measurement.
let bytes = Buffer.alloc(0);
const maximum = 16 * 1024 * 1024;
const server = createServer(({ url, headers }, response) => {
  const size = Number(url.slice(1));
  if (
    !/^\/\d+$/.test(url) ||
    size > maximum ||
    headers.cookie !== undefined ||
    headers.authorization !== undefined
  ) {
    response.writeHead(400).end();
    return;
  }
  if (size > bytes.length) bytes = Buffer.alloc(size, 'x');
  response.writeHead(200, { 'Content-Length': size }).end(bytes.subarray(0, size));
});
server.listen(0, '127.0.0.1', () => parentPort.postMessage(server.address().port));
