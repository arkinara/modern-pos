/**
 * Derives the owner's Home task queue from data the back office already loads.
 * There is no task or alert endpoint: every task here is computed from live
 * state, so it disappears on its own once the underlying state is resolved.
 */

export type TaskUrgency = 'now' | 'today' | 'week';
export type TaskArea = 'service' | 'stock' | 'money';

export interface HomeTask {
  id: string;
  urgency: TaskUrgency;
  area: TaskArea;
  title: string;
  detail: string;
  href: string;
  actionLabel: string;
  /** Set when the task mirrors a signal shown on the Live view. */
  liveSignal: boolean;
}

export interface TaskChannelOrder {
  id: string;
  channelReference: string;
  state: 'RECEIVED' | 'ACCEPTED' | 'FULFILLED' | 'CANCELLED';
  createdAt: string;
}

export interface TaskStockItem {
  id: string;
  name: string;
  quantity: string;
  reorderThreshold: string;
}

export interface TaskStationJob {
  id: string;
  stationName: string;
  orderReference: string;
  state: 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';
  lastError: string | null;
}

export interface TaskShift {
  id: string;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  expectedCashMinor: number;
}

export interface TaskPurchaseOrder {
  id: string;
  reference: string;
  supplierName: string;
  state: 'OPEN' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
}

export interface TaskInput {
  now: Date;
  /** Outlet-local calendar date, YYYY-MM-DD. */
  today: string;
  timeZone: string;
  formatMoney: (minor: number) => string;
  reversal?: { count: number; valueMinor: number } | null;
  channelOrders?: readonly TaskChannelOrder[] | null;
  stock?: readonly TaskStockItem[] | null;
  stationJobs?: readonly TaskStationJob[] | null;
  shifts?: readonly TaskShift[] | null;
  purchaseOrders?: readonly TaskPurchaseOrder[] | null;
}

const URGENCY_ORDER: Record<TaskUrgency, number> = { now: 0, today: 1, week: 2 };

export function minutesSince(iso: string, now: Date): number {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) {
    return 0;
  }
  return Math.max(0, Math.floor((now.getTime() - time) / 60_000));
}

export function formatWait(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function localDate(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${read('year')}-${read('month')}-${read('day')}`;
}

/** Stock at or under its reorder threshold; items without a threshold never count. */
export function isLowStock(item: TaskStockItem): boolean {
  const quantity = Number(item.quantity);
  const threshold = Number(item.reorderThreshold);
  if (!Number.isFinite(quantity) || !Number.isFinite(threshold) || threshold <= 0) {
    return false;
  }
  return quantity <= threshold;
}

export function isFailedJob(job: TaskStationJob): boolean {
  return job.state === 'FAILED' || job.state === 'UNKNOWN';
}

function listNames(names: readonly string[], max = 3): string {
  const shown = names.slice(0, max).join(', ');
  return names.length > max ? `${shown} and ${names.length - max} more` : shown;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function deriveHomeTasks(input: TaskInput): HomeTask[] {
  const tasks: HomeTask[] = [];

  const waiting = (input.channelOrders ?? [])
    .filter((order) => order.state === 'RECEIVED')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (waiting.length > 0) {
    const oldest = waiting[0]!;
    tasks.push({
      id: 'orders-to-accept',
      urgency: 'now',
      area: 'service',
      title:
        waiting.length === 1
          ? `Online order ${oldest.channelReference} is waiting to be accepted`
          : `${waiting.length} online orders are waiting to be accepted`,
      detail: `Oldest waiting ${formatWait(minutesSince(oldest.createdAt, input.now))}`,
      href: '/ordering',
      actionLabel: 'Review orders',
      liveSignal: true,
    });
  }

  const failedJobs = (input.stationJobs ?? []).filter(isFailedJob);
  if (failedJobs.length > 0) {
    const stations = [...new Set(failedJobs.map((job) => job.stationName))];
    const lastError = failedJobs.find((job) => job.lastError)?.lastError;
    tasks.push({
      id: 'failed-print-jobs',
      urgency: 'now',
      area: 'service',
      title: `${plural(failedJobs.length, 'print job', 'print jobs')} failed`,
      detail: `${listNames(stations)}${lastError ? ` · ${lastError}` : ''}`,
      href: '/printers',
      actionLabel: 'Check printers',
      liveSignal: true,
    });
  }

  const shifts = input.shifts;
  if (shifts) {
    const open = shifts.filter((shift) => shift.status === 'OPEN');
    const stale = open.filter((shift) => localDate(shift.openedAt, input.timeZone) < input.today);
    if (stale.length > 0) {
      tasks.push({
        id: 'stale-shift',
        urgency: 'now',
        area: 'money',
        title: 'A shift from an earlier day is still open',
        detail: `Opened ${localDate(stale[0]!.openedAt, input.timeZone)} · close it and count the drawer`,
        href: '/shifts',
        actionLabel: 'Close shift',
        liveSignal: false,
      });
    } else if (open.length > 0) {
      tasks.push({
        id: 'close-shift',
        urgency: 'today',
        area: 'money',
        title: 'Close shift and count the drawer',
        detail: `Expected cash ${input.formatMoney(open[0]!.expectedCashMinor)}`,
        href: '/shifts',
        actionLabel: 'Go to shifts',
        liveSignal: false,
      });
    } else {
      tasks.push({
        id: 'no-open-shift',
        urgency: 'today',
        area: 'money',
        title: 'No shift is open',
        detail: 'Cash sales need an open shift on the cashier app',
        href: '/shifts',
        actionLabel: 'View shifts',
        liveSignal: false,
      });
    }
  }

  const low = (input.stock ?? []).filter(isLowStock);
  if (low.length > 0) {
    tasks.push({
      id: 'low-stock',
      urgency: 'today',
      area: 'stock',
      title: `${plural(low.length, 'stock item is', 'stock items are')} at or below reorder level`,
      detail: listNames(low.map((item) => item.name)),
      href: '/purchasing',
      actionLabel: 'Draft purchase order',
      liveSignal: true,
    });
  }

  if (input.reversal && input.reversal.count > 0) {
    tasks.push({
      id: 'review-reversals',
      urgency: 'today',
      area: 'money',
      title: `Review ${plural(input.reversal.count, 'reversal', 'reversals')} from today`,
      detail: `${input.formatMoney(input.reversal.valueMinor)} reversed`,
      href: '/audit',
      actionLabel: 'Open audit',
      liveSignal: false,
    });
  }

  const pending = (input.purchaseOrders ?? []).filter(
    (order) => order.state === 'OPEN' || order.state === 'PARTIALLY_RECEIVED',
  );
  if (pending.length > 0) {
    tasks.push({
      id: 'receive-purchase-orders',
      urgency: 'week',
      area: 'stock',
      title: `${plural(pending.length, 'purchase order is', 'purchase orders are')} waiting to be received`,
      detail: listNames(
        pending.map((order) => `${order.reference} (${order.supplierName})`),
        2,
      ),
      href: '/purchasing',
      actionLabel: 'Receive goods',
      liveSignal: false,
    });
  }

  return tasks.sort((a, b) => URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency]);
}
