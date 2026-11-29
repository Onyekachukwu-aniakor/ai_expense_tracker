import { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, setUnauthorizedHandler } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      // Don't retry client errors (401/403/404/422…); retry network and 5xx once.
      retry: (count, err) => count < 1 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
    },
    mutations: {
      // Mutations without their own onError still tell the user what went wrong.
      onError: (err) => toast.error(err.message),
    },
  },
});

// Session expired → mark the user signed out; <RequireAuth> then sends them to /login.
setUnauthorizedHandler(() => {
  if (queryClient.getQueryData(['me'])) {
    queryClient.setQueryData(['me'], null);
    toast.error('Your session has ended. Please sign in again.');
  }
});
