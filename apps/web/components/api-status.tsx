'use client';

import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';

export function ApiStatus() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['health'],
    queryFn: () => api.getHealth(),
    retry: 1,
    refetchInterval: 30_000,
  });

  if (isPending) {
    return (
      <Badge tone="neutral">
        <span aria-hidden="true" className="pos-pulse-dot size-1.5 rounded-full bg-muted" />
        Checking API
      </Badge>
    );
  }

  if (isError) {
    return (
      <Badge tone="danger">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-danger" />
        API unreachable
      </Badge>
    );
  }

  return (
    <Badge tone="success">
      <span aria-hidden="true" className="pos-pulse-dot size-1.5 rounded-full bg-success" />
      API {data.status}
    </Badge>
  );
}
