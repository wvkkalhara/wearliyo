import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { crc32, isPaypalCertUrl, paypalSignedMessage, signDesignUrl, verifyDesignSig, verifyPrintfulSignature, verifyPrintifySignature } from '../src/worker/crypto';
import { sniffImage } from '../src/worker/http';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('signed design links', () => {
  const secret = 'test-only-secret-value-0123456789abcdef';
  const now = 1_800_000_000_000;
  const parts = async () => {
    const u = new URL(await signDesignUrl(secret, 'https://x.test', 'dsg-1234', 900, now));
    return [u.searchParams.get('exp')!, u.searchParams.get('sig')!] as const;
  };
  it('opens before it expires and not after', async () => {
    const [exp, sig] = await parts();
    expect(await verifyDesignSig(secret, 'dsg-1234', exp, sig, now + 899_000)).toBe(true);
    expect(await verifyDesignSig(secret, 'dsg-1234', exp, sig, now + 901_000)).toBe(false);
  });
  it('rejects another design, a later expiry and another key', async () => {
    const [exp, sig] = await parts();
    expect(await verifyDesignSig(secret, 'dsg-9999', exp, sig, now)).toBe(false);
    expect(await verifyDesignSig(secret, 'dsg-1234', String(Number(exp) + 60), sig, now)).toBe(false);
    expect(await verifyDesignSig('other', 'dsg-1234', exp, sig, now)).toBe(false);
    expect(await verifyDesignSig(secret, 'dsg-1234', '', '', now)).toBe(false);
  });
});

describe('webhook signatures', () => {
  const body = bytes('{"type":"shipment_sent"}');
  const hexKey = '00ff10a0b1c2d3e4f5061728394a5b6c00ff10a0b1c2d3e4f5061728394a5b6c';
  it('uses the decoded bytes of the Printful key', async () => {
    const good = createHmac('sha256', Buffer.from(hexKey, 'hex')).update(body).digest('hex');
    const wrong = createHmac('sha256', hexKey).update(body).digest('hex');
    expect(await verifyPrintfulSignature(body, good, hexKey)).toBe(true);
    expect(await verifyPrintfulSignature(body, wrong, hexKey)).toBe(false);
    expect(await verifyPrintfulSignature(bytes('{}'), good, hexKey)).toBe(false);
    expect(await verifyPrintfulSignature(body, null, hexKey)).toBe(false);
  });
  it('checks Printify signatures with a text key', async () => {
    const sig = createHmac('sha256', 'abc').update(body).digest('hex');
    expect(await verifyPrintifySignature(body, `sha256=${sig}`, 'abc')).toBe(true);
    expect(await verifyPrintifySignature(body, sig, 'abc')).toBe(false);
  });
  it('builds the PayPal message from a decimal CRC32', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
    expect(paypalSignedMessage('id', 'time', 'hook', bytes('123456789'))).toBe('id|time|hook|3421780262');
  });
  it('only trusts certificates from PayPal', () => {
    expect(isPaypalCertUrl('https://api.paypal.com/v1/notifications/certs/CERT-1')).toBe(true);
    for (const u of ['http://api.paypal.com/c', 'https://paypal.com.evil.test/c', 'https://evilpaypal.com/c', 'https://a@paypal.com/c', 'nope']) expect(isPaypalCertUrl(u)).toBe(false);
  });
});

describe('image checks', () => {
  it('reads the file itself, not its name', () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe('image/png');
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('image/jpeg');
    expect(sniffImage(bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
  });
});
