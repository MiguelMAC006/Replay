// Fake webhook sender. Usage: npm run sender -- <url> [--secret <s>] [--id <id>]
import { createHmac, randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    secret: { type: 'string' },
    id: { type: 'string', default: `evt_${randomUUID()}` },
  },
});
const [url] = positionals;

if (!url) {
  console.error('Usage: npm run sender -- <url> [--secret <s>] [--id <id>]');
  process.exit(1);
}

const body = JSON.stringify({
  id: values.id,
  type: 'order.created',
  data: { orderId: randomUUID(), amount: 1999 },
});
const signature =
  values.secret === undefined
    ? {}
    : { 'X-Replay-Signature': createHmac('sha256', values.secret).update(body).digest('hex') };

try {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...signature },
    body,
  });
  console.log(`${values.id} ${response.status} ${await response.text()}`);
  process.exitCode = response.ok ? 0 : 1;
} catch (error) {
  console.error(`${values.id} ${error.cause?.message || error.cause?.code || error.message}`);
  process.exitCode = 1;
}
