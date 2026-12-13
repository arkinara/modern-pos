'use client';

import type { ApiSchemas } from '@modern-pos/api-client';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CircleAlert,
  ClipboardList,
  Coins,
  Package,
  Printer,
  RefreshCw,
  ShoppingBag,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useActiveOutlet } from '@/lib/active-outlet';
import {
  deriveHomeTasks,
  formatWait,
  isFailedJob,
  isLowStock,
  minutesSince,
  type HomeTask,
  type TaskArea,
  type TaskStationJob,
  type TaskUrgency,
} from '@/lib/home-tasks';
import { formatMoney, todayInTimeZone } from '@/lib/reporting';
import { cn } from '@/lib/utils';

type ChannelOrder = ApiSchemas['ChannelOrder'];

const LIVE_INTERVAL = 30_000;
const SLOW_INTERVAL = 120_000;

const URGENCY_GROUPS: readonly { urgency: TaskUrgency; label: string; tone: string }[] = [
  { urgency: 'now', label: 'Now', tone: 'text-danger' },
  { urgency: 'today', label: 'Before close', tone: 'text-warning' },
  { urgency: 'week', label: 'This week', tone: 'text-muted' },
];

const AREA_FILTERS: readonly { value: TaskArea | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'service', label: 'Service' },
  { value: 'stock', label: 'Stock' },
  { value: 'money', label: 'Money' },
];

const AREA_ICONS: Record<TaskArea, typeof Coins> = {
  service: ShoppingBag,
  stock: Package,
  money: Coins,
};

const CHANNEL_LABELS: Record<ChannelOrder['channel'], string> = {
  MANUAL: 'Manual',
  PHONE: 'Phone',
  WEB: 'Web',
  GRABFOOD: 'GrabFood',
  SHOPEEFOOD: 'ShopeeFood',
};

export function HomeScreen() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { outletId, outlets } = useActiveOutlet();
  const isOwner = user?.role === 'OWNER';
  const view = searchParams.get('view') === 'live' ? 'live' : 'tasks';

  useEffect(() => {
    if (user && !isOwner) {
      router.replace('/menu');
    }
  }, [isOwner, router, user]);

  const outlet = outlets.find((candidate) => candidate.id === outletId) ?? null;
  const timeZone = outlet?.timezone ?? 'UTC';
  const today = todayInTimeZone(timeZone);
  const enabled = Boolean(outletId) && isOwner;
  const id = outletId ?? '';

  const reportQuery = useQuery({
    queryKey: ['home', 'report', id, today],
    queryFn: () => api.getDailyReport(id, { from: today, to: today }),
    enabled: enabled && Boolean(outlet),
    refetchInterval: LIVE_INTERVAL,
  });
  const ordersQuery = useQuery({
    queryKey: ['home', 'channel-orders', id],
    queryFn: () => api.listChannelOrders(id, { limit: 50 }),
    enabled,
    refetchInterval: LIVE_INTERVAL,
  });
  const jobsQuery = useQuery({
    queryKey: ['home', 'failed-jobs', id],
    queryFn: async (): Promise<TaskStationJob[]> => {
      const stations = await api.listStations(id);
      const pages = await Promise.all(
        stations.flatMap((station) =>
          (['FAILED', 'UNKNOWN'] as const).map((state) =>
            api.listStationJobs(id, station.id, { state, limit: 20 }),
          ),
        ),
      );
      return pages.flatMap((page) => page.items);
    },
    enabled,
    refetchInterval: LIVE_INTERVAL,
  });
  const shiftsQuery = useQuery({
    queryKey: ['home', 'open-shifts', id],
    queryFn: () => api.listShifts(id, { status: 'OPEN', limit: 20 }),
    enabled,
    refetchInterval: SLOW_INTERVAL,
  });
  const stockQuery = useQuery({
    queryKey: ['home', 'stock', id],
    queryFn: () => api.listStock(id, { limit: 200 }),
    enabled,
    refetchInterval: SLOW_INTERVAL,
  });
  const purchaseQuery = useQuery({
    queryKey: ['home', 'purchase-orders', id],
    queryFn: () => api.listPurchaseOrders(id, { limit: 50 }),
    enabled,
    refetchInterval: SLOW_INTERVAL,
  });

  const sources = [
    { label: 'sales report', query: reportQuery },
    { label: 'online orders', query: ordersQuery },
    { label: 'print jobs', query: jobsQuery },
    { label: 'shifts', query: shiftsQuery },
    { label: 'stock', query: stockQuery },
    { label: 'purchase orders', query: purchaseQuery },
  ];
  const failed = sources.filter((source) => source.query.isError);
  const loading = sources.some(
    (source) => source.query.isPending && source.query.fetchStatus !== 'idle',
  );

  const money = useMemo(
    () => (minor: number) =>
      outlet ? formatMoney(minor, outlet.currency, outlet.currencyExponent) : String(minor),
    [outlet],
  );

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const tasks = useMemo(
    () =>
      deriveHomeTasks({
        now,
        today,
        timeZone,
        formatMoney: money,
        reversal: reportQuery.data
          ? {
              count: reportQuery.data.reversalCount,
              valueMinor: reportQuery.data.reversalItemValueMinor,
            }
          : null,
        channelOrders: ordersQuery.data?.items,
        stock: stockQuery.data?.items,
        stationJobs: jobsQuery.data,
        shifts: shiftsQuery.data?.items,
        purchaseOrders: purchaseQuery.data?.items,
      }),
    [
      now,
      today,
      timeZone,
      money,
      reportQuery.data,
      ordersQuery.data,
      stockQuery.data,
      jobsQuery.data,
      shiftsQuery.data,
      purchaseQuery.data,
    ],
  );

  const syncedAt = Math.max(reportQuery.dataUpdatedAt, ordersQuery.dataUpdatedAt);
  const syncedSeconds =
    syncedAt > 0 ? Math.max(0, Math.round((now.getTime() - syncedAt) / 1000)) : null;

  if (!user || !isOwner) {
    return null;
  }

  if (!outletId) {
    return (
      <section className="rounded-surface border border-border bg-surface p-6">
        <h1 className="text-2xl font-semibold text-text">Home</h1>
        <p className="mt-2 text-sm text-muted">This account has no outlet scope.</p>
      </section>
    );
  }

  const nowCount = tasks.filter((task) => task.urgency === 'now').length;

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Home view"
          className="flex gap-1 rounded-full bg-surface-muted p-1"
        >
          <ViewTab href="/home" selected={view === 'tasks'}>
            Tasks
            <span className="pos-num rounded-full bg-current/15 px-2 py-0.5 text-[0.7rem]">
              {tasks.length}
            </span>
          </ViewTab>
          <ViewTab href="/home?view=live" selected={view === 'live'}>
            Live
          </ViewTab>
        </div>
        <p className="flex items-center gap-2 text-sm text-muted">
          <span aria-hidden="true" className="pos-pulse-dot size-2 rounded-full bg-success" />
          <span className="pos-num text-xs">
            {syncedSeconds === null ? 'Syncing' : `Synced ${syncedSeconds}s ago`}
          </span>
          <span aria-hidden="true">·</span>
          <span>{outlet?.name ?? 'Outlet'}</span>
        </p>
      </div>

      {failed.length > 0 ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-surface border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          <span className="flex items-center gap-2">
            <CircleAlert aria-hidden="true" className="size-4" strokeWidth={2} />
            Couldn’t load {failed.map((source) => source.label).join(', ')}. Tasks from these may be
            missing.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => failed.forEach((source) => void source.query.refetch())}
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Try again
          </Button>
        </div>
      ) : null}

      {view === 'tasks' ? (
        <TasksView
          tasks={tasks}
          nowCount={nowCount}
          loading={loading}
          report={reportQuery.data}
          orders={ordersQuery.data?.items ?? []}
          shift={shiftsQuery.data?.items[0] ?? null}
          money={money}
          timeZone={timeZone}
        />
      ) : (
        <LiveView
          report={reportQuery.data}
          orders={ordersQuery.data?.items ?? []}
          jobs={jobsQuery.data ?? []}
          stock={stockQuery.data?.items ?? []}
          money={money}
          now={now}
          timeZone={timeZone}
          taskCount={tasks.length}
        />
      )}
    </div>
  );
}

function ViewTab({
  href,
  selected,
  children,
}: {
  href: string;
  selected: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      role="tab"
      aria-selected={selected}
      className={cn(
        'flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors duration-150',
        selected ? 'bg-accent text-on-accent' : 'text-muted hover:text-text',
      )}
    >
      {children}
    </Link>
  );
}

function TasksView({
  tasks,
  nowCount,
  loading,
  report,
  orders,
  shift,
  money,
  timeZone,
}: {
  tasks: HomeTask[];
  nowCount: number;
  loading: boolean;
  report: ApiSchemas['DailyReport'] | undefined;
  orders: ChannelOrder[];
  shift: ApiSchemas['Shift'] | null;
  money: (minor: number) => string;
  timeZone: string;
}) {
  const [area, setArea] = useState<TaskArea | 'all'>('all');
  const visible = area === 'all' ? tasks : tasks.filter((task) => task.area === area);
  const openOrders = orders.filter(
    (order) => order.state === 'RECEIVED' || order.state === 'ACCEPTED',
  );

  const heading =
    tasks.length === 0
      ? loading
        ? 'Checking today’s tasks'
        : 'You’re all set for now'
      : `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}${nowCount > 0 ? `, ${nowCount} need${nowCount === 1 ? 's' : ''} you now` : ''}`;

  return (
    <div className="flex flex-wrap items-start gap-6">
      <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-3xl font-semibold text-text sm:text-4xl">{heading}</h1>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter tasks">
            {AREA_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={area === filter.value}
                onClick={() => setArea(filter.value)}
                className={cn(
                  'min-h-11 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors duration-150',
                  area === filter.value
                    ? 'border-text bg-text text-canvas'
                    : 'border-control bg-surface text-text hover:border-text/40',
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {visible.length === 0 && !loading ? (
          <p className="rounded-surface border border-dashed border-control px-5 py-6 text-sm text-muted">
            Nothing to do here. New tasks appear when orders wait, stock runs low or a printer
            fails.
          </p>
        ) : null}

        {URGENCY_GROUPS.map((group) => {
          const items = visible.filter((task) => task.urgency === group.urgency);
          if (items.length === 0) {
            return null;
          }
          return (
            <div key={group.urgency} className="flex flex-col gap-2.5">
              <h2 className={cn('text-xs font-bold uppercase tracking-[0.1em]', group.tone)}>
                {group.label}
              </h2>
              {items.map((task) => (
                <TaskCard key={task.id} task={task} />
              ))}
            </div>
          );
        })}
      </section>

      <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
        <section className="flex flex-col gap-4 rounded-panel bg-accent-soft p-5">
          <h2 className="text-sm font-bold text-text">Live now</h2>
          <dl className="grid grid-cols-2 gap-4">
            <Stat label="Net sales" value={report ? money(report.netItemSalesMinor) : '—'} />
            <Stat label="Receipts" value={report ? String(report.saleCount) : '—'} />
            <Stat label="Online orders open" value={String(openOrders.length)} />
            <Stat
              label="Waiting to accept"
              value={String(orders.filter((order) => order.state === 'RECEIVED').length)}
            />
          </dl>
          <Link
            href="/home?view=live"
            className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-surface text-sm font-bold text-nav-selected-text transition-opacity hover:opacity-85"
          >
            Open Live view
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </section>

        <section className="flex flex-col gap-2 rounded-panel border border-border bg-surface p-5">
          <h2 className="text-sm font-bold text-text">Shift</h2>
          {shift ? (
            <>
              <p className="text-sm text-muted">
                Open since{' '}
                <span className="pos-num text-text">
                  {new Intl.DateTimeFormat('en-GB', { timeZone, timeStyle: 'short' }).format(
                    new Date(shift.openedAt),
                  )}
                </span>
              </p>
              <p className="text-sm text-muted">
                Expected cash{' '}
                <span className="pos-num text-text">{money(shift.expectedCashMinor)}</span>
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">No shift is open.</p>
          )}
          <Link
            href="/shifts"
            className="mt-1 text-sm font-semibold text-nav-selected-text hover:underline"
          >
            Go to shifts →
          </Link>
        </section>
      </aside>
    </div>
  );
}

function TaskCard({ task }: { task: HomeTask }) {
  const Icon = AREA_ICONS[task.area];
  const urgent = task.urgency === 'now';
  return (
    <article
      className={cn(
        'flex flex-wrap items-center gap-4 rounded-surface border bg-surface px-4 py-4 sm:px-5',
        urgent
          ? 'border-danger/30'
          : task.urgency === 'week'
            ? 'border-dashed border-control'
            : 'border-border',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-control',
          urgent
            ? 'bg-danger-soft text-danger'
            : task.urgency === 'today'
              ? 'bg-warning-soft text-warning'
              : 'bg-surface-muted text-muted',
        )}
      >
        <Icon className="size-[18px]" strokeWidth={2} />
      </span>
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1">
        <h3 className="text-[0.95rem] font-bold text-text">{task.title}</h3>
        <p className="text-sm text-muted">
          {task.detail}
          {task.liveSignal ? (
            <>
              {' · '}
              <Link
                href="/home?view=live"
                className="font-semibold text-nav-selected-text hover:underline"
              >
                from Live
              </Link>
            </>
          ) : null}
        </p>
      </div>
      <Button asChild variant={urgent ? 'primary' : 'outline'} className="rounded-full">
        <Link href={task.href}>{task.actionLabel}</Link>
      </Button>
    </article>
  );
}

function LiveView({
  report,
  orders,
  jobs,
  stock,
  money,
  now,
  timeZone,
  taskCount,
}: {
  report: ApiSchemas['DailyReport'] | undefined;
  orders: ChannelOrder[];
  jobs: TaskStationJob[];
  stock: ApiSchemas['Stock'][];
  money: (minor: number) => string;
  now: Date;
  timeZone: string;
  taskCount: number;
}) {
  const open = orders.filter((order) => order.state === 'RECEIVED' || order.state === 'ACCEPTED');
  const waiting = orders
    .filter((order) => order.state === 'RECEIVED')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const failedJobs = jobs.filter(isFailedJob);
  const low = stock.filter(isLowStock);
  const feed = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  const cash = report?.paymentBreakdown.find((entry) => entry.kind === 'CASH')?.receivedMinor ?? 0;
  const nonCash =
    report?.paymentBreakdown.find((entry) => entry.kind === 'MANUAL_EXTERNAL')?.receivedMinor ?? 0;
  const paidTotal = cash + nonCash;
  const cashShare = paidTotal > 0 ? Math.round((cash / paidTotal) * 100) : 0;
  const topMax = Math.max(1, ...(report?.topItems ?? []).map((item) => item.quantity));

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold text-text">Live service</h1>

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        <Kpi label="Net sales" value={report ? money(report.netItemSalesMinor) : '—'} />
        <Kpi label="Receipts" value={report ? String(report.saleCount) : '—'} />
        <Kpi label="Average bill" value={report ? money(report.averageBillMinor) : '—'} />
        <Kpi
          label="Reversals"
          value={report ? String(report.reversalCount) : '—'}
          note={
            report && report.reversalCount > 0 ? money(report.reversalItemValueMinor) : undefined
          }
          tone={report && report.reversalCount > 0 ? 'warning' : undefined}
        />
        <Kpi
          label="Online orders open"
          value={String(open.length)}
          note={waiting.length > 0 ? `${waiting.length} not accepted` : undefined}
          tone={waiting.length > 0 ? 'warning' : undefined}
        />
      </dl>

      <div className="flex flex-wrap gap-5">
        <section className="flex min-w-0 flex-[2_1_480px] flex-col gap-4 rounded-surface border border-border bg-surface p-5">
          <h2 className="text-sm font-bold text-text">Payments today</h2>
          {paidTotal > 0 ? (
            <>
              <div
                role="img"
                aria-label={`Cash ${cashShare} percent, QRIS and non-cash ${100 - cashShare} percent`}
                className="flex h-3 gap-0.5 overflow-hidden rounded-full"
              >
                <span className="bg-accent" style={{ width: `${cashShare}%` }} />
                <span className="bg-control" style={{ width: `${100 - cashShare}%` }} />
              </div>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="flex items-center gap-2 text-muted">
                    <span aria-hidden="true" className="size-2.5 rounded-sm bg-accent" />
                    Cash
                  </dt>
                  <dd className="pos-num mt-1 text-lg text-text">{money(cash)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-2 text-muted">
                    <span aria-hidden="true" className="size-2.5 rounded-sm bg-control" />
                    QRIS / Non-cash
                  </dt>
                  <dd className="pos-num mt-1 text-lg text-text">{money(nonCash)}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="text-sm text-muted">No payments recorded yet today.</p>
          )}
        </section>

        <section className="flex min-w-0 flex-[1_1_280px] flex-col gap-3 rounded-surface border border-border bg-surface p-5">
          <h2 className="text-sm font-bold text-text">Top items</h2>
          {report && report.topItems.length > 0 ? (
            <ol className="flex flex-col gap-2.5">
              {report.topItems.slice(0, 5).map((item) => (
                <li key={item.name} className="flex flex-col gap-1 text-sm">
                  <span className="flex justify-between gap-3">
                    <span className="truncate text-text">{item.name}</span>
                    <span className="pos-num text-muted">{item.quantity}</span>
                  </span>
                  <span aria-hidden="true" className="h-1.5 rounded-full bg-surface-muted">
                    <span
                      className="block h-full rounded-full bg-accent"
                      style={{ width: `${Math.round((item.quantity / topMax) * 100)}%` }}
                    />
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">No items sold yet today.</p>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <section className="min-w-0 flex-[2_1_480px] overflow-hidden rounded-surface border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="text-sm font-bold text-text">Online order feed</h2>
            <Link
              href="/ordering"
              className="text-sm font-semibold text-nav-selected-text hover:underline"
            >
              All orders →
            </Link>
          </div>
          {feed.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted">No online orders yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.08em] text-muted">
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Order
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Channel
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Age
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      State
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {feed.map((order) => (
                    <tr key={order.id} className="border-t border-border">
                      <th scope="row" className="pos-num px-4 py-3 text-left font-medium text-text">
                        {order.channelReference}
                      </th>
                      <td className="px-4 py-3 text-text">{CHANNEL_LABELS[order.channel]}</td>
                      <td className="pos-num px-4 py-3 text-muted">
                        {order.state === 'RECEIVED' || order.state === 'ACCEPTED'
                          ? formatWait(minutesSince(order.createdAt, now))
                          : new Intl.DateTimeFormat('en-GB', {
                              timeZone,
                              timeStyle: 'short',
                            }).format(new Date(order.createdAt))}
                      </td>
                      <td className="px-4 py-3">
                        <OrderState state={order.state} />
                      </td>
                      <td className="pos-num px-4 py-3 text-right text-text">
                        {formatMoney(order.totalMinor, order.currency, order.currencyExponent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="flex min-w-0 flex-[1_1_280px] flex-col gap-3 rounded-surface border border-border bg-surface p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-bold text-text">Signals</h2>
            <Link
              href="/home"
              className="text-xs font-semibold text-nav-selected-text hover:underline"
            >
              {taskCount} in Tasks →
            </Link>
          </div>
          {waiting.length + failedJobs.length + low.length === 0 ? (
            <p className="text-sm text-muted">
              All quiet: no waiting orders, failed prints or low stock.
            </p>
          ) : null}
          {waiting.length > 0 ? (
            <Signal
              icon={TriangleAlert}
              tone="warning"
              title={`${waiting.length} online ${waiting.length === 1 ? 'order' : 'orders'} not accepted`}
              detail={`Oldest ${formatWait(minutesSince(waiting[0]!.createdAt, now))}`}
            />
          ) : null}
          {failedJobs.length > 0 ? (
            <Signal
              icon={Printer}
              tone="danger"
              title={`${failedJobs.length} print ${failedJobs.length === 1 ? 'job' : 'jobs'} failed`}
              detail={[...new Set(failedJobs.map((job) => job.stationName))].join(', ')}
            />
          ) : null}
          {low.length > 0 ? (
            <Signal
              icon={Package}
              tone="warning"
              title={`${low.length} stock ${low.length === 1 ? 'item' : 'items'} low`}
              detail={low
                .slice(0, 3)
                .map((item) => item.name)
                .join(', ')}
            />
          ) : null}
        </section>
      </div>
    </div>
  );
}

function OrderState({ state }: { state: ChannelOrder['state'] }) {
  const styles: Record<ChannelOrder['state'], { label: string; className: string }> = {
    RECEIVED: { label: '▲ Not accepted', className: 'bg-warning-soft text-warning' },
    ACCEPTED: { label: '◐ Accepted', className: 'bg-info-soft text-info' },
    FULFILLED: { label: '✓ Fulfilled', className: 'bg-success-soft text-success' },
    CANCELLED: { label: '✕ Cancelled', className: 'bg-surface-muted text-muted' },
  };
  const style = styles[state];
  return (
    <span className={cn('rounded-md px-2 py-1 text-xs font-semibold', style.className)}>
      {style.label}
    </span>
  );
}

function Signal({
  icon: Icon,
  tone,
  title,
  detail,
}: {
  icon: typeof Coins;
  tone: 'warning' | 'danger';
  title: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-3 text-sm">
      <Icon
        aria-hidden="true"
        className={cn('mt-0.5 size-4 shrink-0', tone === 'danger' ? 'text-danger' : 'text-warning')}
        strokeWidth={2}
      />
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold text-text">{title}</span>
        <span className="truncate text-xs text-muted">{detail}</span>
      </div>
      <span className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-surface-muted px-2 py-1 text-[0.7rem] font-semibold text-muted">
        <ClipboardList aria-hidden="true" className="size-3" />
        In tasks
      </span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="pos-num truncate text-xl text-text">{value}</dd>
    </div>
  );
}

function Kpi({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: 'warning';
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-surface border border-border bg-surface px-4 py-3.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="pos-num truncate text-2xl text-text">{value}</dd>
      {note ? (
        <dd className={cn('pos-num text-xs', tone === 'warning' ? 'text-warning' : 'text-muted')}>
          {note}
        </dd>
      ) : null}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading home">
      <div className="h-12 w-56 animate-pulse rounded-full bg-surface-muted" />
      <div className="h-10 w-2/3 animate-pulse rounded-control bg-surface-muted" />
      <div className="h-24 animate-pulse rounded-surface bg-surface-muted" />
      <div className="h-24 animate-pulse rounded-surface bg-surface-muted" />
    </div>
  );
}
