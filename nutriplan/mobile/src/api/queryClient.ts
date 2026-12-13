import { QueryClient } from '@tanstack/react-query';

// The API client owns the complete retry budget. Replaying a failed query would start another 90 seconds.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15_000 } },
});
