/**
 * TidyData v2.0 core parsing, cleaning, transformation, audit-log, and export engine.
 * Pure ES module — zero DOM dependencies, compatible with browsers and Node 18+.
 */

export const MAX_CHANGELOG_CELLS = 200;
export const MAX_CHANGELOG_DROPPED = 200;

export const DEFAULT_OPTIONS = Object.freeze({
  format: 'auto', // 'auto' | 'csv' | 'tsv' | 'json'
  delimiter: 'auto', // 'auto' | ',' | '\t' | ';'
  hasHeader: true,
  trimWhitespace: true,
  removeEmptyRows: true,
  deduplicate: true,
  dedupeKey: '', // '' = deduplicate across all columns
  headerStyle: 'keep', // 'keep' | 'snake_case' | 'camelCase' | 'Title Case'
  standardizeLineEndings: true, // strip BOM, normalize CRLF/CR, NBSP, smart quotes
  flattenJson: true,
  columnCase: 'keep', // 'keep' | 'lower' | 'upper' | 'title'
  columnCaseTarget: '', // '' = all columns, else exact normalized header name
  cleanNumbers: false, // safely strip currency symbols / thousands separators / (negatives)
  cleanNumbersTarget: '', // '' = all columns, else exact normalized header name
  normalizeAccountingNumbers: false, // v2 alias/explicit accounting negatives + currency cleaning
  normalizeDates: false, // false | 'off' | true ('iso-mdy') | 'iso-mdy' | 'iso-dmy'
  normalizeDatesTarget: '', // '' = all columns, else exact normalized header name
  includeBom: true, // v2: UTF-8 BOM on CSV export for Excel Vietnamese/accented/CJK support
  excelSafeIds: false, // v2: emit ="0901234567" for leading-zero IDs & 15+ digit integers in CSV
});

const MONTH_MAP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const CURRENCY_TOKEN = '(?:[$€£¥₹₫]|USD|EUR|GBP|CAD|AUD|JPY|VND|CHF|KRW)';

/**
 * Strips UTF-8 BOM, normalizes line endings, replaces non-breaking spaces,
 * and converts curly/smart quotes to plain ASCII quotes.
 */
export function normalizeText(text, { standardizeLineEndings = true } = {}) {
  if (typeof text !== 'string') return { text: '', changed: 0 };
  let out = text;
  let changed = 0;

  if (out.charCodeAt(0) === 0xfeff) {
    out = out.slice(1);
    changed += 1;
  }

  if (standardizeLineEndings) {
    const crlfNormalized = out.replace(/\r\n?/g, '\n');
    if (crlfNormalized !== out) {
      changed += 1;
      out = crlfNormalized;
    }

    const nbspNormalized = out.replace(/[\u00A0\u2007\u202F]/g, ' ');
    if (nbspNormalized !== out) {
      changed += 1;
      out = nbspNormalized;
    }

    const zeroWidthRemoved = out.replace(/[\u200B-\u200D\uFEFF]/g, '');
    if (zeroWidthRemoved !== out) {
      changed += 1;
      out = zeroWidthRemoved;
    }

    const quotesNormalized = out
      .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
      .replace(/[\u2018\u2019\u201A\u201B]/g, "'");
    if (quotesNormalized !== out) {
      changed += 1;
      out = quotesNormalized;
    }
  }

  return { text: out, changed };
}

function normalizeCellText(value) {
  let out = value;
  out = out.replace(/\r\n?/g, '\n');
  out = out.replace(/[\u00A0\u2007\u202F]/g, ' ');
  out = out.replace(/[\u200B-\u200D\uFEFF]/g, '');
  out = out
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'");
  return out;
}

/**
 * Auto-detects input format from raw text: 'empty' | 'json' | 'tsv' | 'csv'.
 */
export function detectFormat(rawText) {
  const cleaned = normalizeText(rawText, { standardizeLineEndings: false }).text.trim();
  if (!cleaned) return 'empty';

  const first = cleaned[0];
  if (first === '{' || first === '[') {
    return 'json';
  }

  const lines = cleaned.split(/\r\n?|\n/).filter((l) => l.trim().length > 0).slice(0, 5);
  const sample = lines.join('\n');
  const delimiter = detectDelimiter(sample);
  return delimiter === '\t' ? 'tsv' : 'csv';
}

/**
 * Heuristically detects delimiter outside of quoted fields (comma, tab, semicolon).
 */
export function detectDelimiter(text) {
  const candidates = [',', '\t', ';'];
  const lines = text.split(/\r\n?|\n/).filter((l) => l.trim().length > 0).slice(0, 8);
  if (lines.length === 0) return ',';

  let best = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = lines.map((line) => countUnquotedDelimiter(line, delim));
    const total = counts.reduce((a, b) => a + b, 0);
    if (total === 0) continue;

    const nonZero = counts.filter((c) => c > 0).length;
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    const consistency = max === min ? 1.25 : 1 / (1 + (max - min));
    const score = total * (nonZero / counts.length) * consistency;

    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }

  return best;
}

function countUnquotedDelimiter(line, delim) {
  let inQuotes = false;
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delim) {
      count += 1;
    }
  }
  return count;
}

/**
 * RFC 4180 CSV/TSV parser supporting BOM, quoted commas/newlines,
 * escaped quotes (""), CRLF/CR/LF, and whitespace around quoted fields.
 */
export function parseCSV(rawText, delimiter = ',') {
  if (typeof rawText !== 'string') return [];

  let text = rawText;
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  text = text.replace(/\r\n?/g, '\n');

  if (text.length === 0) return [];

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let fieldStartedQuoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          let lookahead = i + 1;
          while (
            lookahead < text.length &&
            (text[lookahead] === ' ' || (delimiter !== '\t' && text[lookahead] === '\t'))
          ) {
            lookahead += 1;
          }
          if (
            lookahead === text.length ||
            text[lookahead] === delimiter ||
            text[lookahead] === '\n'
          ) {
            i = lookahead - 1;
          }
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (
      ch === '"' &&
      (field.length === 0 ||
        (delimiter !== '\t' && /^[ \t]+$/.test(field)) ||
        (delimiter === '\t' && /^ +$/.test(field)))
    ) {
      field = '';
      inQuotes = true;
      fieldStartedQuoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStartedQuoted = false;
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      fieldStartedQuoted = false;
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || fieldStartedQuoted || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/**
 * Recursively flattens a nested plain object into dot-notation keys.
 */
export function flattenObject(obj, prefix = '', separator = '.') {
  const result = {};
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) result[prefix] = obj;
    return result;
  }

  const keys = Object.keys(obj);
  if (keys.length === 0) {
    if (prefix) result[prefix] = '';
    return result;
  }

  for (const key of keys) {
    const fullKey = prefix ? `${prefix}${separator}${key}` : key;
    const value = obj[key];

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenObject(value, fullKey, separator));
    } else if (Array.isArray(value)) {
      const hasComplexItem = value.some((item) => item !== null && typeof item === 'object');
      if (hasComplexItem) {
        result[fullKey] = JSON.stringify(value);
      } else {
        result[fullKey] = value
          .map((v) => (v === null || v === undefined ? '' : String(v)))
          .join('; ');
      }
    } else {
      result[fullKey] = value;
    }
  }

  return result;
}

function stringifyJsonValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/**
 * Parses JSON text into { headers, rows } (2D array of string cell values).
 */
export function parseJSON(rawText, { flatten = true } = {}) {
  let text = typeof rawText === 'string' ? rawText : '';
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const trimmed = text.trim();

  if (!trimmed) {
    return { headers: [], rows: [] };
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }

  let items;
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed !== null && typeof parsed === 'object') {
    items = [parsed];
  } else {
    return { headers: ['value'], rows: [[stringifyJsonValue(parsed)]] };
  }

  if (items.length === 0) {
    return { headers: [], rows: [] };
  }

  if (items.every((item) => Array.isArray(item))) {
    const maxCols = items.reduce((m, r) => Math.max(m, r.length), 0);
    const headers = items[0].map((h, idx) => {
      const s = stringifyJsonValue(h).trim();
      return s || `column_${idx + 1}`;
    });
    while (headers.length < maxCols) {
      headers.push(`column_${headers.length + 1}`);
    }
    const rows = items.slice(1).map((r) => {
      const out = [];
      for (let i = 0; i < maxCols; i += 1) {
        out.push(stringifyJsonValue(r[i]));
      }
      return out;
    });
    return { headers, rows };
  }

  if (items.every((item) => item === null || typeof item !== 'object')) {
    return {
      headers: ['value'],
      rows: items.map((item) => [stringifyJsonValue(item)]),
    };
  }

  const headerSet = new Set();
  const normalizedObjects = items.map((item) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      headerSet.add('value');
      return { value: stringifyJsonValue(item) };
    }
    const record = flatten ? flattenObject(item) : item;
    for (const key of Object.keys(record)) {
      headerSet.add(key);
    }
    return record;
  });

  const headers = Array.from(headerSet);
  const rows = normalizedObjects.map((record) =>
    headers.map((h) => stringifyJsonValue(record[h]))
  );

  return { headers, rows };
}

function splitHeaderWords(header) {
  return String(header ?? '')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Normalizes a single header according to the chosen style.
 */
export function normalizeHeader(header, style = 'keep') {
  const cleaned = String(header ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (style === 'keep' || !cleaned) return cleaned;

  if (style === 'snake_case') {
    const words = splitHeaderWords(cleaned);
    return words.length ? words.map((w) => w.toLowerCase()).join('_') : cleaned.toLowerCase();
  }

  if (style === 'camelCase') {
    const words = splitHeaderWords(cleaned);
    if (!words.length) return cleaned;
    return words
      .map((w, idx) => {
        const lower = w.toLowerCase();
        return idx === 0 ? lower : lower[0].toUpperCase() + lower.slice(1);
      })
      .join('');
  }

  if (style === 'Title Case') {
    const words = splitHeaderWords(cleaned);
    return words.length
      ? words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ')
      : cleaned;
  }

  return cleaned;
}

/**
 * Ensures every header is non-empty and unique (e.g., name, name_2).
 */
export function deduplicateHeaders(headers) {
  const seen = new Map();
  return headers.map((raw, idx) => {
    const base = raw && raw.length > 0 ? raw : `column_${idx + 1}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function toTitleCase(value) {
  return value.replace(/\S+/g, (word) => {
    if (!word) return word;
    return word[0].toUpperCase() + word.slice(1).toLowerCase();
  });
}

/**
 * Detects pure accounting negative values such as "(1,250.00)" or "($250)".
 * Returns false for prose like "pending (250)" or "ref (12)".
 */
export function isAccountingNegative(value) {
  const trimmed = String(value ?? '').trim();
  if (!/^\([^()]+\)$/.test(trimmed)) return false;
  const inner = trimmed.slice(1, -1).trim();
  const re = new RegExp(
    `^${CURRENCY_TOKEN}?\\s*(?:\\d{1,3}(?:,\\d{3})+|\\d+)(\\.\\d+)?\\s*${CURRENCY_TOKEN}?$`,
    'i'
  );
  return re.test(inner);
}

/**
 * Safely strips currency symbols ($, €, £, ¥, ₹, ₫, ISO codes), thousands separators,
 * and accounting parentheses from pure numeric/currency cells.
 * Never coerces prose such as "pending (250)" or "123 Main St".
 */
export function extractNumericString(value) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return trimmed;

  const isParenNegative = /^\([^()]+\)$/.test(trimmed);
  const inner = isParenNegative ? trimmed.slice(1, -1).trim() : trimmed;

  const re = new RegExp(
    `^([+-])?\\s*${CURRENCY_TOKEN}?\\s*([+-])?\\s*(\\d{1,3}(?:,\\d{3})+|\\d+)(\\.\\d+)?\\s*${CURRENCY_TOKEN}?$`,
    'i'
  );
  const match = inner.match(re);
  if (!match) return value;

  if (match[1] && match[2]) return value;
  if (isParenNegative && (match[1] || match[2])) return value;

  const sign = isParenNegative ? '-' : match[1] || match[2] || '';
  const intPart = match[3].replace(/,/g, '');
  const decPart = match[4] || '';

  return `${sign}${intPart}${decPart}`;
}

/**
 * Detects values that Excel silently mangles when opened as plain CSV:
 * - Leading-zero digit strings of length >= 2 (e.g. "0901234567", "00501", "0123")
 * - Long digit-only IDs of 15+ digits (e.g. "12345678901234567" -> scientific notation)
 */
export function isExcelSafeId(value) {
  const str = String(value ?? '').trim();
  if (!str) return false;
  if (/^0\d+$/.test(str)) return true; // leading zeros (not single "0")
  if (/^\d{15,}$/.test(str)) return true; // 15+ digit integers lose precision in Excel
  return false;
}

/**
 * Resolves normalizeDates option into 'off' | 'iso-mdy' | 'iso-dmy'.
 */
export function resolveDateMode(option) {
  if (option === true || option === 'iso-mdy') return 'iso-mdy';
  if (option === 'iso-dmy') return 'iso-dmy';
  return 'off';
}

/**
 * Safely normalizes common date formats to ISO YYYY-MM-DD.
 * Mode:
 * - 'iso-mdy' (default): slash/dash numeric dates interpreted as MM/DD/YYYY
 * - 'iso-dmy': slash/dash numeric dates interpreted as DD/MM/YYYY
 * Leaves invalid/impossible dates and prose untouched.
 */
export function normalizeDateString(value, mode = 'iso-mdy') {
  const resolved = resolveDateMode(mode);
  if (resolved === 'off') return value;

  const trimmed = String(value ?? '').trim();
  if (!trimmed) return trimmed;

  const pad = (n) => String(n).padStart(2, '0');
  const isValidDate = (y, m, d) => {
    if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  };

  // Unambiguous YYYY-MM-DD or YYYY/MM/DD
  let m = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return isValidDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : value;
  }

  // Numeric slash/dash dates: DD/MM/YYYY or MM/DD/YYYY depending on mode
  m = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    const [mo, d] = resolved === 'iso-dmy' ? [b, a] : [a, b];
    return isValidDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : value;
  }

  // Unambiguous Month DD, YYYY
  m = trimmed.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const mo = MONTH_MAP[m[1].toLowerCase()];
    const d = Number(m[2]);
    const y = Number(m[3]);
    if (mo && isValidDate(y, mo, d)) return `${y}-${pad(mo)}-${pad(d)}`;
  }

  // Unambiguous DD-Mon-YYYY or DD Mon YYYY
  m = trimmed.match(/^(\d{1,2})[-\s]+([A-Za-z]+)[-\s,]+(\d{4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTH_MAP[m[2].toLowerCase()];
    const y = Number(m[3]);
    if (mo && isValidDate(y, mo, d)) return `${y}-${pad(mo)}-${pad(d)}`;
  }

  return value;
}

/**
 * Cleans a raw CSV/TSV/JSON string using the provided options.
 * Returns structured dataset, live stats, and structured cell-level changeLog.
 */
export function cleanDataset(rawInput, userOptions = {}) {
  const options = { ...DEFAULT_OPTIONS, ...userOptions };
  const inputText = typeof rawInput === 'string' ? rawInput : '';
  const warnings = [];
  const changeCells = [];
  const droppedRows = [];
  let totalCellChanges = 0;

  const recordCellChange = (row, col, before, after, reasons) => {
    totalCellChanges += 1;
    if (changeCells.length < MAX_CHANGELOG_CELLS) {
      changeCells.push({
        row,
        col,
        before,
        after,
        reason: reasons.length ? reasons.join(', ') : 'cleaned',
      });
    }
  };

  const recordDroppedRow = (row, type, reason, preview) => {
    if (droppedRows.length < MAX_CHANGELOG_DROPPED) {
      droppedRows.push({ row, type, reason, preview });
    }
  };

  if (!inputText.trim()) {
    return {
      headers: [],
      rawHeaders: [],
      rows: [],
      detectedFormat: 'empty',
      delimiter: ',',
      warnings,
      stats: {
        rowsBefore: 0,
        rowsAfter: 0,
        duplicatesRemoved: 0,
        emptyRowsRemoved: 0,
        cellsCleaned: 0,
        columnsCount: 0,
        inputBytes: 0,
      },
      changeLog: {
        totalCellChanges: 0,
        truncated: false,
        cells: [],
        droppedRows: [],
      },
    };
  }

  const inputBytes =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(inputText).length
      : inputText.length;

  const detectedFormat =
    options.format && options.format !== 'auto'
      ? options.format
      : detectFormat(inputText);

  let rawHeaders = [];
  let dataRows = [];
  let usedDelimiter = ',';

  if (detectedFormat === 'json') {
    let jsonText = inputText;
    if (jsonText.charCodeAt(0) === 0xfeff) {
      jsonText = jsonText.slice(1);
      recordCellChange(0, '(file)', '\\uFEFF BOM', '(stripped)', ['strip BOM']);
    }
    if (options.standardizeLineEndings) {
      jsonText = jsonText.replace(/\r\n?/g, '\n');
    }
    const parsed = parseJSON(jsonText, { flatten: options.flattenJson });
    rawHeaders = parsed.headers;
    dataRows = parsed.rows;
  } else {
    let csvText = inputText;
    if (csvText.charCodeAt(0) === 0xfeff) {
      csvText = csvText.slice(1);
      recordCellChange(0, '(file)', '\\uFEFF BOM', '(stripped)', ['strip BOM']);
    }
    if (options.standardizeLineEndings) {
      csvText = csvText.replace(/\r\n?/g, '\n');
    }
    usedDelimiter =
      options.delimiter && options.delimiter !== 'auto'
        ? options.delimiter
        : detectedFormat === 'tsv'
          ? '\t'
          : detectDelimiter(csvText);

    const matrix = parseCSV(csvText, usedDelimiter);
    if (matrix.length === 0) {
      rawHeaders = [];
      dataRows = [];
    } else if (options.hasHeader) {
      rawHeaders = matrix[0];
      dataRows = matrix.slice(1);
    } else {
      const colCount = matrix.reduce((m, r) => Math.max(m, r.length), 0);
      rawHeaders = Array.from({ length: colCount }, (_, i) => `column_${i + 1}`);
      dataRows = matrix;
    }
  }

  const maxCols = Math.max(
    rawHeaders.length,
    dataRows.reduce((m, r) => Math.max(m, r.length), 0)
  );
  const paddedRawHeaders = Array.from({ length: maxCols }, (_, i) =>
    rawHeaders[i] !== undefined ? String(rawHeaders[i]) : `column_${i + 1}`
  );

  // Normalize headers
  const normalizedHeaders = paddedRawHeaders.map((h) => {
    const next = normalizeHeader(h, options.headerStyle);
    if (next !== h) {
      recordCellChange(0, h.trim() || '(header)', h, next, ['header normalize']);
    }
    return next;
  });
  const headers = deduplicateHeaders(normalizedHeaders);

  const rowsBefore = dataRows.length;
  const doNumbers = Boolean(options.cleanNumbers || options.normalizeAccountingNumbers);
  const dateMode = resolveDateMode(options.normalizeDates);

  let emptyRowsRemoved = 0;
  let duplicatesRemoved = 0;

  const cleanedEntries = [];
  for (let rowIdx = 0; rowIdx < dataRows.length; rowIdx += 1) {
    const rawRow = dataRows[rowIdx];
    const sourceRowNum = rowIdx + 1;
    const row = Array.from({ length: maxCols }, (_, i) =>
      rawRow[i] !== undefined && rawRow[i] !== null ? String(rawRow[i]) : ''
    );

    const processedRow = row.map((original, colIdx) => {
      let val = original;
      const colName = headers[colIdx];
      const reasons = [];

      if (options.standardizeLineEndings) {
        const next = normalizeCellText(val);
        if (next !== val) {
          reasons.push('encoding / quotes');
          val = next;
        }
      }

      if (options.trimWhitespace) {
        const next = val
          .split('\n')
          .map((line) => line.replace(/[ \t]+/g, ' ').trim())
          .join('\n')
          .trim();
        if (next !== val) {
          reasons.push('whitespace');
          val = next;
        }
      }

      if (
        doNumbers &&
        (!options.cleanNumbersTarget || options.cleanNumbersTarget === colName)
      ) {
        const next = extractNumericString(val);
        if (next !== val) {
          reasons.push(isAccountingNegative(val) ? 'accounting neg' : 'currency / number');
          val = next;
        }
      }

      if (
        dateMode !== 'off' &&
        (!options.normalizeDatesTarget || options.normalizeDatesTarget === colName)
      ) {
        const next = normalizeDateString(val, dateMode);
        if (next !== val) {
          reasons.push('ISO date');
          val = next;
        }
      }

      if (
        options.columnCase &&
        options.columnCase !== 'keep' &&
        (!options.columnCaseTarget || options.columnCaseTarget === colName)
      ) {
        let next = val;
        if (options.columnCase === 'lower') next = val.toLowerCase();
        else if (options.columnCase === 'upper') next = val.toUpperCase();
        else if (options.columnCase === 'title') next = toTitleCase(val);
        if (next !== val) {
          reasons.push(`case: ${options.columnCase}`);
          val = next;
        }
      }

      if (val !== original) {
        recordCellChange(sourceRowNum, colName, original, val, reasons);
      }
      return val;
    });

    const isEmpty = processedRow.every((cell) => cell.trim() === '');
    if (options.removeEmptyRows && isEmpty) {
      emptyRowsRemoved += 1;
      recordDroppedRow(sourceRowNum, 'empty', 'All cells blank', '(empty row)');
      continue;
    }

    cleanedEntries.push({ sourceRowNum, row: processedRow });
  }

  let finalRows = cleanedEntries.map((e) => e.row);
  if (options.deduplicate && cleanedEntries.length > 0) {
    const keyIndex = options.dedupeKey ? headers.indexOf(options.dedupeKey) : -1;
    if (options.dedupeKey && keyIndex === -1) {
      warnings.push(
        `Deduplication key column "${options.dedupeKey}" was not found; skipped dedupe by key.`
      );
    } else {
      const seen = new Map();
      finalRows = [];
      for (const entry of cleanedEntries) {
        const signature =
          keyIndex >= 0 ? entry.row[keyIndex] : JSON.stringify(entry.row);
        if (seen.has(signature)) {
          duplicatesRemoved += 1;
          const firstRowNum = seen.get(signature);
          const preview = entry.row
            .filter((c) => c !== '')
            .slice(0, 3)
            .join(' · ')
            .slice(0, 72);
          recordDroppedRow(
            entry.sourceRowNum,
            'duplicate',
            keyIndex >= 0
              ? `Duplicate ${options.dedupeKey} (matches row ${firstRowNum})`
              : `Exact duplicate of row ${firstRowNum}`,
            preview
          );
        } else {
          seen.set(signature, entry.sourceRowNum);
          finalRows.push(entry.row);
        }
      }
    }
  }

  return {
    headers,
    rawHeaders: paddedRawHeaders,
    rows: finalRows,
    detectedFormat,
    delimiter: usedDelimiter,
    warnings,
    stats: {
      rowsBefore,
      rowsAfter: finalRows.length,
      duplicatesRemoved,
      emptyRowsRemoved,
      cellsCleaned: totalCellChanges,
      columnsCount: headers.length,
      inputBytes,
    },
    changeLog: {
      totalCellChanges,
      truncated: totalCellChanges > MAX_CHANGELOG_CELLS,
      cells: changeCells,
      droppedRows,
    },
  };
}

function escapeDelimitedField(value, delimiter, excelSafeIds = false) {
  const str = value === null || value === undefined ? '' : String(value);
  if (excelSafeIds && delimiter === ',' && isExcelSafeId(str)) {
    return `="${str}"`;
  }
  const needsQuote =
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');
  if (!needsQuote) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Exports cleaned data as RFC 4180 CSV.
 * Optional v2 flags:
 * - includeBom: prepend UTF-8 BOM (\uFEFF) so Excel preserves Vietnamese/accented/CJK text
 * - excelSafeIds: emit ="0901234567" for leading-zero IDs & 15+ digit integers
 */
export function toCSV(
  headers,
  rows,
  { delimiter = ',', includeBom = false, excelSafeIds = false } = {}
) {
  if (!headers.length && !rows.length) return '';
  const lines = [
    headers.map((h) => escapeDelimitedField(h, delimiter, false)).join(delimiter),
  ];
  for (const row of rows) {
    lines.push(
      headers
        .map((_, i) => escapeDelimitedField(row[i] ?? '', delimiter, excelSafeIds))
        .join(delimiter)
    );
  }
  const body = lines.join('\n');
  return includeBom ? `\uFEFF${body}` : body;
}

/**
 * Exports cleaned data as TSV (tab-separated values).
 */
export function toTSV(headers, rows) {
  return toCSV(headers, rows, { delimiter: '\t', includeBom: false, excelSafeIds: false });
}

/**
 * Exports cleaned data as a JSON array of objects.
 */
export function toJSON(headers, rows, { pretty = true } = {}) {
  const objects = rows.map((row) => {
    const obj = {};
    headers.forEach((header, idx) => {
      obj[header] = row[idx] ?? '';
    });
    return obj;
  });
  return JSON.stringify(objects, null, pretty ? 2 : 0);
}

function escapeMarkdownCell(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n/g, '<br>')
    .replace(/\|/g, '\\|');
}

/**
 * Exports cleaned data as a GitHub-Flavored Markdown table.
 */
export function toMarkdownTable(headers, rows) {
  if (!headers.length) return '';
  const headerLine = `| ${headers.map(escapeMarkdownCell).join(' | ')} |`;
  const dividerLine = `| ${headers.map(() => '---').join(' | ')} |`;
  const bodyLines = rows.map(
    (row) => `| ${headers.map((_, i) => escapeMarkdownCell(row[i] ?? '')).join(' | ')} |`
  );
  return [headerLine, dividerLine, ...bodyLines].join('\n');
}

/**
 * Sanitizes a SQL identifier (table or column name) to prevent SQL injection.
 */
export function sanitizeSQLIdentifier(name, fallback = 'cleaned_data') {
  const cleaned = String(name ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

/**
 * Escapes a value as a SQL literal.
 */
export function escapeSQLValue(value) {
  if (value === null || value === undefined) return 'NULL';
  const str = String(value);
  if (str === '') return 'NULL';
  const safe = str.replace(/\0/g, '').replace(/'/g, "''");
  return `'${safe}'`;
}

/**
 * Exports cleaned data as safe SQL INSERT statements.
 */
export function toSQLInserts(headers, rows, { tableName = 'cleaned_data' } = {}) {
  if (!headers.length) return '';
  const safeTable = sanitizeSQLIdentifier(tableName, 'cleaned_data');
  const safeCols = deduplicateHeaders(
    headers.map((h, idx) => sanitizeSQLIdentifier(h, `column_${idx + 1}`))
  );

  if (rows.length === 0) {
    return `-- No rows to insert into ${safeTable}`;
  }

  const colList = safeCols.join(', ');
  return rows
    .map((row) => {
      const vals = safeCols.map((_, idx) => escapeSQLValue(row[idx])).join(', ');
      return `INSERT INTO ${safeTable} (${colList}) VALUES (${vals});`;
    })
    .join('\n');
}

/**
 * Convenience dispatcher to format a cleaned dataset into any supported output format.
 */
export function formatOutput(dataset, outputFormat = 'csv', options = {}) {
  const headers = dataset?.headers ?? [];
  const rows = dataset?.rows ?? [];

  switch (outputFormat) {
    case 'json':
      return toJSON(headers, rows, { pretty: options.jsonPretty !== false });
    case 'tsv':
      return toTSV(headers, rows);
    case 'markdown':
      return toMarkdownTable(headers, rows);
    case 'sql':
      return toSQLInserts(headers, rows, {
        tableName: options.sqlTableName || 'cleaned_data',
      });
    case 'csv':
    default:
      return toCSV(headers, rows, {
        includeBom: Boolean(options.includeBom),
        excelSafeIds: Boolean(options.excelSafeIds),
      });
  }
}
