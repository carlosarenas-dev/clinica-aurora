/**
 * XML UBL 2.1 para comprobantes electrónicos SUNAT (factura 01, boleta 03 y nota de crédito 07).
 * Solo operaciones gravadas con IGV 18 % (servicios odontológicos), moneda PEN.
 */
import { amountInWords } from './amount-words.js';

export interface UblParty {
  ruc: string;
  tradeName: string;
  legalName: string;
  address: string;
  ubigeo: string;
  district: string;
  province: string;
  department: string;
}

export interface UblLine {
  code?: string | null;
  description: string;
  unit: string;
  quantity: number;
  unitValue: number; // sin IGV
  unitPrice: number; // con IGV
  lineValue: number;
  igv: number;
}

export interface UblDocument {
  typeCode: '01' | '03' | '07';
  series: string;
  number: number;
  issuedAt: Date;
  currency: string;
  supplier: UblParty;
  customer: { docType: string; doc: string; name: string; address?: string | null };
  subtotal: number;
  igv: number;
  total: number;
  lines: UblLine[];
  /** Solo nota de crédito */
  reference?: { typeCode: '01' | '03'; id: string; reasonCode: string; reason: string };
}

export const SIGNATURE_ID = 'SignSUNAT';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Texto libre en CDATA; un «]]>» dentro del texto se parte en dos secciones para no cerrarla antes de tiempo. */
const cdata = (s: string) => `<![CDATA[${s.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;
const money = (n: number) => n.toFixed(2);
const fullId = (d: UblDocument) => `${d.series}-${d.number}`;

function limaParts(d: Date) {
  const local = new Date(d.getTime() - 5 * 3600_000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 19) };
}

function taxScheme() {
  return '<cac:TaxScheme><cbc:ID>1000</cbc:ID><cbc:Name>IGV</cbc:Name><cbc:TaxTypeCode>VAT</cbc:TaxTypeCode></cac:TaxScheme>';
}

function parties(d: UblDocument, cur: string) {
  const s = d.supplier;
  return `
  <cac:Signature>
    <cbc:ID>${s.ruc}</cbc:ID>
    <cac:SignatoryParty>
      <cac:PartyIdentification><cbc:ID>${s.ruc}</cbc:ID></cac:PartyIdentification>
      <cac:PartyName><cbc:Name>${cdata(s.legalName)}</cbc:Name></cac:PartyName>
    </cac:SignatoryParty>
    <cac:DigitalSignatureAttachment>
      <cac:ExternalReference><cbc:URI>#${SIGNATURE_ID}</cbc:URI></cac:ExternalReference>
    </cac:DigitalSignatureAttachment>
  </cac:Signature>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyIdentification><cbc:ID schemeID="6">${s.ruc}</cbc:ID></cac:PartyIdentification>
      <cac:PartyName><cbc:Name>${cdata(s.tradeName)}</cbc:Name></cac:PartyName>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${cdata(s.legalName)}</cbc:RegistrationName>
        <cac:RegistrationAddress>
          <cbc:ID>${s.ubigeo}</cbc:ID>
          <cbc:AddressTypeCode>0000</cbc:AddressTypeCode>
          <cbc:CityName>${esc(s.province)}</cbc:CityName>
          <cbc:CountrySubentity>${esc(s.department)}</cbc:CountrySubentity>
          <cbc:District>${esc(s.district)}</cbc:District>
          <cac:AddressLine><cbc:Line>${cdata(s.address)}</cbc:Line></cac:AddressLine>
          <cac:Country><cbc:IdentificationCode>PE</cbc:IdentificationCode></cac:Country>
        </cac:RegistrationAddress>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyIdentification><cbc:ID schemeID="${d.customer.docType}">${esc(d.customer.doc)}</cbc:ID></cac:PartyIdentification>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${cdata(d.customer.name)}</cbc:RegistrationName>${d.customer.address ? `
        <cac:RegistrationAddress><cac:AddressLine><cbc:Line>${cdata(d.customer.address)}</cbc:Line></cac:AddressLine></cac:RegistrationAddress>` : ''}
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>${d.typeCode === '01' ? `
  <cac:PaymentTerms><cbc:ID>FormaPago</cbc:ID><cbc:PaymentMeansID>Contado</cbc:PaymentMeansID></cac:PaymentTerms>` : ''}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${cur}">${money(d.igv)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${cur}">${money(d.subtotal)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${cur}">${money(d.igv)}</cbc:TaxAmount>
      <cac:TaxCategory>${taxScheme()}</cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${cur}">${money(d.subtotal)}</cbc:LineExtensionAmount>
    <cbc:TaxInclusiveAmount currencyID="${cur}">${money(d.total)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="${cur}">${money(d.total)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>`;
}

function line(l: UblLine, i: number, cur: string, qtyTag: 'InvoicedQuantity' | 'CreditedQuantity', lineTag: 'InvoiceLine' | 'CreditNoteLine') {
  return `
  <cac:${lineTag}>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:${qtyTag} unitCode="${l.unit}">${l.quantity}</cbc:${qtyTag}>
    <cbc:LineExtensionAmount currencyID="${cur}">${money(l.lineValue)}</cbc:LineExtensionAmount>
    <cac:PricingReference>
      <cac:AlternativeConditionPrice>
        <cbc:PriceAmount currencyID="${cur}">${l.unitPrice.toFixed(2)}</cbc:PriceAmount>
        <cbc:PriceTypeCode>01</cbc:PriceTypeCode>
      </cac:AlternativeConditionPrice>
    </cac:PricingReference>
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${cur}">${money(l.igv)}</cbc:TaxAmount>
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${cur}">${money(l.lineValue)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${cur}">${money(l.igv)}</cbc:TaxAmount>
        <cac:TaxCategory>
          <cbc:Percent>18</cbc:Percent>
          <cbc:TaxExemptionReasonCode>10</cbc:TaxExemptionReasonCode>
          ${taxScheme()}
        </cac:TaxCategory>
      </cac:TaxSubtotal>
    </cac:TaxTotal>
    <cac:Item>
      <cbc:Description>${cdata(l.description)}</cbc:Description>${l.code ? `
      <cac:SellersItemIdentification><cbc:ID>${esc(l.code)}</cbc:ID></cac:SellersItemIdentification>` : ''}
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="${cur}">${l.unitValue.toFixed(4)}</cbc:PriceAmount></cac:Price>
  </cac:${lineTag}>`;
}

const NS = `xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"`;

export function buildUbl(d: UblDocument): string {
  const { date, time } = limaParts(d.issuedAt);
  const cur = d.currency;
  const head = `
  <ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>2.0</cbc:CustomizationID>
  <cbc:ID>${fullId(d)}</cbc:ID>
  <cbc:IssueDate>${date}</cbc:IssueDate>
  <cbc:IssueTime>${time}</cbc:IssueTime>`;
  const note = `<cbc:Note languageLocaleID="1000">${cdata(amountInWords(d.total))}</cbc:Note>`;

  if (d.typeCode === '07') {
    const r = d.reference!;
    return `<?xml version="1.0" encoding="UTF-8"?>
<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2" ${NS}>${head}
  ${note}
  <cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>
  <cac:DiscrepancyResponse>
    <cbc:ReferenceID>${r.id}</cbc:ReferenceID>
    <cbc:ResponseCode>${r.reasonCode}</cbc:ResponseCode>
    <cbc:Description>${cdata(r.reason)}</cbc:Description>
  </cac:DiscrepancyResponse>
  <cac:BillingReference>
    <cac:InvoiceDocumentReference>
      <cbc:ID>${r.id}</cbc:ID>
      <cbc:DocumentTypeCode>${r.typeCode}</cbc:DocumentTypeCode>
    </cac:InvoiceDocumentReference>
  </cac:BillingReference>${parties(d, cur)}${d.lines.map((l, i) => line(l, i, cur, 'CreditedQuantity', 'CreditNoteLine')).join('')}
</CreditNote>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" ${NS}>${head}
  <cbc:InvoiceTypeCode listID="0101">${d.typeCode}</cbc:InvoiceTypeCode>
  ${note}
  <cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>${parties(d, cur)}${d.lines.map((l, i) => line(l, i, cur, 'InvoicedQuantity', 'InvoiceLine')).join('')}
</Invoice>`;
}

/** Nombre de archivo SUNAT: RUC-TT-SERIE-NUMERO */
export function sunatFileName(ruc: string, d: Pick<UblDocument, 'typeCode' | 'series' | 'number'>) {
  return `${ruc}-${d.typeCode}-${d.series}-${d.number}`;
}
