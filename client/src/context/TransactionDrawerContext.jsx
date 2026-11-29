import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { TransactionDrawer } from '@/components/TransactionDrawer';

const Ctx = createContext(null);

/** Lets any page open the Add/Edit transaction drawer: const { openNew, openEdit } = useTransactionDrawer() */
export function TransactionDrawerProvider({ children }) {
  const [state, setState] = useState({ open: false, tx: null, type: 'expense', key: 0 });

  const openNew = useCallback((type = 'expense') => setState((s) => ({ open: true, tx: null, type, key: s.key + 1 })), []);
  const openEdit = useCallback((tx) => setState((s) => ({ open: true, tx, type: tx.type, key: s.key + 1 })), []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);

  const value = useMemo(() => ({ openNew, openEdit }), [openNew, openEdit]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {/* `key` resets the form each time the drawer opens */}
      <TransactionDrawer key={state.key} open={state.open} tx={state.tx} initialType={state.type} onClose={close} />
    </Ctx.Provider>
  );
}

export function useTransactionDrawer() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTransactionDrawer must be used inside <TransactionDrawerProvider>');
  return ctx;
}
