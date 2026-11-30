export const PATIENT_IDENTITY_CONTRACT_VERSION = '1.0.0' as const;

export interface PatientIdentityRecord {
  id: string;
  first_name: string;
  last_name: string;
  phone?: string | null;
  national_id?: string | null;
  insurance_number?: string | null;
  notes?: string | null;
  birth_date?: string | null;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII (0-9).
 */
export function normalizeDigitsToAscii(raw: string | null | undefined): string {
  if (!raw) return '';
  let out = '';
  for (const ch of String(raw)) {
    const faIdx = PERSIAN_DIGITS.indexOf(ch);
    if (faIdx !== -1) {
      out += String(faIdx);
      continue;
    }
    const arIdx = ARABIC_DIGITS.indexOf(ch);
    if (arIdx !== -1) {
      out += String(arIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * GE-0036F.01 TASK 02 — Canonical Iranian Phone Number Normalization
 * - Converts Persian (۰-۹), Arabic (٠-٩), and English (0-9) digits to ASCII
 * - Strips formatting, whitespace, hyphens, parentheses, and Unicode directional marks
 * - Normalizes +98 / 0098 / 98 country prefixes into canonical local 0-prefixed format (e.g., 09123456789)
 */
export function normalizeIranianPhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const ascii = normalizeDigitsToAscii(raw)
    .replace(/[\u200E\u200F\u200C\u200D\u202A-\u202E\u2066-\u2069]/g, '')
    .trim();

  const hasPlusPrefix = ascii.startsWith('+');
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return '';

  // International +98... or 0098...
  if (digits.startsWith('0098') && digits.length >= 6) {
    const rest = digits.slice(4);
    return rest.startsWith('0') ? rest : `0${rest}`;
  }
  if ((hasPlusPrefix || digits.length >= 12) && digits.startsWith('98')) {
    const rest = digits.slice(2);
    if (rest.length >= 10) {
      return rest.startsWith('0') ? rest : `0${rest}`;
    }
  }
  // 10-digit Iranian mobile without leading zero (e.g. 9123456789 -> 09123456789)
  if (digits.length === 10 && digits.startsWith('9')) {
    return `0${digits}`;
  }

  return digits;
}

export interface PhoneCompletenessResult {
  complete: boolean;
  minDigitsRequired: number;
  kind: 'mobile' | 'landline' | 'incomplete';
}

/**
 * Determines whether a normalized Iranian phone number is complete enough for exact lookup.
 * Partial prefixes (e.g. 0912, 0912345) are strictly rejected to prevent erroneous patient selection.
 */
export function isCompletePhoneForLookup(normalizedDigits: string): PhoneCompletenessResult {
  if (!normalizedDigits) {
    return { complete: false, minDigitsRequired: 11, kind: 'incomplete' };
  }

  // Mobile number: 09xxxxxxxxx (strictly 11 digits)
  if (normalizedDigits.startsWith('09')) {
    return {
      complete: normalizedDigits.length === 11,
      minDigitsRequired: 11,
      kind: normalizedDigits.length === 11 ? 'mobile' : 'incomplete',
    };
  }

  // Area-coded landline: 0[1-8]xxxxxxxxx (strictly 11 digits in Iran)
  if (normalizedDigits.startsWith('0') && /^0[1-8]/.test(normalizedDigits)) {
    return {
      complete: normalizedDigits.length === 11,
      minDigitsRequired: 11,
      kind: normalizedDigits.length === 11 ? 'landline' : 'incomplete',
    };
  }

  // Local landline without area code: 8 digits starting with 1-8
  if (/^[1-8]\d{7}$/.test(normalizedDigits)) {
    return {
      complete: true,
      minDigitsRequired: 8,
      kind: 'landline',
    };
  }

  return { complete: false, minDigitsRequired: 11, kind: 'incomplete' };
}

export type PatientPhoneLookupStatus =
  | 'empty_input'
  | 'incomplete'
  | 'no_match'
  | 'single_exact_requires_confirmation'
  | 'ambiguous_shared_phone';

export interface PatientPhoneLookupResult<T extends PatientIdentityRecord = PatientIdentityRecord> {
  status: PatientPhoneLookupStatus;
  normalizedPhone: string;
  minDigitsRequired: number;
  candidates: T[];
  /** Always null by contract: automatic selection without explicit confirmation is prohibited. */
  autoSelectedPatient: null;
  requiresExplicitConfirmation: true;
}

/**
 * GE-0036F.01 TASK 02 — Safe Patient Phone Lookup Contract
 * - Standardizes Persian, Arabic, and English digits + +98/0098 prefixes
 * - Strictly prohibits automatic patient selection on incomplete numbers or shared phone numbers
 * - Matches ONLY exact complete normalized phone numbers (never substring partial matching)
 * - Always requires explicit candidate selection & independent identity confirmation before action
 */
export function resolvePatientPhoneCandidates<T extends PatientIdentityRecord>(
  rawInput: string,
  patients: T[]
): PatientPhoneLookupResult<T> {
  const normalizedPhone = normalizeIranianPhone(rawInput);

  if (!normalizedPhone) {
    return {
      status: 'empty_input',
      normalizedPhone: '',
      minDigitsRequired: 11,
      candidates: [],
      autoSelectedPatient: null,
      requiresExplicitConfirmation: true,
    };
  }

  const completeness = isCompletePhoneForLookup(normalizedPhone);
  if (!completeness.complete) {
    return {
      status: 'incomplete',
      normalizedPhone,
      minDigitsRequired: completeness.minDigitsRequired,
      candidates: [],
      autoSelectedPatient: null,
      requiresExplicitConfirmation: true,
    };
  }

  const exactMatches = patients.filter((p) => {
    const pNorm = normalizeIranianPhone(p.phone);
    return pNorm.length > 0 && pNorm === normalizedPhone;
  });

  if (exactMatches.length === 0) {
    return {
      status: 'no_match',
      normalizedPhone,
      minDigitsRequired: completeness.minDigitsRequired,
      candidates: [],
      autoSelectedPatient: null,
      requiresExplicitConfirmation: true,
    };
  }

  if (exactMatches.length === 1) {
    return {
      status: 'single_exact_requires_confirmation',
      normalizedPhone,
      minDigitsRequired: completeness.minDigitsRequired,
      candidates: exactMatches,
      autoSelectedPatient: null,
      requiresExplicitConfirmation: true,
    };
  }

  return {
    status: 'ambiguous_shared_phone',
    normalizedPhone,
    minDigitsRequired: completeness.minDigitsRequired,
    candidates: exactMatches,
    autoSelectedPatient: null,
    requiresExplicitConfirmation: true,
  };
}

/**
 * Normalized search helper for list filter bars (Patients, Appointments, Messages, Finance).
 * Handles Persian/Arabic/English digits and +98 formatting transparently without ever auto-selecting records.
 */
export function matchesNormalizedPhoneSearch(
  patientPhone: string | null | undefined,
  rawQuery: string
): boolean {
  if (!patientPhone || !rawQuery) return false;
  const queryAscii = normalizeDigitsToAscii(rawQuery).trim();
  const queryDigits = normalizeIranianPhone(queryAscii);
  const rawDigitsOnly = queryAscii.replace(/\D/g, '');
  if (!rawDigitsOnly && !queryDigits) return false;

  const normalizedPatient = normalizeIranianPhone(patientPhone);
  if (!normalizedPatient) return false;

  if (queryDigits && normalizedPatient.includes(queryDigits)) return true;
  if (rawDigitsOnly && normalizedPatient.includes(rawDigitsOnly)) return true;
  return false;
}

/**
 * Extracts a human-verifiable independent identity marker (National ID / File Number / Birth Date)
 * for staff confirmation before opening a clinical record or booking an appointment from a phone call.
 */
export function formatIndependentIdentityVerifier(patient: PatientIdentityRecord): string {
  const parts: string[] = [];
  if (patient.national_id?.trim()) {
    parts.push(`کد ملی: ${normalizeDigitsToAscii(patient.national_id.trim())}`);
  }
  const fileMatch = patient.notes?.match(/\[(?:شماره\s*)?پرونده:\s*([^\]]+)\]/);
  const fileNo = fileMatch?.[1]?.trim() || patient.insurance_number?.trim();
  if (fileNo) {
    parts.push(`پرونده: ${fileNo}`);
  }
  if (patient.birth_date?.trim()) {
    parts.push(`تولد: ${patient.birth_date.trim()}`);
  }
  if (parts.length === 0) {
    parts.push('کد ملی و شماره پرونده ثبت نشده — نام کامل و مشخصات هویتی را به‌صورت شفاهی تطبیق دهید');
  }
  return parts.join(' • ');
}
