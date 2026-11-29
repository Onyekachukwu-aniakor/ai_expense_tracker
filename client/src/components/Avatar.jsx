import { useState } from 'react';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';
import { fileUrl } from '@/lib/uploads';

/** Profile photo, or initials when there's none (or it fails to load). */
export function UserAvatar({ user, className }) {
  const [failed, setFailed] = useState(false);
  const src = !failed && user?.avatarUploadId ? fileUrl(user.avatarUploadId) : null;
  return (
    <span className={cn('grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-seg text-[13px] font-semibold', className)} aria-hidden="true">
      {src ? <img src={src} alt="" className="size-full object-cover" onError={() => setFailed(true)} /> : initials(user?.firstName, user?.lastName)}
    </span>
  );
}

/** Company logo, or initials on the accent colour. */
export function WorkspaceBadge({ workspace, className }) {
  const [failed, setFailed] = useState(false);
  const src = !failed && workspace?.logoUploadId ? fileUrl(workspace.logoUploadId) : null;
  return (
    <span className={cn('grid size-6 shrink-0 place-items-center overflow-hidden rounded-full bg-lime text-[11px] font-bold text-[#0e0f0c]', className)} aria-hidden="true">
      {src ? <img src={src} alt="" className="size-full bg-white object-contain" onError={() => setFailed(true)} /> : initials(...(workspace?.name ?? '').split(' '))}
    </span>
  );
}
