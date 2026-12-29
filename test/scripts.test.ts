import { spawn, type ChildProcess } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { afterEach, describe, expect, it, vi } from 'vitest';

const children: ChildProcess[] = [];

const run = (script: string, args: string[]) => {
  const child = spawn(process.execPath, [`scripts/${script}.mjs`, ...args], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  children.push(child);
  return child;
};

const send = async (args: string[]): Promise<number | null> => {
  const [code] = await once(run('sender', args), 'close');
  return code;
};

const startShop = async (args: string[] = []) => {
  const lines: string[] = [];
  const child = run('shop', ['--port', '0', ...args]);
  child.stdout.on('data', (chunk: Buffer) => {
    lines.push(...chunk.toString().trim().split('\n'));
  });
  await vi.waitFor(() => expect(lines).toHaveLength(1), 5000);
  return { url: lines[0]!.replace('shop listening on ', ''), lines };
};

describe('fake sender and shop', () => {
  afterEach(() => {
    children.splice(0).forEach((child) => child.kill());
  });

  it('delivers an event and flags a repeat as a duplicate', async () => {
    const shop = await startShop();
    expect(await send([shop.url, '--id', 'evt_1'])).toBe(0);
    expect(await send([shop.url, '--id', 'evt_1'])).toBe(0);
    await vi.waitFor(() => expect(shop.lines.slice(1)).toEqual(['new evt_1', 'duplicate evt_1']));
  });

  it('fails when the shop is told to fail', async () => {
    const shop = await startShop(['--status', '500']);
    expect(await send([shop.url, '--id', 'evt_1'])).toBe(1);
    await vi.waitFor(() => expect(shop.lines.slice(1)).toEqual(['rejected evt_1']));
  });

  it('signs the raw body', async () => {
    const received: { body: string; signature: unknown }[] = [];
    const server = createServer(async (request, response) => {
      received.push({
        body: await text(request),
        signature: request.headers['x-replay-signature'],
      });
      response.end();
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;

    try {
      expect(await send([`http://127.0.0.1:${port}`, '--secret', 's3cret'])).toBe(0);
    } finally {
      server.close();
    }
    const { body, signature } = received[0]!;
    expect(signature).toBe(createHmac('sha256', 's3cret').update(body).digest('hex'));
  });
});
