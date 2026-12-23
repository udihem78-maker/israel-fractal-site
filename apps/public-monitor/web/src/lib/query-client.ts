import { QueryClient } from "@tanstack/react-query";
import { getGetPublicSnapshotQueryKey } from "@workspace/api-client-react";

export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 300000, refetchInterval: 300000, refetchOnWindowFocus: true } },
  });
  // A cold failure must settle even when navigation mounts another observer.
  // Keep normal bounded retries, polling, focus recovery and manual refetch.
  client.setQueryDefaults(getGetPublicSnapshotQueryKey(), { retryOnMount: false });
  return client;
}
