import { readFileSync } from 'node:fs';
import { SignedXml } from 'xml-crypto';
import { SIGNATURE_ID } from './ubl.js';

const DSIG = 'http://www.w3.org/2000/09/xmldsig#';

/**
 * Firma XMLDSig envuelta dentro de ext:ExtensionContent, como exige SUNAT.
 * Certificado y clave en PEM (un .pfx se convierte con openssl pkcs12).
 */
export class XmlSigner {
  private readonly key: Buffer;
  private readonly cert: string;

  constructor(keyPath: string, certPath: string) {
    this.key = readFileSync(keyPath);
    this.cert = readFileSync(certPath, 'utf8');
  }

  sign(xml: string): { xml: string; digest: string } {
    const sig = new SignedXml({
      privateKey: this.key,
      publicCert: this.cert,
      canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
      signatureAlgorithm: `${DSIG}rsa-sha1`,
    });
    sig.addReference({
      xpath: '/*',
      transforms: [`${DSIG}enveloped-signature`],
      digestAlgorithm: `${DSIG}sha1`,
      isEmptyUri: true,
    });
    sig.computeSignature(xml, {
      prefix: 'ds',
      attrs: { Id: SIGNATURE_ID },
      existingPrefixes: { ds: DSIG },
      location: { reference: "//*[local-name(.)='ExtensionContent']", action: 'append' },
    });
    const signed = sig.getSignedXml();
    const digest = /<ds:DigestValue>([^<]+)<\/ds:DigestValue>/.exec(signed)?.[1] ?? '';
    return { xml: signed, digest };
  }
}
