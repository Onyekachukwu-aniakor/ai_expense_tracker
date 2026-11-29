import { useRef, useState } from 'react';
import { Camera, FileText, Paperclip, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useUploadUrls } from '@/api/workspace';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { uploadFile } from '@/lib/uploads';
import { Spinner } from './ui/Spinner';

/** Thumbnail of a stored receipt (photo or PDF); opens the full file in a new tab. */
export function ReceiptPreview({ uploadId, className }) {
  const { data, isPending, isError } = useUploadUrls(uploadId);
  if (!uploadId) return null;
  if (isPending) return <div className={cn('grid h-28 w-24 place-items-center rounded-xl bg-soft', className)}><Spinner className="size-4" /></div>;
  if (isError) return <div className={cn('rounded-xl bg-bad-bg px-3 py-2 text-xs text-bad-fg', className)}>Receipt unavailable</div>;
  const pdf = data.upload.format === 'pdf';
  return (
    <a
      href={data.url}
      target="_blank"
      rel="noreferrer"
      className={cn('group relative block h-28 w-24 overflow-hidden rounded-xl border border-line bg-soft', className)}
      aria-label={`Open receipt (${pdf ? 'PDF' : 'photo'}) in a new tab`}
    >
      {data.thumbnailUrl && !pdf ? (
        <img src={data.thumbnailUrl} alt="Receipt" className="size-full object-cover transition group-hover:scale-105" loading="lazy" />
      ) : (
        <span className="grid size-full place-items-center text-muted">
          <span className="flex flex-col items-center gap-1 text-xs">
            <FileText className="size-7" />
            PDF
          </span>
        </span>
      )}
    </a>
  );
}

/**
 * Attach a receipt: take a photo with the phone camera, or choose a photo/PDF.
 * `value` is the upload id; `onChange(id | null)`.
 */
export function ReceiptField({ value, onChange, required, error, hint }) {
  const { workspaceId } = useWorkspace();
  const camera = useRef(null);
  const picker = useRef(null);
  const [busy, setBusy] = useState(false);

  const handle = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const { upload } = await uploadFile(file, { kind: 'receipt', workspaceId });
      onChange(upload.id);
      toast.success('Receipt attached');
    } catch (err) {
      toast.error(err.message ?? 'Upload failed');
    } finally {
      setBusy(false);
      if (camera.current) camera.current.value = '';
      if (picker.current) picker.current.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-[13px] font-medium text-text2">
        <Paperclip className="size-3.5" />
        Receipt {required ? <span className="text-bad-fg">(required)</span> : <span className="font-normal text-muted2">(optional)</span>}
      </span>
      {value ? (
        <div className="flex items-end gap-3">
          <ReceiptPreview uploadId={value} />
          <button type="button" onClick={() => onChange(null)} className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-muted hover:bg-soft hover:text-text">
            <X className="size-3.5" /> Remove
          </button>
        </div>
      ) : (
        <div
          className={cn('flex flex-wrap items-center gap-2 rounded-2xl border-[1.5px] border-dashed p-3', error ? 'border-bad-fg' : 'border-line2')}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handle(e.dataTransfer.files[0]);
          }}
        >
          {busy ? (
            <span className="flex items-center gap-2 text-sm text-muted">
              <Spinner className="size-4" /> Uploading…
            </span>
          ) : (
            <>
              <button type="button" onClick={() => camera.current?.click()} className="flex items-center gap-1.5 rounded-full bg-soft px-3.5 py-2 text-[13px] font-medium hover:bg-seg">
                <Camera className="size-4" /> Take photo
              </button>
              <button type="button" onClick={() => picker.current?.click()} className="flex items-center gap-1.5 rounded-full bg-soft px-3.5 py-2 text-[13px] font-medium hover:bg-seg">
                <Upload className="size-4" /> Choose file
              </button>
              <span className="text-xs text-muted2">Photo or PDF, or drop it here</span>
            </>
          )}
        </div>
      )}
      {/* capture="environment" opens the back camera on phones; desktops fall back to a file picker. */}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take a photo of the receipt" onChange={(e) => handle(e.target.files[0])} />
      <input ref={picker} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label="Choose a receipt file" onChange={(e) => handle(e.target.files[0])} />
      {(error || hint) && <p className={cn('text-xs', error ? 'text-bad-fg' : 'text-muted2')} role={error ? 'alert' : undefined}>{error || hint}</p>}
    </div>
  );
}
