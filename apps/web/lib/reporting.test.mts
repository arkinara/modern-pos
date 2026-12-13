import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMoney, minorToDecimalInput, parseDecimalToMinor } from './reporting.ts';

test('back-office money rendering keeps negative expected cash signed', () => {
  const negative = formatMoney(-4_000, 'IDR', 0);
  const positive = formatMoney(4_000, 'IDR', 0);

  assert.notEqual(negative, positive);
  assert.match(negative, /[-−]/);
  assert.match(negative, /4/);
});

test('minorToDecimalInput formats integer minor units for decimal and zero-exponent currencies', () => {
  assert.equal(minorToDecimalInput(1500, 2), '15.00');
  assert.equal(minorToDecimalInput(50, 2), '0.50');
  assert.equal(minorToDecimalInput(0, 2), '0.00');
  assert.equal(minorToDecimalInput(15000, 0), '15000');
  assert.equal(minorToDecimalInput(0, 0), '0');
});

test('parseDecimalToMinor converts decimal input without floating-point drift', () => {
  assert.equal(parseDecimalToMinor('19.99', 2), 1999);
  assert.equal(parseDecimalToMinor('15.5', 2), 1550);
  assert.equal(parseDecimalToMinor('15', 2), 1500);
  assert.equal(parseDecimalToMinor('1,250.50', 2), 125050);
  assert.equal(parseDecimalToMinor('0', 2), 0);
  assert.equal(parseDecimalToMinor('15.123', 2), null);
  assert.equal(parseDecimalToMinor('-5.00', 2), null);
  assert.equal(parseDecimalToMinor('15000', 0), 15000);
  assert.equal(parseDecimalToMinor('15000.5', 0), null);
  assert.equal(parseDecimalToMinor('100.00', 2, 5000), null);
});
