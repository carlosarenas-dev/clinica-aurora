import { createHmac } from 'node:crypto';
import { WaClient } from './wa.client.js';

describe('firma del webhook', () => {
  const client = new WaClient();
  const raw = Buffer.from('{"entry":[]}');
  const sign = (secret: string) => `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
  afterEach(() => vi.unstubAllEnvs());

  it('acepta la firma correcta y rechaza las demás', () => {
    vi.stubEnv('WA_APP_SECRET', 's3creto');
    expect(client.verifySignature(raw, sign('s3creto'))).toBe(true);
    expect(client.verifySignature(raw, sign('otro'))).toBe(false);
    expect(client.verifySignature(raw, 'sha256=corta')).toBe(false);
    expect(client.verifySignature(raw, undefined)).toBe(false);
  });

  it('sin secreto solo acepta en desarrollo', () => {
    vi.stubEnv('WA_APP_SECRET', '');
    vi.stubEnv('NODE_ENV', 'development');
    expect(client.verifySignature(raw, undefined)).toBe(true);
    vi.stubEnv('NODE_ENV', 'production');
    expect(client.verifySignature(raw, undefined)).toBe(false);
  });
});
