import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deriveHomeTasks, formatWait, isLowStock, type TaskInput } from './home-tasks.ts';

const base: TaskInput = {
  now: new Date('2026-12-13T07:30:00Z'),
  today: '2026-12-13',
  timeZone: 'Asia/Jakarta',
  formatMoney: (minor) => `Rp ${minor}`,
};

test('an empty day with no data loaded yields no tasks', () => {
  assert.deepEqual(deriveHomeTasks(base), []);
});

test('waiting online orders become one urgent task naming the oldest wait', () => {
  const tasks = deriveHomeTasks({
    ...base,
    channelOrders: [
      { id: 'a', channelReference: 'ON-2', state: 'RECEIVED', createdAt: '2026-12-13T07:25:00Z' },
      { id: 'b', channelReference: 'ON-1', state: 'RECEIVED', createdAt: '2026-12-13T07:18:00Z' },
      { id: 'c', channelReference: 'ON-0', state: 'ACCEPTED', createdAt: '2026-12-13T07:00:00Z' },
    ],
  });
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0]!.urgency, 'now');
  assert.equal(tasks[0]!.title, '2 online orders are waiting to be accepted');
  assert.equal(tasks[0]!.detail, 'Oldest waiting 12 min');
});

test('failed and unknown print jobs are grouped by station', () => {
  const tasks = deriveHomeTasks({
    ...base,
    stationJobs: [
      {
        id: '1',
        stationName: 'Kitchen',
        orderReference: 'A',
        state: 'FAILED',
        lastError: 'Paper out',
      },
      { id: '2', stationName: 'Kitchen', orderReference: 'B', state: 'UNKNOWN', lastError: null },
      { id: '3', stationName: 'Bar', orderReference: 'C', state: 'SENT', lastError: null },
    ],
  });
  assert.equal(tasks[0]!.title, '2 print jobs failed');
  assert.equal(tasks[0]!.detail, 'Kitchen · Paper out');
});

test('shift tasks distinguish no shift, today’s shift and a shift left open overnight', () => {
  const none = deriveHomeTasks({ ...base, shifts: [] });
  assert.equal(none[0]!.id, 'no-open-shift');

  const todayShift = deriveHomeTasks({
    ...base,
    shifts: [{ id: 's', status: 'OPEN', openedAt: '2026-12-13T01:00:00Z', expectedCashMinor: 500 }],
  });
  assert.equal(todayShift[0]!.id, 'close-shift');
  assert.equal(todayShift[0]!.detail, 'Expected cash Rp 500');

  const stale = deriveHomeTasks({
    ...base,
    shifts: [{ id: 's', status: 'OPEN', openedAt: '2026-12-12T01:00:00Z', expectedCashMinor: 500 }],
  });
  assert.equal(stale[0]!.id, 'stale-shift');
  assert.equal(stale[0]!.urgency, 'now');
});

test('low stock ignores items without a reorder threshold', () => {
  assert.equal(isLowStock({ id: '1', name: 'Milk', quantity: '2', reorderThreshold: '5' }), true);
  assert.equal(isLowStock({ id: '2', name: 'Cups', quantity: '0', reorderThreshold: '0' }), false);
  assert.equal(isLowStock({ id: '3', name: 'Sugar', quantity: '9', reorderThreshold: '5' }), false);
});

test('tasks are ordered now, then today, then this week', () => {
  const tasks = deriveHomeTasks({
    ...base,
    reversal: { count: 1, valueMinor: 900 },
    purchaseOrders: [{ id: 'p', reference: 'PO-1', supplierName: 'Acme', state: 'OPEN' }],
    channelOrders: [
      { id: 'a', channelReference: 'ON-1', state: 'RECEIVED', createdAt: '2026-12-13T07:00:00Z' },
    ],
  });
  assert.deepEqual(
    tasks.map((task) => task.urgency),
    ['now', 'today', 'week'],
  );
  assert.equal(tasks[1]!.title, 'Review 1 reversal from today');
});

test('waits read in minutes, then hours', () => {
  assert.equal(formatWait(4), '4 min');
  assert.equal(formatWait(60), '1 h');
  assert.equal(formatWait(95), '1 h 35 min');
});
