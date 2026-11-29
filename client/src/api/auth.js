import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';

/** The signed-in user and their workspaces, or null when signed out. */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        const { data } = await api.get('/me');
        return data; // { user, workspaces }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
  });
}

/**
 * Replaces the signed-in user and drops every other cached query. The ['me'] query
 * is updated, never removed: <WorkspaceProvider> stays mounted and keeps observing
 * it, so removing it (e.g. with queryClient.clear()) would leave it on stale data.
 */
export function resetSession(qc, me) {
  qc.setQueryData(['me'], me);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
}

/** Login and demo both return `{ user, workspaces }`. */
function useSignedIn() {
  const qc = useQueryClient();
  return ({ user, workspaces }) => resetSession(qc, { user, workspaces });
}

export function useLogin() {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: (body) => api.post('/auth/login', body).then((r) => r.data),
    onSuccess: signedIn,
  });
}

export function useStartDemo() {
  const signedIn = useSignedIn();
  return useMutation({
    mutationFn: () => api.post('/demo/start').then((r) => r.data),
    onSuccess: signedIn,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/auth/logout').then((r) => r.data),
    onSettled: () => resetSession(qc, null),
  });
}

export function useLogoutAll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/auth/logout-all').then((r) => r.data),
    onSuccess: () => resetSession(qc, null),
  });
}

export const useRegister = () =>
  useMutation({ mutationFn: (body) => api.post('/auth/register', body).then((r) => r.data) });

export const useVerifyEmail = () =>
  useMutation({ mutationFn: (token) => api.post('/auth/verify-email', { token }).then((r) => r.data), onError: () => {} });

export const useResendVerification = () =>
  useMutation({ mutationFn: (email) => api.post('/auth/resend-verification', { email }).then((r) => r.data) });

export const useForgotPassword = () =>
  useMutation({ mutationFn: (email) => api.post('/auth/forgot-password', { email }).then((r) => r.data) });

export const useResetPassword = () =>
  useMutation({ mutationFn: (body) => api.post('/auth/reset-password', body).then((r) => r.data) });

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api.patch('/me', body).then((r) => r.data),
    onSuccess: ({ user }) => qc.setQueryData(['me'], (old) => (old ? { ...old, user } : old)),
  });
}

/** Public preview of an invite link (who invited you to what). */
export function useInvitePreview(token) {
  return useQuery({
    queryKey: ['invite', token],
    queryFn: () => api.get(`/invites/${token}`).then((r) => r.data.invite),
    enabled: !!token,
    retry: false,
  });
}

export function useAcceptInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token) => api.post(`/invites/${token}/accept`).then((r) => r.data),
    // Keep the invite preview cached: refetching an accepted invite returns 400 and would flash an error.
    onSuccess: ({ user, workspaces }) => {
      qc.setQueryData(['me'], { user, workspaces });
      qc.removeQueries({ queryKey: ['w'] });
    },
  });
}

/** Company demo: sign in as another identity (member | line_manager | finance). */
export function useSwitchDemoRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (role) => api.post('/demo/switch-role', { role }).then((r) => r.data),
    onSuccess: ({ user, workspaces }) => resetSession(qc, { user, workspaces }),
  });
}

export function useDeleteMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (password) => api.delete('/me', { data: { password } }).then((r) => r.data),
    onSuccess: () => resetSession(qc, null),
    onError: () => {}, // the form shows the reason
  });
}

export const useChangePassword = () =>
  useMutation({ mutationFn: (body) => api.post('/me/password', body).then((r) => r.data) });
