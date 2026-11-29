import { ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useWorkspace } from '@/context/WorkspaceContext';

const ROLE = { owner: 'Owner', admin: 'Admin', finance: 'Finance', member: 'Member', auditor: 'Auditor' };

/** /403 — a signed-in user opened a page their role can't use (scope §13). */
export default function NoAccess() {
  const { role, workspace, isCompany } = useWorkspace();
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="flex max-w-md flex-col items-start gap-4 rounded-3xl bg-card p-8">
        <span className="grid size-14 place-items-center rounded-[18px] bg-bad-bg text-bad-fg">
          <ShieldOff className="size-6" />
        </span>
        <div className="eyebrow">Error 403</div>
        <h1 className="m-0 text-3xl">You don't have access to this page.</h1>
        <p className="m-0 text-muted">
          {isCompany
            ? `In ${workspace?.name} you're ${role === 'admin' || role === 'auditor' || role === 'owner' ? 'an' : 'a'} ${ROLE[role] ?? role}. Ask an Admin or the Owner if you need more access.`
            : "This page isn't available in a personal workspace."}
        </p>
        <Button to="/dashboard">Back to the dashboard</Button>
      </div>
    </div>
  );
}
