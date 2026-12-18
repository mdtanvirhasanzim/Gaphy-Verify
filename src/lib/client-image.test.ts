import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScaledDimensions,
  estimateDataUrlBytes,
  generateReportReferenceId,
} from './client-image.ts';

test('estimateDataUrlBytes computes accurate byte sizes with padding', () => {
  // "hello" -> aGVsbG8= (5 bytes)
  assert.equal(estimateDataUrlBytes('data:image/jpeg;base64,aGVsbG8='), 5);
  // "hi" -> aGk= (2 bytes)
  assert.equal(estimateDataUrlBytes('data:image/png;base64,aGk='), 2);
  // "a" -> YQ== (1 byte)
  assert.equal(estimateDataUrlBytes('data:image/png;base64,YQ=='), 1);
  assert.equal(estimateDataUrlBytes('not-a-data-url'), 0);
});

test('computeScaledDimensions preserves aspect ratio and avoids upscaling', () => {
  assert.deepEqual(computeScaledDimensions(800, 600, 1400), { width: 800, height: 600 });
  assert.deepEqual(computeScaledDimensions(2800, 1400, 1400), { width: 1400, height: 700 });
  assert.deepEqual(computeScaledDimensions(1000, 2000, 1000), { width: 500, height: 1000 });
});

test('generateReportReferenceId builds stable formatted forensic IDs', () => {
  assert.equal(
    generateReportReferenceId({
      createdAt: '2026-12-18T11:42:01.000Z',
      verdict: 'MATCHED',
      calibratedScore: 73,
      id: 42,
    }),
    'GV-20261218-M-0042',
  );
  assert.equal(
    generateReportReferenceId({
      createdAt: '2026-12-18T11:42:01.000Z',
      verdict: 'MISMATCHED',
      calibratedScore: 25,
    }),
    'GV-20261218-X025-114201',
  );
  assert.equal(
    generateReportReferenceId({
      createdAt: '2026-12-18T11:42:01.000Z',
      verdict: 'INCONCLUSIVE',
      calibratedScore: 55,
    }),
    'GV-20261218-I055-114201',
  );
});
