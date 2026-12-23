import { DOMParser } from '@xmldom/xmldom';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';

export const SUNAT_ENDPOINTS = {
  beta: 'https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService',
  production: 'https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService',
} as const;

export interface CdrResult {
  code: string; // 0 = aceptado; 100–1999 excepciones; 2000–3999 rechazo; 4000+ observaciones
  description: string;
  notes: string[];
  zip: Buffer;
}

export class SunatError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Cliente SOAP mínimo de billService (sendBill). */
export class SunatClient {
  constructor(
    private readonly endpoint: string,
    private readonly username: string, // RUC + usuario SOL
    private readonly password: string,
  ) {}

  async sendBill(fileName: string, xml: string): Promise<CdrResult> {
    const zip = Buffer.from(zipSync({ [`${fileName}.xml`]: strToU8(xml) }));
    const envelope = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ser="http://service.sunat.gob.pe" xmlns:wsse="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">
  <soapenv:Header>
    <wsse:Security>
      <wsse:UsernameToken>
        <wsse:Username>${this.username}</wsse:Username>
        <wsse:Password>${this.password}</wsse:Password>
      </wsse:UsernameToken>
    </wsse:Security>
  </soapenv:Header>
  <soapenv:Body>
    <ser:sendBill>
      <fileName>${fileName}.zip</fileName>
      <contentFile>${zip.toString('base64')}</contentFile>
    </ser:sendBill>
  </soapenv:Body>
</soapenv:Envelope>`;

    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'urn:sendBill' },
      body: envelope,
      signal: AbortSignal.timeout(30_000),
    });
    const body = await res.text();
    const doc = new DOMParser().parseFromString(body, 'text/xml');

    const fault = doc.getElementsByTagNameNS('*', 'Fault')[0];
    if (fault) {
      const code = fault.getElementsByTagName('faultcode')[0]?.textContent ?? 'soap';
      const msg = fault.getElementsByTagName('faultstring')[0]?.textContent ?? 'Error SOAP';
      throw new SunatError(code.replace(/^.*\./, ''), msg.trim());
    }
    const b64 = doc.getElementsByTagName('applicationResponse')[0]?.textContent;
    if (!b64) throw new SunatError('http', `Respuesta inesperada de SUNAT (HTTP ${res.status})`);
    return parseCdr(Buffer.from(b64, 'base64'));
  }
}

export function parseCdr(zip: Buffer): CdrResult {
  const files = unzipSync(new Uint8Array(zip));
  const name = Object.keys(files).find((f) => f.toLowerCase().endsWith('.xml'));
  if (!name) throw new SunatError('cdr', 'El CDR no contiene XML');
  const doc = new DOMParser().parseFromString(strFromU8(files[name]), 'text/xml');
  const text = (tag: string) => doc.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim() ?? '';
  const notes = Array.from(doc.getElementsByTagNameNS('*', 'Note')).map((n) => n.textContent?.trim() ?? '');
  return { code: text('ResponseCode'), description: text('Description'), notes, zip };
}
