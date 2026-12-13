import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  activeNavGroup,
  BACK_OFFICE_NAV_GROUPS,
  navigationGroupsForRole,
  navigationItemsForRole,
} from './back-office-nav.ts';

const ALL_HREFS = [
  '/home',
  '/menu',
  '/stock',
  '/sales',
  '/promotions',
  '/ordering',
  '/shifts',
  '/attendance',
  '/purchasing',
  '/printers',
  '/reports',
  '/bookkeeping',
  '/customers',
  '/audit',
  '/permissions',
  '/settings',
];

test('owners see every implemented module exactly once', () => {
  const items = navigationItemsForRole('OWNER');
  assert.deepEqual(items.map((item) => item.href).sort(), [...ALL_HREFS].sort());
  assert.equal(new Set(items.map((item) => item.href)).size, ALL_HREFS.length);
  assert.equal(
    BACK_OFFICE_NAV_GROUPS.reduce((total, group) => total + group.items.length, 0),
    ALL_HREFS.length,
  );
});

test('cashiers see only permitted modules and no owner-only destination', () => {
  const items = navigationItemsForRole('CASHIER');
  assert.deepEqual(
    items.map((item) => item.href),
    ['/menu', '/stock', '/sales', '/promotions', '/ordering', '/shifts', '/attendance'],
  );

  for (const ownerOnly of [
    '/home',
    '/purchasing',
    '/printers',
    '/reports',
    '/bookkeeping',
    '/customers',
    '/audit',
    '/permissions',
    '/settings',
  ]) {
    assert.equal(
      items.some((item) => item.href === ownerOnly),
      false,
      `${ownerOnly} must stay hidden from a cashier`,
    );
  }
});

test('unknown roles receive no navigation instead of every destination', () => {
  assert.deepEqual(navigationItemsForRole(undefined), []);
  assert.deepEqual(navigationGroupsForRole(null), []);
  assert.deepEqual(navigationItemsForRole('MANAGER'), []);
});

test('the active group follows the route and falls back to the first visible group', () => {
  const owner = navigationGroupsForRole('OWNER');
  assert.equal(activeNavGroup(owner, '/home')?.label, 'Home');
  assert.equal(activeNavGroup(owner, '/stock/counts')?.label, 'Selling');
  assert.equal(activeNavGroup(owner, '/settings')?.label, 'Administration');
  assert.equal(activeNavGroup(owner, '/unknown')?.label, 'Home');

  const cashier = navigationGroupsForRole('CASHIER');
  assert.equal(activeNavGroup(cashier, '/unknown')?.label, 'Selling');
  assert.equal(activeNavGroup([], '/menu'), null);
});
