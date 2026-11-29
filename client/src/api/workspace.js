import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

// Every workspace query key starts with ['w', workspaceId], so switching workspace
// never shows the previous workspace's data, and one invalidation refreshes it all.

const get = (url, params) => api.get(url, { params }).then((r) => r.data);

/** Refreshes everything in the current workspace (totals, budgets and alerts all depend on transactions). */
function useInvalidateWorkspace() {
  const qc = useQueryClient();
  const { workspaceId } = useWorkspace();
  return () => qc.invalidateQueries({ queryKey: ['w', workspaceId] });
}

function useWsMutation(fn, options = {}) {
  const { workspaceId } = useWorkspace();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (vars) => fn(`/w/${workspaceId}`, vars).then((r) => r.data),
    ...options,
    // Refetch in the background rather than awaiting it: if the change removes the
    // item from a list (e.g. approving it), its component unmounts on refetch and
    // TanStack would then skip the caller's mutate(…, { onSuccess }) toast.
    onSuccess: (...args) => {
      invalidate();
      return options.onSuccess?.(...args);
    },
  });
}

// ── Dashboard ────────────────────────────────────────────────────────────────
export function useDashboard(range) {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'dashboard', range ?? {}],
    queryFn: () => get(`/w/${workspaceId}/dashboard`, range),
    placeholderData: keepPreviousData,
    enabled: !!workspaceId,
  });
}

// ── Transactions ─────────────────────────────────────────────────────────────
export function useTransactions(filters) {
  const { workspaceId } = useWorkspace();
  return useInfiniteQuery({
    queryKey: ['w', workspaceId, 'transactions', filters],
    queryFn: ({ pageParam }) => get(`/w/${workspaceId}/transactions`, { ...filters, page: pageParam, limit: 30 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: !!workspaceId,
  });
}

/** Tags used on transactions the user can see (suggestions in the filter panel). */
export function useTags({ enabled = true } = {}) {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'tags'],
    queryFn: () => get(`/w/${workspaceId}/transactions/tags`).then((d) => d.tags),
    enabled: !!workspaceId && enabled,
    staleTime: 5 * 60_000,
  });
}

export const useCreateTransaction = (o) => useWsMutation((base, body) => api.post(`${base}/transactions`, body), o);
export const useUpdateTransaction = (o) => useWsMutation((base, { id, ...body }) => api.patch(`${base}/transactions/${id}`, body), o);
export const useDeleteTransaction = (o) => useWsMutation((base, id) => api.delete(`${base}/transactions/${id}`), o);
export const useRestoreTransaction = (o) => useWsMutation((base, id) => api.post(`${base}/transactions/${id}/restore`), o);

// ── Categories ───────────────────────────────────────────────────────────────
export function useCategories(params = {}) {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'categories', params],
    queryFn: () => get(`/w/${workspaceId}/categories`, params).then((d) => d.categories),
    enabled: !!workspaceId,
    staleTime: 5 * 60_000,
  });
}
export const useCreateCategory = (o) => useWsMutation((base, body) => api.post(`${base}/categories`, body), o);
export const useUpdateCategory = (o) => useWsMutation((base, { id, ...body }) => api.patch(`${base}/categories/${id}`, body), o);

// ── Accounts (Individual; Company: Owner, Admin, Finance, Auditor) ───────────
export function useAccounts({ enabled = true } = {}) {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'accounts'],
    queryFn: () => get(`/w/${workspaceId}/accounts`), // { accounts, totalBalance }
    enabled: !!workspaceId && enabled,
  });
}
export const useCreateAccount = (o) => useWsMutation((base, body) => api.post(`${base}/accounts`, body), o);
export const useUpdateAccount = (o) => useWsMutation((base, { id, ...body }) => api.patch(`${base}/accounts/${id}`, body), o);

// ── Budgets ──────────────────────────────────────────────────────────────────
export function useBudgets() {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'budgets'],
    queryFn: () => get(`/w/${workspaceId}/budgets`).then((d) => d.budgets),
    enabled: !!workspaceId,
  });
}
export const useCreateBudget = (o) => useWsMutation((base, body) => api.post(`${base}/budgets`, body), o);
export const useUpdateBudget = (o) => useWsMutation((base, { id, ...body }) => api.patch(`${base}/budgets/${id}`, body), o);
export const useDeleteBudget = (o) => useWsMutation((base, id) => api.delete(`${base}/budgets/${id}`), o);

// ── Notifications ────────────────────────────────────────────────────────────
export function useNotifications(params = {}) {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'notifications', params],
    queryFn: () => get(`/w/${workspaceId}/notifications`, params), // { notifications, unreadCount }
    enabled: !!workspaceId,
    refetchInterval: 60_000,
  });
}
export const useMarkNotificationsRead = (o) => useWsMutation((base, body) => api.post(`${base}/notifications/read`, body), o);

// ── Approvals ────────────────────────────────────────────────────────────────
export function useApprovals() {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'approvals'],
    queryFn: () => get(`/w/${workspaceId}/approvals`), // { items, counts }
    enabled: !!workspaceId,
  });
}
export const useApprovalAction = (o) => useWsMutation((base, { id, action, ...body }) => api.post(`${base}/approvals/${id}/${action}`, body), o);
export const useBulkApprove = (o) => useWsMutation((base, body) => api.post(`${base}/approvals/bulk-approve`, body), o);
export const useSubmitTransaction = (o) => useWsMutation((base, id) => api.post(`${base}/transactions/${id}/submit`), o);
export const useWithdrawTransaction = (o) => useWsMutation((base, id) => api.post(`${base}/transactions/${id}/withdraw`), o);

/** Approval history of an expense (kind 'transaction') or recurring rule (kind 'recurring'). */
export function useTimeline(kind, id) {
  const { workspaceId } = useWorkspace();
  const path = kind === 'recurring' ? 'recurring' : 'transactions';
  return useQuery({
    queryKey: ['w', workspaceId, 'timeline', kind, id],
    queryFn: () => get(`/w/${workspaceId}/${path}/${id}/timeline`),
    enabled: !!workspaceId && !!id,
  });
}

// ── Recurring ────────────────────────────────────────────────────────────────
export function useRecurring() {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'recurring'],
    queryFn: () => get(`/w/${workspaceId}/recurring`), // { rules, upcoming, monthlyExpenses, monthlyIncome }
    enabled: !!workspaceId,
  });
}
export const useCreateRecurring = (o) => useWsMutation((base, body) => api.post(`${base}/recurring`, body), o);
export const useUpdateRecurring = (o) => useWsMutation((base, { id, ...body }) => api.patch(`${base}/recurring/${id}`, body), o);
export const useDeleteRecurring = (o) => useWsMutation((base, id) => api.delete(`${base}/recurring/${id}`), o);
export const useRecurringAction = (o) => useWsMutation((base, { id, action, ...body }) => api.post(`${base}/recurring/${id}/${action}`, body), o);

// ── Reimbursements ───────────────────────────────────────────────────────────
export function useReimbursements(status = 'outstanding') {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'reimbursements', status],
    queryFn: () => get(`/w/${workspaceId}/reimbursements`, { status }), // { groups, totals }
    enabled: !!workspaceId,
  });
}
export const useMarkReimbursed = (o) => useWsMutation((base, body) => api.post(`${base}/reimbursements/mark`, body), o);

// ── Reports ──────────────────────────────────────────────────────────────────
export function useSummaryReport(params) {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'reports', 'summary', params],
    queryFn: () => get(`/w/${workspaceId}/reports/summary`, params),
    placeholderData: keepPreviousData,
    enabled: !!workspaceId,
  });
}
export function useApprovalsReport(params, { enabled = true } = {}) {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'reports', 'approvals', params],
    queryFn: () => get(`/w/${workspaceId}/reports/approvals`, params),
    placeholderData: keepPreviousData,
    enabled: !!workspaceId && enabled,
  });
}
/** Same-origin link, so the session cookie goes with it and the browser downloads the file. */
export function useExportUrl() {
  const { workspaceId } = useWorkspace();
  return (filters = {}) => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '' && v != null)).toString();
    return `${api.defaults.baseURL}/w/${workspaceId}/export/transactions.csv${qs ? `?${qs}` : ''}`;
  };
}

// ── Import ───────────────────────────────────────────────────────────────────
export const useImportPreview = () => {
  const { workspaceId } = useWorkspace();
  return useMutation({ mutationFn: (body) => api.post(`/w/${workspaceId}/import/preview`, body).then((r) => r.data) });
};
export const useImportCommit = (o) => useWsMutation((base, body) => api.post(`${base}/import/commit`, body), o);

// ── Members, invites, cost centres ───────────────────────────────────────────
export function useMembers({ enabled = true } = {}) {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'members'],
    queryFn: () => get(`/w/${workspaceId}/members`), // { members, invites }
    enabled: !!workspaceId && enabled,
  });
}
export const useUpdateMember = (o) => useWsMutation((base, { id, ...body }) => api.patch(`${base}/members/${id}`, body), o);
export const useRemoveMember = (o) => useWsMutation((base, id) => api.delete(`${base}/members/${id}`), o);
export const useCreateInvite = (o) => useWsMutation((base, body) => api.post(`${base}/invites`, body), o);
export const useRevokeInvite = (o) => useWsMutation((base, id) => api.delete(`${base}/invites/${id}`), o);

export function useCostCentres({ enabled = true } = {}) {
  const { workspaceId, isCompany } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'cost-centres'],
    queryFn: () => get(`/w/${workspaceId}/cost-centres`).then((d) => d.costCentres),
    enabled: !!workspaceId && isCompany && enabled,
    staleTime: 5 * 60_000,
  });
}
export const useCreateCostCentre = (o) => useWsMutation((base, body) => api.post(`${base}/cost-centres`, body), o);
export const useUpdateCostCentre = (o) => useWsMutation((base, { id, ...body }) => api.patch(`${base}/cost-centres/${id}`, body), o);

// ── Uploads (receipts, logos, profile photos) ────────────────────────────────
/** View URLs for a stored file: { upload, url, thumbnailUrl }. Cloudinary URLs expire after an hour. */
export function useUploadUrls(uploadId) {
  return useQuery({
    queryKey: ['upload', uploadId],
    queryFn: () => get(`/uploads/${uploadId}`),
    enabled: !!uploadId,
    staleTime: 30 * 60_000,
  });
}

// ── Reversals, audit log, ownership ──────────────────────────────────────────
export const useReverseTransaction = (o) => useWsMutation((base, { id, ...body }) => api.post(`${base}/transactions/${id}/reverse`, body), o);

export function useAuditLog(entity) {
  const { workspaceId } = useWorkspace();
  return useInfiniteQuery({
    queryKey: ['w', workspaceId, 'audit-log', entity ?? 'all'],
    queryFn: ({ pageParam }) => get(`/w/${workspaceId}/audit-log`, { ...(entity && { entity }), ...(pageParam && { before: pageParam }), limit: 40 }),
    initialPageParam: null,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    enabled: !!workspaceId,
  });
}

/** Ownership changes the user's role, so ['me'] (workspace list + roles) is refreshed too. */
function useOwnershipMutation(fn) {
  const qc = useQueryClient();
  return useWsMutation(fn, { onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }) });
}
export const useRequestOwnershipTransfer = () => useOwnershipMutation((base, userId) => api.post(`${base}/transfer-ownership`, { userId }));
export const useAcceptOwnershipTransfer = () => useOwnershipMutation((base) => api.post(`${base}/transfer-ownership/accept`));
export const useCancelOwnershipTransfer = () => useOwnershipMutation((base) => api.delete(`${base}/transfer-ownership`));

export function useDeleteWorkspace() {
  const qc = useQueryClient();
  const { workspaceId } = useWorkspace();
  return useMutation({
    mutationFn: () => api.delete(`/w/${workspaceId}`).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }),
  });
}

// ── Workspace settings ───────────────────────────────────────────────────────
export function useWorkspaceDetails() {
  const { workspaceId } = useWorkspace();
  return useQuery({
    queryKey: ['w', workspaceId, 'details'],
    queryFn: () => get(`/w/${workspaceId}`), // { workspace, role, membership, isLineManager, directReports, pendingApprovals }
    enabled: !!workspaceId,
  });
}
/** Name, accent and logo also live in the ['me'] workspace list, so refresh that too. */
export function useUpdateWorkspace(o = {}) {
  const qc = useQueryClient();
  return useWsMutation((base, body) => api.patch(base, body), {
    ...o,
    onSuccess: (...args) => {
      qc.invalidateQueries({ queryKey: ['me'] });
      return o.onSuccess?.(...args);
    },
  });
}
