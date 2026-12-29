/**
 * TidyData v2.1 Finance & Bookkeeping helpers.
 * Pure ES module — zero DOM dependencies, compatible with browsers and Node 18+.
 *
 * Covers:
 * - Flexible bookkeeping header detection (Bank / Stripe / Amazon / CSV ledgers)
 * - Safe Debit + Credit <-> signed Amount transformations
 * - Opt-in bank statement memo clutter cleanup (never empties a description)
 * - QuickBooks 3-column CSV & Xero 5-column bank CSV exporters
 */
import {
  deduplicateHeaders,
  extractNumericString,
  normalizeDateString,
  toCSV,
} from './cleaner.js';

const HEADER_MATCHERS = {
  date: [
    'date',
    'posting date',
    'posted date',
    'transaction date',
    'tx date',
    'txn date',
    'trans date',
    'value date',
    'settled date',
    'created',
    'created date',
  ],
  description: [
    'description',
    'memo',
    'details',
    'transaction description',
    'narrative',
    'particulars',
    'note',
    'notes',
  ],
  payee: [
    'payee',
    'merchant',
    'vendor',
    'counterparty',
    'customer name',
    'customer',
    'name',
  ],
  reference: [
    'reference',
    'ref',
    'ref no',
    'ref number',
    'reference number',
    'order id',
    'transaction id',
    'txn id',
    'check number',
    'cheque number',
    'id',
  ],
  debit: [
    'debit',
    'debits',
    'withdrawal',
    'withdrawals',
    'outflow',
    'money out',
    'paid out',
    'charge',
    'charges',
  ],
  credit: [
    'credit',
    'credits',
    'deposit',
    'deposits',
    'inflow',
    'money in',
    'paid in',
    'payment',
  ],
  amount: [
    'amount',
    'signed amount',
    'total amount',
    'total',
    'net',
    'net amount',
    'gross',
    'value',
  ],
  fee: ['fee', 'fees', 'stripe fee', 'processing fee'],
};

function normHeaderKey(header) {
  return String(header ?? '')
    .replace(/^\*/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function findBestColumnIndex(normHeaders, aliases) {
  // Exact match first, preserving alias priority order
  for (const alias of aliases) {
    const idx = normHeaders.findIndex((h) => h === alias);
    if (idx !== -1) return idx;
  }
  // Safe whole-word containment fallback for multi-word headers like "Bank Posting Date"
  for (const alias of aliases) {
    if (alias.length < 3) continue;
    const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    const idx = normHeaders.findIndex((h) => re.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Auto-detects bookkeeping column indices from headers.
 * Missing columns are returned as -1.
 */
export function detectBookkeepingColumns(headers = []) {
  const normHeaders = headers.map(normHeaderKey);
  const result = {};
  for (const [role, aliases] of Object.entries(HEADER_MATCHERS)) {
    result[role] = findBestColumnIndex(normHeaders, aliases);
  }
  return result;
}

const BANK_PREFIX_RES = [
  /^PURCHASE\s+AUTHORIZED\s+ON\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*/i,
  /^DEBIT\s+CARD\s+PURCHASE\s*/i,
  /^RECURRING\s+PAYMENT\s*/i,
  /^POS\s+(?:DEBIT|PURCHASE)\s*/i,
  /^ACH\s+(?:DEBIT|CREDIT|DEPOSIT|WITHDRAWAL)\s*/i,
  /^CHECKCARD\s+\d{4}\s*/i,
  /^CHECKCARD\s*/i,
  /^SQ\s*\*\s*/i,
  /^TST\s*\*\s*/i,
  /^PAYPAL\s*\*\s*/i,
  /^STRIPE\s*\*\s*/i,
  /^SP\s*\*\s*/i,
];

const BANK_SUFFIX_RES = [
  /\s+REF\s*#?[A-Za-z0-9-]+$/i,
  /\s+AUTH\s*#?[A-Za-z0-9-]+$/i,
  /\s+CARD\s*(?:ENDING\s*(?:IN\s*)?)?\d{4}$/i,
  /\s+X{2,}\d{4}$/i,
  /\s+#\d{5,}$/i,
];

/**
 * Strips common noisy bank-statement prefixes and trailing card/ref clutter.
 * Always collapses whitespace & trims; never returns "" for non-empty input.
 */
export function cleanBankDescription(rawText) {
  const original = String(rawText ?? '').replace(/\s+/g, ' ').trim();
  if (!original) return '';

  let out = original;

  // Iteratively strip stacked leading prefixes (e.g. "CHECKCARD 4321 PAYPAL *AWS CLOUD")
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const re of BANK_PREFIX_RES) {
      const next = out.replace(re, '').trim();
      if (next !== out) {
        out = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Iteratively strip stacked trailing clutter (e.g. "... #12345 XXXX9912")
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const re of BANK_SUFFIX_RES) {
      const next = out.replace(re, '').trim();
      if (next !== out) {
        out = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Trim stray leading/trailing separator symbols left after stripping
  out = out.replace(/^[-*:\/]+\s*/, '').replace(/\s*[-*:\/]+$/, '').replace(/\s+/g, ' ').trim();

  // Safety guarantee: never empty out a meaningful description
  return out || original;
}

/**
 * Cleans a single description string OR an array of description strings.
 */
export function cleanBankDescriptions(input) {
  if (Array.isArray(input)) {
    return input.map((item) => cleanBankDescription(item));
  }
  return cleanBankDescription(input);
}

/**
 * Returns true if text looks like it contains common bank-statement memo clutter.
 */
export function hasBankMemoNoise(text) {
  const str = String(text ?? '').trim();
  if (!str) return false;
  return cleanBankDescription(str) !== str.replace(/\s+/g, ' ').trim();
}

function parseAmount(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { empty: true, valid: true, value: 0 };
  const extracted = extractNumericString(trimmed);
  if (!/^[+-]?\d+(\.\d+)?$/.test(extracted)) {
    return { empty: false, valid: false, value: NaN };
  }
  const value = Number(extracted);
  if (!Number.isFinite(value)) {
    return { empty: false, valid: false, value: NaN };
  }
  return { empty: false, valid: true, value };
}

function formatPlainAmount(num) {
  if (!Number.isFinite(num)) return '';
  const rounded = Object.is(num, -0) ? 0 : num;
  return rounded.toFixed(2);
}

/**
 * Merges separate Debit & Credit columns into a single signed Amount column.
 * - Debit becomes negative (-Math.abs(debit))
 * - Credit becomes positive (+Math.abs(credit))
 * - Handles accounting parens (250.00) and currency symbols safely
 * - Preserves row & logs warning if both columns contain non-zero values or invalid text
 */
export function mergeDebitCredit(
  inputHeaders = [],
  inputRows = [],
  { targetName = 'amount', keepOriginal = false } = {}
) {
  const cols = detectBookkeepingColumns(inputHeaders);
  const warnings = [];
  const changes = [];

  if (cols.debit === -1 || cols.credit === -1 || cols.debit === cols.credit) {
    warnings.push('Could not find both Debit and Credit columns to merge.');
    return {
      headers: [...inputHeaders],
      rows: inputRows.map((r) => [...r]),
      merged: false,
      warnings,
      changes,
    };
  }

  const nextHeaders = keepOriginal
    ? deduplicateHeaders([...inputHeaders, targetName])
    : deduplicateHeaders(
        inputHeaders
          .map((h, i) => {
            if (i === cols.debit) return targetName;
            if (i === cols.credit) return null;
            return h;
          })
          .filter((h) => h !== null)
      );

  const nextRows = inputRows.map((row, rowIdx) => {
    const debitRaw = row[cols.debit] ?? '';
    const creditRaw = row[cols.credit] ?? '';
    const d = parseAmount(debitRaw);
    const c = parseAmount(creditRaw);

    let signedStr = '';
    if (d.empty && c.empty) {
      signedStr = '';
    } else if (!d.valid || !c.valid) {
      warnings.push(
        `Row ${rowIdx + 1}: invalid Debit/Credit value ("${debitRaw}" / "${creditRaw}"); left Amount blank.`
      );
      signedStr = '';
    } else if (!d.empty && !c.empty && d.value !== 0 && c.value !== 0) {
      warnings.push(
        `Row ${rowIdx + 1}: both Debit (${debitRaw}) and Credit (${creditRaw}) are non-zero; left Amount blank for review.`
      );
      signedStr = '';
    } else if (!d.empty && d.value !== 0) {
      signedStr = formatPlainAmount(-Math.abs(d.value));
    } else if (!c.empty && c.value !== 0) {
      signedStr = formatPlainAmount(Math.abs(c.value));
    } else {
      signedStr = '0.00';
    }

    if (signedStr !== '') {
      const beforeStr = `D:${debitRaw || '—'} / C:${creditRaw || '—'}`;
      changes.push({
        row: rowIdx + 1,
        col: targetName,
        before: beforeStr,
        after: signedStr,
        reason: 'merge Debit/Credit',
      });
    }

    if (keepOriginal) {
      return [...row, signedStr];
    }

    const out = [];
    for (let i = 0; i < inputHeaders.length; i += 1) {
      if (i === cols.debit) out.push(signedStr);
      else if (i === cols.credit) continue;
      else out.push(row[i] ?? '');
    }
    return out;
  });

  return { headers: nextHeaders, rows: nextRows, merged: true, warnings, changes };
}

/**
 * Splits a single signed Amount column into positive Debit and Credit columns.
 * - Negative amount -> debit = abs(amount), credit = ''
 * - Positive amount -> debit = '', credit = amount
 * - Zero or empty -> debit = '', credit = ''
 */
export function splitSignedAmount(
  inputHeaders = [],
  inputRows = [],
  { debitName = 'debit', creditName = 'credit', keepOriginal = false } = {}
) {
  const cols = detectBookkeepingColumns(inputHeaders);
  const warnings = [];
  const changes = [];

  if (cols.amount === -1) {
    warnings.push('Could not find a signed Amount column to split.');
    return {
      headers: [...inputHeaders],
      rows: inputRows.map((r) => [...r]),
      split: false,
      warnings,
      changes,
    };
  }

  let nextHeaders;
  if (keepOriginal) {
    nextHeaders = deduplicateHeaders([...inputHeaders, debitName, creditName]);
  } else {
    nextHeaders = deduplicateHeaders([
      ...inputHeaders.slice(0, cols.amount),
      debitName,
      creditName,
      ...inputHeaders.slice(cols.amount + 1),
    ]);
  }

  const nextRows = inputRows.map((row, rowIdx) => {
    const raw = row[cols.amount] ?? '';
    const parsed = parseAmount(raw);
    let debitStr = '';
    let creditStr = '';

    if (parsed.empty) {
      debitStr = '';
      creditStr = '';
    } else if (!parsed.valid) {
      warnings.push(`Row ${rowIdx + 1}: invalid Amount "${raw}"; left Debit/Credit blank.`);
    } else if (parsed.value < 0) {
      debitStr = formatPlainAmount(Math.abs(parsed.value));
    } else if (parsed.value > 0) {
      creditStr = formatPlainAmount(parsed.value);
    }

    if (debitStr || creditStr) {
      changes.push({
        row: rowIdx + 1,
        col: `${debitName}/${creditName}`,
        before: String(raw),
        after: `D:${debitStr || '—'} / C:${creditStr || '—'}`,
        reason: 'split signed Amount',
      });
    }

    if (keepOriginal) {
      return [...row, debitStr, creditStr];
    }
    return [
      ...row.slice(0, cols.amount),
      debitStr,
      creditStr,
      ...row.slice(cols.amount + 1),
    ];
  });

  return { headers: nextHeaders, rows: nextRows, split: true, warnings, changes };
}

function formatExportDate(rawDate, dateMode = 'iso-mdy', dateFormat = 'iso') {
  const iso = normalizeDateString(String(rawDate ?? '').trim(), dateMode);
  if (dateFormat === 'mdy' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-');
    return `${m}/${d}/${y}`;
  }
  return iso;
}

function resolveSignedAmountForRow(row, cols) {
  if (cols.amount >= 0) {
    const parsed = parseAmount(row[cols.amount] ?? '');
    return parsed.empty || !parsed.valid ? '' : formatPlainAmount(parsed.value);
  }
  if (cols.debit >= 0 && cols.credit >= 0) {
    const d = parseAmount(row[cols.debit] ?? '');
    const c = parseAmount(row[cols.credit] ?? '');
    if (d.empty && c.empty) return '';
    if (!d.valid || !c.valid) return '';
    if (!d.empty && !c.empty && d.value !== 0 && c.value !== 0) return '';
    if (!d.empty && d.value !== 0) return formatPlainAmount(-Math.abs(d.value));
    if (!c.empty && c.value !== 0) return formatPlainAmount(Math.abs(c.value));
    return '0.00';
  }
  return '';
}

/**
 * Exports cleaned bookkeeping rows as QuickBooks-compatible 3-column CSV:
 * Date,Description,Amount
 */
export function exportQuickBooksCsv(
  headers = [],
  rows = [],
  {
    dateMode = 'iso-mdy',
    dateFormat = 'iso',
    cleanDescriptions = true,
    includeBom = true,
  } = {}
) {
  if (!headers.length) return '';
  const cols = detectBookkeepingColumns(headers);
  const descIdx = cols.description >= 0 ? cols.description : cols.payee;

  const outRows = rows.map((row) => {
    const dateVal = cols.date >= 0 ? formatExportDate(row[cols.date], dateMode, dateFormat) : '';
    const rawDesc = descIdx >= 0 ? String(row[descIdx] ?? '').trim() : '';
    const descVal = cleanDescriptions ? cleanBankDescription(rawDesc) : rawDesc;
    const amtVal = resolveSignedAmountForRow(row, cols);
    return [dateVal, descVal, amtVal];
  });

  return toCSV(['Date', 'Description', 'Amount'], outRows, {
    includeBom,
    excelSafeIds: false,
  });
}

/**
 * Exports cleaned bookkeeping rows as Xero-compatible 5-column bank CSV:
 * *Date,*Amount,Payee,Description,Reference
 */
export function exportXeroCsv(
  headers = [],
  rows = [],
  {
    dateMode = 'iso-mdy',
    dateFormat = 'iso',
    cleanDescriptions = true,
    includeBom = true,
  } = {}
) {
  if (!headers.length) return '';
  const cols = detectBookkeepingColumns(headers);

  const outRows = rows.map((row) => {
    const dateVal = cols.date >= 0 ? formatExportDate(row[cols.date], dateMode, dateFormat) : '';
    const amtVal = resolveSignedAmountForRow(row, cols);
    const payeeVal = cols.payee >= 0 ? String(row[cols.payee] ?? '').trim() : '';
    const rawDesc = cols.description >= 0 ? String(row[cols.description] ?? '').trim() : '';
    const descVal = cleanDescriptions ? cleanBankDescription(rawDesc) : rawDesc;
    const refVal = cols.reference >= 0 ? String(row[cols.reference] ?? '').trim() : '';
    return [dateVal, amtVal, payeeVal, descVal, refVal];
  });

  return toCSV(['*Date', '*Amount', 'Payee', 'Description', 'Reference'], outRows, {
    includeBom,
    excelSafeIds: false,
  });
}
