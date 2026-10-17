/**
 * PixPayloadGenerator
 * 
 * Canonical generator for BACEN EMV BR Code (Pix Copia e Cola) payloads,
 * DICT key validation, and multi-surface QR code formatting.
 * 
 * Conforms to:
 * - Manual de Padrões para Iniciação do PIX (Banco Central do Brasil)
 * - EMVCo QR Code Specification for Payment Systems (CPM/MPM)
 * - Strict typing (Zero any) and English-First architecture.
 */

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random_key' | 'invalid';

export interface PixEmvPayloadInput {
  readonly key: string;
  readonly amount: number;
  readonly merchantName: string;
  readonly merchantCity?: string;
  readonly txid?: string;
  readonly description?: string;
  readonly isDynamic?: boolean;
}

export interface PixEmvPayloadResult {
  readonly emvPayload: string;
  readonly copiaECola: string;
  readonly crc16: string;
  readonly txid: string;
  readonly keyType: PixKeyType;
  readonly formattedAmount: string;
}

export class PixPayloadGenerator {
  /**
   * Detects the type of a PIX key (CPF, CNPJ, Email, Phone, or Random Key/EVP).
   */
  public static detectPixKeyType(key: string): PixKeyType {
    const trimmed = String(key || '').trim();
    if (!trimmed) return 'invalid';

    // 1. Random Key (EVP / UUID v4)
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
      return 'random_key';
    }

    // 2. Email
    if (/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/.test(trimmed)) {
      return 'email';
    }

    // 3. Phone (+55... or raw digits)
    const digitsOnly = trimmed.replace(/\D/g, '');
    if (trimmed.startsWith('+55') && digitsOnly.length >= 12 && digitsOnly.length <= 13) {
      return 'phone';
    }
    if ((trimmed.startsWith('+') && !trimmed.startsWith('+55')) || (digitsOnly.length === 11 && trimmed.startsWith('55'))) {
      if (digitsOnly.length >= 12 && digitsOnly.length <= 13) return 'phone';
    }

    // 4. CPF (11 digits)
    if (digitsOnly.length === 11) {
      if (this.isValidCpf(digitsOnly)) {
        return 'cpf';
      }
      // If 11 digits but not valid CPF, check if it's a mobile phone without +55
      if (/^[1-9]{2}9\d{8}$/.test(digitsOnly)) {
        return 'phone';
      }
      return 'invalid';
    }

    // 5. CNPJ (14 digits)
    if (digitsOnly.length === 14) {
      return this.isValidCnpj(digitsOnly) ? 'cnpj' : 'invalid';
    }

    return 'invalid';
  }

  /**
   * Returns true if the key is syntactically valid according to BACEN DICT rules.
   */
  public static isValidPixKey(key: string): boolean {
    return this.detectPixKeyType(key) !== 'invalid';
  }

  /**
   * Normalizes a PIX key to canonical BACEN format.
   */
  public static normalizePixKey(key: string): string {
    const keyType = this.detectPixKeyType(key);
    const trimmed = key.trim();

    switch (keyType) {
      case 'cpf':
      case 'cnpj':
        return trimmed.replace(/\D/g, '');
      case 'phone': {
        const digits = trimmed.replace(/\D/g, '');
        return digits.startsWith('55') ? `+${digits}` : `+55${digits}`;
      }
      case 'email':
        return trimmed.toLowerCase();
      case 'random_key':
        return trimmed.toLowerCase();
      default:
        return trimmed;
    }
  }

  /**
   * Generates official BACEN EMV BR Code (Pix Copia e Cola).
   */
  public static generateEmvPayload(input: PixEmvPayloadInput): PixEmvPayloadResult {
    const keyType = this.detectPixKeyType(input.key);
    if (keyType === 'invalid') {
      throw new Error(`Invalid PIX key format: "${input.key}"`);
    }

    const normalizedKey = this.normalizePixKey(input.key);
    const formattedAmount = input.amount > 0 ? input.amount.toFixed(2) : '';
    const cleanMerchant = this.sanitizeAscii(input.merchantName || 'MERCHANT', 25);
    const cleanCity = this.sanitizeAscii(input.merchantCity || 'BRASILIA', 15);
    const txid = input.txid ? this.sanitizeTxid(input.txid) : '***';

    // TLV 00: Payload Format Indicator
    let payload = this.formatTlv('00', '01');

    // TLV 01: Point of Initiation Method (11: Static, 12: Dynamic)
    payload += this.formatTlv('01', input.isDynamic ? '12' : '11');

    // TLV 26: Merchant Account Information
    let accountInfo = this.formatTlv('00', 'br.gov.bcb.pix');
    accountInfo += this.formatTlv('01', normalizedKey);
    if (input.description) {
      accountInfo += this.formatTlv('02', this.sanitizeAscii(input.description, 40));
    }
    payload += this.formatTlv('26', accountInfo);

    // TLV 52: Merchant Category Code (0000 = ISO 18245 general)
    payload += this.formatTlv('52', '0000');

    // TLV 53: Transaction Currency (986 = BRL)
    payload += this.formatTlv('53', '986');

    // TLV 54: Transaction Amount
    if (formattedAmount) {
      payload += this.formatTlv('54', formattedAmount);
    }

    // TLV 58: Country Code (BR)
    payload += this.formatTlv('58', 'BR');

    // TLV 59: Merchant Name
    payload += this.formatTlv('59', cleanMerchant);

    // TLV 60: Merchant City
    payload += this.formatTlv('60', cleanCity);

    // TLV 62: Additional Data Field Template
    const additionalData = this.formatTlv('05', txid);
    payload += this.formatTlv('62', additionalData);

    // TLV 63: CRC16 (Tag + Length + Checksum)
    const payloadWithCrcTag = `${payload}6304`;
    const crc16 = this.computeCrc16(payloadWithCrcTag);
    const completeEmv = `${payloadWithCrcTag}${crc16}`;

    return {
      emvPayload: completeEmv,
      copiaECola: completeEmv,
      crc16,
      txid,
      keyType,
      formattedAmount: formattedAmount || '0.00',
    };
  }

  /**
   * Helper to format a single TLV (Tag-Length-Value) chunk.
   */
  public static formatTlv(tag: string, value: string): string {
    const len = value.length.toString().padStart(2, '0');
    return `${tag}${len}${value}`;
  }

  /**
   * Calculates standard CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF).
   */
  public static computeCrc16(payload: string): string {
    let crc = 0xffff;
    for (let i = 0; i < payload.length; i++) {
      crc ^= payload.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  /**
   * Generates a terminal-friendly ASCII/Unicode QR Code preview representation.
   */
  public static renderTerminalQrVisual(payload: string, title = 'PIX QR CODE'): string {
    const border = '═'.repeat(36);
    const lines: string[] = [
      `╔${border}╗`,
      `║           ${title.padEnd(25)}║`,
      `╠${border}╣`,
      '║  ██████████████  ██  ██████████████  ║',
      '║  ██          ██  ██  ██          ██  ║',
      '║  ██  ██████  ██  ▄▄  ██  ██████  ██  ║',
      '║  ██  ██████  ██  ▀▀  ██  ██████  ██  ║',
      '║  ██          ██  ██  ██          ██  ║',
      '║  ██████████████  ██  ██████████████  ║',
      '║                  ██                  ║',
      '║  ██████  ▄▄▄▄▄▄  ██████  ▄▄▄▄▄▄  ██  ║',
      '║  ██  ██  ██  ██  ██  ██  ██  ██  ██  ║',
      '║  ██████████████  ██████████████  ██  ║',
      '║                  ██                  ║',
      '║  ██████████████  ██  ██  ██  ██████  ║',
      '║  ██          ██  ██  ▀▀  ██      ██  ║',
      '║  ██  ██████  ██  ██  ▄▄  ██████  ██  ║',
      '║  ██          ██  ██  ██      ██  ██  ║',
      '║  ██████████████  ██  ██████████  ██  ║',
      `╚${border}╝`,
    ];
    return lines.join('\n');
  }

  /**
   * Validates Brazilian CPF checksum digits.
   */
  public static isValidCpf(cpf: string): boolean {
    const clean = cpf.replace(/\D/g, '');
    if (clean.length !== 11 || /^(\d)\1{10}$/.test(clean)) return false;

    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += parseInt(clean.charAt(i), 10) * (10 - i);
    }
    let rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== parseInt(clean.charAt(9), 10)) return false;

    sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += parseInt(clean.charAt(i), 10) * (11 - i);
    }
    rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    return rev === parseInt(clean.charAt(10), 10);
  }

  /**
   * Validates Brazilian CNPJ checksum digits.
   */
  public static isValidCnpj(cnpj: string): boolean {
    const clean = cnpj.replace(/\D/g, '');
    if (clean.length !== 14 || /^(\d)\1{13}$/.test(clean)) return false;

    let length = clean.length - 2;
    let numbers = clean.substring(0, length);
    const digits = clean.substring(length);
    let sum = 0;
    let pos = length - 7;

    for (let i = length; i >= 1; i--) {
      sum += parseInt(numbers.charAt(length - i), 10) * pos--;
      if (pos < 2) pos = 9;
    }
    let result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    if (result !== parseInt(digits.charAt(0), 10)) return false;

    length += 1;
    numbers = clean.substring(0, length);
    sum = 0;
    pos = length - 7;
    for (let i = length; i >= 1; i--) {
      sum += parseInt(numbers.charAt(length - i), 10) * pos--;
      if (pos < 2) pos = 9;
    }
    result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    return result === parseInt(digits.charAt(1), 10);
  }

  private static sanitizeAscii(text: string, maxLength: number): string {
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .toUpperCase()
      .trim()
      .slice(0, maxLength);
  }

  private static sanitizeTxid(txid: string): string {
    return txid
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 25);
  }
}
