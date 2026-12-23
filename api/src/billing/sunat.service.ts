import { Injectable, Logger } from '@nestjs/common';
import { XmlSigner } from './sunat/signer.js';
import { SUNAT_ENDPOINTS, SunatClient, SunatError, type CdrResult } from './sunat/sunat-client.js';
import { buildUbl, sunatFileName, type UblDocument } from './sunat/ubl.js';

/** Fachada: arma el XML, lo firma y lo envía a SUNAT. */
@Injectable()
export class SunatService {
  private readonly log = new Logger(SunatService.name);
  private signer?: XmlSigner;

  get env() {
    return process.env.SUNAT_ENV === 'production' ? 'production' : 'beta';
  }

  signDocument(doc: UblDocument) {
    this.signer ??= new XmlSigner(process.env.SUNAT_KEY_PATH ?? 'certs/sunat-key.pem', process.env.SUNAT_CERT_PATH ?? 'certs/sunat-cert.pem');
    return this.signer.sign(buildUbl(doc));
  }

  async send(ruc: string, doc: Pick<UblDocument, 'typeCode' | 'series' | 'number'>, signedXml: string): Promise<CdrResult> {
    const client = new SunatClient(
      SUNAT_ENDPOINTS[this.env],
      `${ruc}${process.env.SUNAT_SOL_USER ?? 'MODDATOS'}`,
      process.env.SUNAT_SOL_PASS ?? 'moddatos',
    );
    const name = sunatFileName(ruc, doc);
    this.log.log(`Enviando ${name} a SUNAT (${this.env})`);
    return client.sendBill(name, signedXml);
  }

  /** Estado del comprobante según el código del CDR o del error SOAP. */
  static statusFor(result: CdrResult | SunatError): 'ACCEPTED' | 'OBSERVED' | 'REJECTED' | 'ERROR' {
    const code = Number(result.code);
    if (result instanceof SunatError) {
      // 0100–1999: excepción (el comprobante no se registró; se puede corregir y reenviar). 2000–3999: rechazo.
      return code >= 2000 && code < 4000 ? 'REJECTED' : 'ERROR';
    }
    if (code === 0) return result.notes.length ? 'OBSERVED' : 'ACCEPTED';
    if (code >= 4000) return 'OBSERVED';
    return code >= 2000 ? 'REJECTED' : 'ERROR';
  }
}
