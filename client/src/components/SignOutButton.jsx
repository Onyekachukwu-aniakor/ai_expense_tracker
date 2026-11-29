import { useNavigate } from 'react-router';
import { LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { useLogout } from '@/api/auth';
import { cn } from '@/lib/cn';
import { Button } from './ui/Button';

/** Ends the session (POST /api/auth/logout), clears cached data and goes to the login page. */
export function useSignOut() {
  const logout = useLogout();
  const navigate = useNavigate();
  const signOut = () =>
    logout.mutate(undefined, {
      onSettled: () => {
        toast.success('Signed out');
        navigate('/login', { replace: true });
      },
    });
  return { signOut, pending: logout.isPending };
}

/** Rail item (desktop) styled like the other rail links. */
export function RailSignOut() {
  const { signOut, pending } = useSignOut();
  return (
    <button
      type="button"
      onClick={signOut}
      disabled={pending}
      title="Sign out"
      className="relative flex w-16 flex-col items-center gap-[5px] rounded-[14px] pt-2 pb-[7px] text-muted transition hover:bg-card hover:text-bad-fg disabled:opacity-50"
    >
      <LogOut className="size-5" strokeWidth={2} />
      <span className="text-[10px] leading-none font-medium tracking-[.01em]">Sign out</span>
    </button>
  );
}

/** Regular button (Settings page, menus). */
export function SignOutButton({ className, variant = 'outline', size = 'md' }) {
  const { signOut, pending } = useSignOut();
  return (
    <Button variant={variant} size={size} onClick={signOut} loading={pending} className={cn(className)}>
      <LogOut className="size-4" />
      Sign out
    </Button>
  );
}
