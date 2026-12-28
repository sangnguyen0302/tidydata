/**
 * TidyData v2.0 Chainable Transform Pipeline & PII Masking Engine.
 * Pure ES module — zero DOM dependencies, compatible with browsers and Node 18+.
 */
import { deduplicateHeaders } from './cleaner.js';

export const FREE_PIPELINE_LIMIT = 2;
export const MAX_PIPELINE_CHANGES = 200;

export const PIPELINE_RULE_META = Object.freeze({
  replace: { label: 'Find & Replace', proOnly: false },
  rename: { label: 'Rename Column', proOnly: false },
  drop: { label: 'Drop Column(s)', proOnly: false },
  keep: { label: 'Keep / Reorder Columns', proOnly: false },
  fillDown: { label: 'Fill Down Blanks', proOnly: false },
  split: { label: 'Split Column', proOnly: false },
  merge: { label: 'Merge Columns', proOnly: false },
  filter: { label: 'Filter Rows', proOnly: false },
  maskPii: { label: 'Mask PII (Email/Phone/Card)', proOnly: true },
});

const EMAIL_FIND_RE = /\b([A-Za-z0-9._%+-]+)@([A-Za-z0-9-]+)((?:\.[A-Za-z0-9-]+)+)\b/g;
// Card-like sequences (13-19 digits separated by optional single spaces or dashes)
const CARD_FIND_RE = /\b(?:\d[ -]?){12,18}\d\b/g;
// Phone-like sequences (international or local leading-zero phones, 7-15 digits)
const PHONE_FIND_RE = /(?<![A-Za-z0-9])(\+?\d[\d\s().-]{6,17}\d)(?![A-Za-z0-9])/g;

function maskEmailToken(local, domain, tld) {
  const mLocal = `${local.slice(0, 1)}***`;
  const mDomain = `${domain.slice(0, 1)}***`;
  return `${mLocal}@${mDomain}${tld}`;
}

function maskCardToken(token) {
  const digits = token.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return token;
  const last4 = digits.slice(-4);
  if (token.includes('-')) return `****-****-****-${last4}`;
  if (token.includes(' ')) return `**** **** **** ${last4}`;
  return `${'*'.repeat(digits.length - 4)}${last4}`;
}

function maskPhoneToken(token) {
  // Skip already-masked tokens or ISO dates like 2026-12-28
  if (token.includes('*')) return token;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(token)) return token;
  if (/^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(token)) return token;
  // Skip pure long IDs (16+ digits with no separators — handled as card/ID)
  const digits = token.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return token;
  // Avoid masking plain numeric amounts/small integers without phone shape
  if (!/[+() -]/.test(token) && !/^0\d{7,}$/.test(digits)) return token;
  const last4 = digits.slice(-4);
  return `***-***-${last4}`;
}

/**
 * Masks emails, card-like digit sequences, and phone numbers inside free text.
 */
export function maskPiiText(
  value,
  { maskEmails = true, maskPhones = true, maskCards = true } = {}
) {
  let out = String(value ?? '');
  if (!out) return out;

  if (maskEmails) {
    out = out.replace(EMAIL_FIND_RE, (_, local, domain, tld) =>
      maskEmailToken(local, domain, tld)
    );
  }

  if (maskCards) {
    out = out.replace(CARD_FIND_RE, (match) => {
      // Avoid touching ISO dates or numbers with decimals
      if (/^\d{4}-\d{2}-\d{2}$/.test(match)) return match;
      return maskCardToken(match);
    });
  }

  if (maskPhones) {
    out = out.replace(PHONE_FIND_RE, (match) => maskPhoneToken(match));
  }

  return out;
}

function safeCompileRegex(pattern, flags = '') {
  try {
    return { regex: new RegExp(pattern, flags), error: null };
  } catch (err) {
    return { regex: null, error: err instanceof Error ? err.message : String(err) };
  }
}

function toColumnList(rule) {
  if (Array.isArray(rule.columns)) {
    return rule.columns.map((c) => String(c).trim()).filter(Boolean);
  }
  if (typeof rule.columns === 'string') {
    return rule.columns
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
  }
  if (rule.column) return [String(rule.column).trim()].filter(Boolean);
  return [];
}

/**
 * Applies a chain of transform rules immutably to { headers, rows }.
 * Safely guards invalid regexes without throwing.
 */
export function applyPipeline(
  inputHeaders = [],
  inputRows = [],
  rules = [],
  { allowPro = true } = {}
) {
  let headers = [...inputHeaders];
  let rows = inputRows.map((r) => [...r]);
  const warnings = [];
  const cellChanges = [];
  let totalCellChanges = 0;
  let appliedCount = 0;
  let rowsRemoved = 0;

  const recordChange = (row, col, before, after, reason) => {
    totalCellChanges += 1;
    if (cellChanges.length < MAX_PIPELINE_CHANGES) {
      cellChanges.push({ row, col, before, after, reason });
    }
  };

  if (!Array.isArray(rules) || rules.length === 0 || headers.length === 0) {
    return {
      headers,
      rows,
      warnings,
      appliedCount: 0,
      rowsRemoved: 0,
      totalCellChanges: 0,
      cellChanges,
    };
  }

  for (let rIdx = 0; rIdx < rules.length; rIdx += 1) {
    const rule = rules[rIdx];
    if (!rule || rule.enabled === false) continue;

    if (!allowPro && appliedCount >= FREE_PIPELINE_LIMIT) {
      warnings.push(
        `Free tier applies up to ${FREE_PIPELINE_LIMIT} pipeline rules. Upgrade to Pro to run rule #${rIdx + 1} (${rule.type}).`
      );
      break;
    }

    if (!allowPro && rule.type === 'maskPii') {
      warnings.push('PII masking requires TidyData Pro. Skipped maskPii rule.');
      continue;
    }

    switch (rule.type) {
      case 'replace': {
        const find = rule.find ?? '';
        if (!find) break;
        const replacement = rule.replace ?? '';
        const targetCol = rule.column ? String(rule.column).trim() : '';
        const colIdx = targetCol ? headers.indexOf(targetCol) : -1;
        if (targetCol && colIdx === -1) {
          warnings.push(`Replace skipped: column "${targetCol}" not found.`);
          break;
        }

        const flags = `g${rule.caseInsensitive ? 'i' : ''}`;
        let compiled = null;
        if (rule.isRegex) {
          const { regex, error } = safeCompileRegex(find, flags);
          if (error) {
            warnings.push(`Invalid regex in Replace rule "${find}": ${error}`);
            break;
          }
          compiled = regex;
        } else if (rule.caseInsensitive) {
          const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          compiled = new RegExp(escaped, 'gi');
        }

        rows = rows.map((row, rowNum) =>
          row.map((cell, cIdx) => {
            if (colIdx >= 0 && cIdx !== colIdx) return cell;
            const orig = String(cell ?? '');
            const next = compiled
              ? orig.replace(compiled, replacement)
              : orig.split(find).join(replacement);
            if (next !== orig) {
              recordChange(rowNum + 1, headers[cIdx], orig, next, 'pipeline: replace');
            }
            return next;
          })
        );
        appliedCount += 1;
        break;
      }

      case 'rename': {
        const oldName = String(rule.column ?? '').trim();
        const newName = String(rule.to ?? '').trim();
        const idx = headers.indexOf(oldName);
        if (idx === -1 || !newName) {
          if (oldName) warnings.push(`Rename skipped: column "${oldName}" not found.`);
          break;
        }
        headers[idx] = newName;
        headers = deduplicateHeaders(headers);
        recordChange(0, newName, oldName, headers[idx], 'pipeline: rename');
        appliedCount += 1;
        break;
      }

      case 'drop': {
        const toDrop = new Set(toColumnList(rule));
        if (!toDrop.size) break;
        const keepIndices = [];
        headers.forEach((h, i) => {
          if (!toDrop.has(h)) keepIndices.push(i);
        });
        if (keepIndices.length === headers.length) break;
        headers = keepIndices.map((i) => headers[i]);
        rows = rows.map((row) => keepIndices.map((i) => row[i] ?? ''));
        appliedCount += 1;
        break;
      }

      case 'keep': {
        const requested = toColumnList(rule);
        if (!requested.length) break;
        const indices = [];
        for (const name of requested) {
          const i = headers.indexOf(name);
          if (i >= 0 && !indices.includes(i)) indices.push(i);
        }
        if (!indices.length) {
          warnings.push('Keep rule matched no existing columns; skipped.');
          break;
        }
        headers = indices.map((i) => headers[i]);
        rows = rows.map((row) => indices.map((i) => row[i] ?? ''));
        appliedCount += 1;
        break;
      }

      case 'fillDown': {
        const targetCol = String(rule.column ?? '').trim();
        const colIdx = headers.indexOf(targetCol);
        if (colIdx === -1) {
          if (targetCol) warnings.push(`Fill Down skipped: column "${targetCol}" not found.`);
          break;
        }
        let lastVal = '';
        rows = rows.map((row, rowNum) => {
          const nextRow = [...row];
          const cur = String(nextRow[colIdx] ?? '');
          if (cur.trim() === '' && lastVal !== '') {
            nextRow[colIdx] = lastVal;
            recordChange(rowNum + 1, headers[colIdx], cur, lastVal, 'pipeline: fillDown');
          } else if (cur.trim() !== '') {
            lastVal = cur;
          }
          return nextRow;
        });
        appliedCount += 1;
        break;
      }

      case 'split': {
        const targetCol = String(rule.column ?? '').trim();
        const colIdx = headers.indexOf(targetCol);
        if (colIdx === -1) {
          if (targetCol) warnings.push(`Split skipped: column "${targetCol}" not found.`);
          break;
        }
        const delim = rule.delimiter !== undefined && rule.delimiter !== '' ? String(rule.delimiter) : ' ';
        const into = Array.isArray(rule.into) && rule.into.length >= 2
          ? [String(rule.into[0]).trim() || `${targetCol}_1`, String(rule.into[1]).trim() || `${targetCol}_2`]
          : [`${targetCol}_1`, `${targetCol}_2`];

        headers = deduplicateHeaders([
          ...headers.slice(0, colIdx + 1),
          into[0],
          into[1],
          ...headers.slice(colIdx + 1),
        ]);

        rows = rows.map((row) => {
          const val = String(row[colIdx] ?? '');
          const pos = val.indexOf(delim);
          const part1 = pos === -1 ? val : val.slice(0, pos).trim();
          const part2 = pos === -1 ? '' : val.slice(pos + delim.length).trim();
          return [
            ...row.slice(0, colIdx + 1),
            part1,
            part2,
            ...row.slice(colIdx + 1),
          ];
        });
        appliedCount += 1;
        break;
      }

      case 'merge': {
        const cols = toColumnList(rule);
        if (cols.length < 2) {
          warnings.push('Merge rule requires at least 2 columns.');
          break;
        }
        const indices = cols.map((c) => headers.indexOf(c));
        if (indices.some((i) => i === -1)) {
          warnings.push('Merge skipped: one or more selected columns were not found.');
          break;
        }
        const sep = rule.separator !== undefined ? String(rule.separator) : ' ';
        const intoName = String(rule.into ?? '').trim() || `${cols[0]}_${cols[1]}`;
        headers = deduplicateHeaders([...headers, intoName]);
        rows = rows.map((row) => {
          const joined = indices
            .map((i) => String(row[i] ?? '').trim())
            .filter(Boolean)
            .join(sep);
          return [...row, joined];
        });
        appliedCount += 1;
        break;
      }

      case 'filter': {
        const targetCol = String(rule.column ?? '').trim();
        const colIdx = targetCol ? headers.indexOf(targetCol) : -1;
        if (targetCol && colIdx === -1) {
          warnings.push(`Filter skipped: column "${targetCol}" not found.`);
          break;
        }
        const mode = rule.mode === 'remove' ? 'remove' : 'keep';
        const op = rule.op || 'contains';
        const rawVal = String(rule.value ?? '');
        const ci = rule.caseInsensitive !== false;
        const needle = ci ? rawVal.toLowerCase() : rawVal;

        let compiled = null;
        if (op === 'regex') {
          const { regex, error } = safeCompileRegex(rawVal, ci ? 'i' : '');
          if (error) {
            warnings.push(`Invalid regex in Filter rule "${rawVal}": ${error}`);
            break;
          }
          compiled = regex;
        }

        const matchesCell = (cell) => {
          const str = String(cell ?? '');
          const hay = ci ? str.toLowerCase() : str;
          switch (op) {
            case 'equals':
              return hay === needle;
            case 'contains':
              return hay.includes(needle);
            case 'not_contains':
              return !hay.includes(needle);
            case 'is_empty':
              return str.trim() === '';
            case 'not_empty':
              return str.trim() !== '';
            case 'regex':
              return compiled ? compiled.test(str) : false;
            default:
              return hay.includes(needle);
          }
        };

        const beforeCount = rows.length;
        rows = rows.filter((row) => {
          const matched =
            colIdx >= 0 ? matchesCell(row[colIdx]) : row.some((c) => matchesCell(c));
          return mode === 'keep' ? matched : !matched;
        });
        rowsRemoved += beforeCount - rows.length;
        appliedCount += 1;
        break;
      }

      case 'maskPii': {
        const targetCol = rule.column ? String(rule.column).trim() : '';
        const colIdx = targetCol ? headers.indexOf(targetCol) : -1;
        if (targetCol && colIdx === -1) {
          warnings.push(`Mask PII skipped: column "${targetCol}" not found.`);
          break;
        }
        const maskOpts = {
          maskEmails: rule.maskEmails !== false,
          maskPhones: rule.maskPhones !== false,
          maskCards: rule.maskCards !== false,
        };
        rows = rows.map((row, rowNum) =>
          row.map((cell, cIdx) => {
            if (colIdx >= 0 && cIdx !== colIdx) return cell;
            const orig = String(cell ?? '');
            const next = maskPiiText(orig, maskOpts);
            if (next !== orig) {
              recordChange(rowNum + 1, headers[cIdx], orig, next, 'pipeline: maskPii');
            }
            return next;
          })
        );
        appliedCount += 1;
        break;
      }

      default:
        warnings.push(`Unknown pipeline rule type "${rule.type}" skipped.`);
    }
  }

  return {
    headers,
    rows,
    warnings,
    appliedCount,
    rowsRemoved,
    totalCellChanges,
    cellChanges,
  };
}

/**
 * Validates and normalizes an imported JSON cleaning recipe.
 * Throws a readable Error on invalid input.
 */
export function parseRecipeJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText ?? ''));
  } catch (err) {
    throw new Error(`Invalid recipe JSON: ${err.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Recipe JSON must be an object.');
  }
  const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Imported recipe';
  const options = parsed.options && typeof parsed.options === 'object' ? parsed.options : {};
  const pipeline = Array.isArray(parsed.pipeline) ? parsed.pipeline.filter((r) => r && typeof r.type === 'string') : [];
  return { name, options, pipeline };
}
