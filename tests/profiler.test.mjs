import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDataset } from '../src/cleaner.js';
import { profileDataset } from '../src/profiler.js';
import { SAMPLE_FINANCE_CSV } from '../src/samples.js';

test('profileDataset detects column types, empties, uniques, duplicates, and lengths', () => {
  const headers = ['id', 'active', 'email', 'phone', 'amount', 'empty_col'];
  const rows = [
    ['101', 'true', 'alice@example.com', '0901234567', '$100.00', ''],
    ['102', 'false', 'bob@example.com', '0912345678', '(250.00)', ''],
    ['101', 'true', 'bad-email@', '0901234567', '300', ''],
    ['', '', '', '', '', ''],
  ];

  const profile = profileDataset(headers, rows);
  assert.equal(profile.summary.totalColumns, 6);
  assert.equal(profile.summary.totalRows, 4);
  assert.equal(profile.summary.totalEmptyCells, 9);

  const byName = Object.fromEntries(profile.columns.map((c) => [c.name, c]));
  assert.equal(byName.id.detectedType, 'number');
  assert.equal(byName.id.uniqueCount, 2);
  assert.equal(byName.id.duplicateCount, 1);
  assert.equal(byName.id.emptyCount, 1);
  assert.equal(byName.id.emptyPct, 25);

  assert.equal(byName.active.detectedType, 'boolean');
  assert.equal(byName.phone.detectedType, 'phone');
  assert.equal(byName.phone.leadingZeroCount, 3);
  assert.equal(byName.amount.detectedType, 'number');
  assert.equal(byName.amount.accountingNegCount, 1);
  assert.equal(byName.email.invalidEmailCount, 1);
  assert.equal(byName.empty_col.detectedType, 'empty');
  assert.equal(byName.empty_col.emptyPct, 100);
  assert.ok(byName.email.samples.length === 2);
});

test('profileDataset flags leading zeros, 15+ digit IDs, accounting negatives, and invalid emails on SAMPLE_FINANCE_CSV', () => {
  const ds = cleanDataset(SAMPLE_FINANCE_CSV);
  const profile = profileDataset(ds.headers, ds.rows);

  assert.ok(profile.summary.longIdTotal >= 5);
  assert.ok(profile.summary.leadingZeroTotal >= 5);
  assert.ok(profile.summary.accountingNegTotal >= 2);
  assert.ok(profile.summary.invalidEmailTotal >= 1);
  assert.ok(profile.summary.totalIssues >= 4);
});
