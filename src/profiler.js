/**
 * TidyData v2.0 Column Schema & Data Health Profiler.
 * Pure ES module — zero DOM dependencies, compatible with browsers and Node 18+.
 */
import {
  extractNumericString,
  isAccountingNegative,
  isExcelSafeId,
  normalizeDateString,
} from './cleaner.js';

const EMAIL_VALID_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[\d][\d\s().-]{5,18}\d$/;
const BOOL_SET = new Set(['true', 'false', 'yes', 'no']);

function isValidEmailCandidate(value) {
  return EMAIL_VALID_RE.test(value);
}

function isLooksLikeInvalidEmail(value, isEmailColumn) {
  if (!value) return false;
  if (value.includes('@') && !isValidEmailCandidate(value)) return true;
  if (isEmailColumn && !isValidEmailCandidate(value)) return true;
  return false;
}

function isPhoneValue(value, isPhoneColumn) {
  if (isValidEmailCandidate(value)) return false;
  const digits = value.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return false;
  if (isPhoneColumn && /^\+?[\d\s().-]+$/.test(value)) return true;
  if (PHONE_RE.test(value) && (/[+()-]/.test(value) || /^0\d{6,14}$/.test(digits))) {
    return true;
  }
  return false;
}

function isDateValue(value) {
  // Only classify strings matching clear date shapes (never plain numbers)
  if (!/[-/\s,]/.test(value)) return false;
  if (normalizeDateString(value, 'iso-mdy') !== value) return true;
  if (normalizeDateString(value, 'iso-dmy') !== value) return true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && normalizeDateString(value, 'iso-mdy') === value) {
    // Valid already-ISO date
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  return false;
}

function isNumericValue(value) {
  if (/^0\d+$/.test(value)) return false; // leading-zero ID/phone
  if (/^\d{15,}$/.test(value)) return false; // long integer ID
  const extracted = extractNumericString(value);
  return /^[+-]?\d+(\.\d+)?$/.test(extracted);
}

function classifyCell(raw, { isEmailColumn, isPhoneColumn }) {
  const val = raw.trim();
  if (!val) return 'empty';
  if (BOOL_SET.has(val.toLowerCase())) return 'boolean';
  if (isValidEmailCandidate(val)) return 'email';
  if (isDateValue(val)) return 'date';
  if (isPhoneValue(val, isPhoneColumn)) return 'phone';
  if (isNumericValue(val)) return 'number';
  if (isLooksLikeInvalidEmail(val, isEmailColumn)) return 'string';
  return 'string';
}

function truncateSample(val, max = 30) {
  const singleLine = val.replace(/\s+/g, ' ').trim();
  return singleLine.length > max ? `${singleLine.slice(0, max - 1)}…` : singleLine;
}

/**
 * Profiles every column in a dataset and computes an overall data health summary.
 */
export function profileDataset(headers = [], rows = []) {
  const totalRows = rows.length;
  const totalColumns = headers.length;
  let totalEmptyCells = 0;
  let totalIssues = 0;
  let columnsWithIssues = 0;
  let leadingZeroTotal = 0;
  let longIdTotal = 0;
  let accountingNegTotal = 0;
  let invalidEmailTotal = 0;

  const columns = headers.map((name, colIdx) => {
    const lowerName = String(name ?? '').toLowerCase();
    const isEmailColumn = /email|e-mail|e_mail/.test(lowerName);
    const isPhoneColumn = /phone|mobile|tel|whatsapp|cell/.test(lowerName);

    let nonEmpty = 0;
    let emptyCount = 0;
    let leadingZeroCount = 0;
    let longIdCount = 0;
    let accountingNegCount = 0;
    let invalidEmailCount = 0;
    let minLen = Infinity;
    let maxLen = 0;

    const unique = new Set();
    const sampleSet = new Set();
    const typeCounts = new Map();

    for (const row of rows) {
      const raw = row[colIdx] !== undefined && row[colIdx] !== null ? String(row[colIdx]) : '';
      const trimmed = raw.trim();

      if (!trimmed) {
        emptyCount += 1;
        totalEmptyCells += 1;
        continue;
      }

      nonEmpty += 1;
      unique.add(trimmed);
      if (sampleSet.size < 2) sampleSet.add(truncateSample(trimmed));

      const len = trimmed.length;
      if (len < minLen) minLen = len;
      if (len > maxLen) maxLen = len;

      if (/^0\d+$/.test(trimmed)) leadingZeroCount += 1;
      if (/^\d{15,}$/.test(trimmed)) longIdCount += 1;
      if (isAccountingNegative(trimmed)) accountingNegCount += 1;
      if (isLooksLikeInvalidEmail(trimmed, isEmailColumn)) invalidEmailCount += 1;

      const t = classifyCell(trimmed, { isEmailColumn, isPhoneColumn });
      typeCounts.set(t, (typeCounts.get(t) || 0) + 1);
    }

    const uniqueCount = unique.size;
    const duplicateCount = Math.max(0, nonEmpty - uniqueCount);
    const emptyPct = totalRows > 0 ? Math.round((emptyCount / totalRows) * 100) : 0;

    let detectedType = 'empty';
    if (nonEmpty > 0) {
      const sorted = Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]);
      const [topType, topCount] = sorted[0];
      detectedType = topCount / nonEmpty >= 0.75 || sorted.length === 1 ? topType : 'mixed';
    }

    const issues = [];
    if (leadingZeroCount > 0) {
      issues.push({
        code: 'leading_zero',
        label: `${leadingZeroCount} leading-zero`,
        count: leadingZeroCount,
        severity: 'warn',
        hint: 'Enable Excel-safe IDs for CSV export so Excel keeps leading zeros.',
      });
    }
    if (longIdCount > 0) {
      issues.push({
        code: 'long_id',
        label: `${longIdCount} long ID (15+d)`,
        count: longIdCount,
        severity: 'warn',
        hint: 'Enable Excel-safe IDs to avoid 1.23E+17 scientific notation in Excel.',
      });
    }
    if (accountingNegCount > 0) {
      issues.push({
        code: 'accounting_neg',
        label: `${accountingNegCount} accounting neg`,
        count: accountingNegCount,
        severity: 'info',
        hint: 'Enable Accounting & currency cleaning to convert (1,250.00) → -1250.00.',
      });
    }
    if (invalidEmailCount > 0) {
      issues.push({
        code: 'invalid_email',
        label: `${invalidEmailCount} invalid email`,
        count: invalidEmailCount,
        severity: 'danger',
        hint: 'Review malformed email entries before importing into a CRM.',
      });
    }
    if (detectedType === 'mixed') {
      issues.push({
        code: 'mixed_types',
        label: 'mixed types',
        count: 1,
        severity: 'warn',
        hint: 'Column mixes multiple data types (e.g., numbers and prose).',
      });
    }

    leadingZeroTotal += leadingZeroCount;
    longIdTotal += longIdCount;
    accountingNegTotal += accountingNegCount;
    invalidEmailTotal += invalidEmailCount;

    if (issues.length > 0) {
      columnsWithIssues += 1;
      totalIssues += issues.length;
    }

    return {
      name,
      index: colIdx,
      detectedType,
      nonEmpty,
      emptyCount,
      emptyPct,
      uniqueCount,
      duplicateCount,
      leadingZeroCount,
      longIdCount,
      accountingNegCount,
      invalidEmailCount,
      minLen: nonEmpty > 0 ? minLen : 0,
      maxLen: nonEmpty > 0 ? maxLen : 0,
      samples: Array.from(sampleSet),
      issues,
      excelSensitiveCount: rows.reduce((acc, r) => {
        const v = r[colIdx] ?? '';
        return acc + (isExcelSafeId(v) ? 1 : 0);
      }, 0),
    };
  });

  return {
    columns,
    summary: {
      totalRows,
      totalColumns,
      totalCells: totalRows * totalColumns,
      totalEmptyCells,
      totalIssues,
      columnsWithIssues,
      leadingZeroTotal,
      longIdTotal,
      accountingNegTotal,
      invalidEmailTotal,
    },
  };
}
