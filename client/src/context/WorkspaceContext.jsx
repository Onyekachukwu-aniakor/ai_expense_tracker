import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useMe } from '@/api/auth';

const WorkspaceContext = createContext(null);

/** Accent colours a workspace can pick (Settings). All light enough for dark text on top. */
export const ACCENTS = {
  lime: { label: 'Lime', hex: '#d4f25a' },
  sky: { label: 'Sky', hex: '#7dd3fc' },
  violet: { label: 'Violet', hex: '#c4b5fd' },
  orange: { label: 'Orange', hex: '#fdba74' },
  mint: { label: 'Mint', hex: '#86efac' },
  pink: { label: 'Pink', hex: '#f9a8d4' },
};

// Same role groups as server/src/middleware/workspace.js (scope §4).
const SEES_EVERYTHING = ['owner', 'admin', 'finance', 'auditor'];
const MANAGES_MONEY = ['owner', 'admin', 'finance'];
const MANAGES_SETTINGS = ['owner', 'admin'];

/**
 * The current workspace (the user's last-used one) and what their role allows.
 * The server enforces every rule; these flags only decide what the UI offers.
 */
export function WorkspaceProvider({ children }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const workspaces = useMemo(() => me?.workspaces ?? [], [me]);
  const user = me?.user ?? null;

  const current = workspaces.find((w) => w.id === user?.lastWorkspaceId) ?? workspaces[0] ?? null;

  // The workspace's accent colour themes buttons, highlights and charts.
  const accent = (ACCENTS[current?.accentColor] ?? ACCENTS.lime).hex;
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent);
  }, [accent]);

  const saveLastWorkspace = useMutation({
    mutationFn: (id) => api.patch('/me', { lastWorkspaceId: id }).then((r) => r.data),
  });

  const switchWorkspace = useCallback(
    (id) => {
      // Switch instantly; remember the choice on the server in the background.
      qc.setQueryData(['me'], (old) => (old ? { ...old, user: { ...old.user, lastWorkspaceId: id } } : old));
      saveLastWorkspace.mutate(id);
    },
    [qc, saveLastWorkspace],
  );

  const createWorkspace = useMutation({
    mutationFn: (body) => api.post('/workspaces', body).then((r) => r.data),
    onSuccess: async ({ workspace }) => {
      await qc.invalidateQueries({ queryKey: ['me'] });
      switchWorkspace(workspace.id);
    },
  });

  const value = useMemo(() => {
    const role = current?.role ?? null;
    const isCompany = current?.type === 'company';
    return {
      user,
      workspaces,
      workspace: current,
      workspaceId: current?.id ?? null,
      role,
      isCompany,
      isDemo: !!user?.isDemo,
      seesMoney: !isCompany || SEES_EVERYTHING.includes(role),
      managesMoney: !isCompany || MANAGES_MONEY.includes(role),
      managesSettings: !isCompany || MANAGES_SETTINGS.includes(role),
      canWrite: role !== 'auditor',
      switchWorkspace,
      createWorkspace,
    };
  }, [current, user, workspaces, switchWorkspace, createWorkspace]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return ctx;
}
