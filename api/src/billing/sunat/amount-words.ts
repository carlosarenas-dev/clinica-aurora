const UNITS = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ',
  'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISEIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE',
  'VEINTIUNO', 'VEINTIDOS', 'VEINTITRES', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISEIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const TENS = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const HUNDREDS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

function below1000(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const h = Math.floor(n / 100);
  const r = n % 100;
  let out = HUNDREDS[h];
  if (r) {
    const part = r < 30 ? UNITS[r] : TENS[Math.floor(r / 10)] + (r % 10 ? ` Y ${UNITS[r % 10]}` : '');
    out = out ? `${out} ${part}` : part;
  }
  return out;
}

function integerWords(n: number): string {
  if (n === 0) return 'CERO';
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (millions) parts.push(millions === 1 ? 'UN MILLON' : `${below1000(millions).replace(/UNO$/, 'UN')} MILLONES`);
  if (thousands) parts.push(thousands === 1 ? 'MIL' : `${below1000(thousands).replace(/UNO$/, 'UN')} MIL`);
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

/** 118.5 → "CIENTO DIECIOCHO CON 50/100 SOLES" (leyenda 1000 de SUNAT). */
export function amountInWords(amount: number, currency = 'SOLES'): string {
  const cents = Math.round(amount * 100);
  const int = Math.floor(cents / 100);
  const dec = String(cents % 100).padStart(2, '0');
  return `${integerWords(int)} CON ${dec}/100 ${currency}`;
}
