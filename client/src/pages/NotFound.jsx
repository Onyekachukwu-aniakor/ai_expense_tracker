import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/Logo';

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="flex max-w-sm flex-col items-start gap-4">
        <Logo />
        <div className="eyebrow mt-6">Error 404</div>
        <h1 className="m-0 text-4xl">This page doesn't exist.</h1>
        <p className="text-muted">The link may be old, or the page may have moved.</p>
        <Button size="lg" to="/">
          Take me home
        </Button>
      </div>
    </div>
  );
}
