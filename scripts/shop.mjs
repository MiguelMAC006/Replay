// Fake destination server. Usage: npm run shop -- [--port 4000] [--status 200]
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '4000' },
    status: { type: 'string', default: '200' },
  },
});
const status = Number(values.status);
if (!Number.isInteger(status) || status < 200 || status > 599) {
  console.error('--status must be between 200 and 599');
  process.exit(1);
}

const seen = new Set();

const readEventId = async (request) => {
  try {
    return JSON.parse(await text(request)).id;
  } catch {
    return undefined;
  }
};

const server = createServer(async (request, response) => {
  if (request.method !== 'POST') {
    response.writeHead(405).end();
    return;
  }
  const id = await readEventId(request);
  if (typeof id !== 'string' || id === '') {
    console.log('invalid body');
    response.writeHead(400).end();
    return;
  }
  if (status >= 300) {
    console.log(`rejected ${id}`);
  } else {
    console.log(`${seen.has(id) ? 'duplicate' : 'new'} ${id}`);
    seen.add(id);
  }
  response.writeHead(status).end();
});

server.listen(Number(values.port), '127.0.0.1', () => {
  console.log(`shop listening on http://127.0.0.1:${server.address().port}`);
});
