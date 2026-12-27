import { ImagePlus, RefreshCw, Star, Trash2, Upload } from 'lucide-react';
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react';
import type { ProductImage } from '../../../shared/repository/entities.ts';
import { Button } from '../../../shared/ui/index.ts';
import { normalizeImageUploadMime } from '../../account/services/accountApi.ts';

export const MAX_PRODUCT_IMAGES = 8;
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_UPLOAD_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';

export interface PendingProductImage {
  id: string;
  file: File;
  previewUrl: string;
}

export function resolveImageMime(file: Pick<File, 'name' | 'type'>): string {
  return normalizeImageUploadMime(file);
}

export function formatImageSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateSelectedImageFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
): string | null {
  const mime = resolveImageMime(file);
  if (!(ALLOWED_UPLOAD_MIMES as readonly string[]).includes(mime)) {
    return `"${file.name}" is not a supported format. Please select JPG, JPEG, PNG, or WEBP images.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty. Please choose a valid image file.`;
  }
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
    return `"${file.name}" (${formatImageSize(file.size)}) exceeds the 5 MB limit.`;
  }
  return null;
}

export interface ProductImageUploaderProps {
  idPrefix: string;
  existingImages?: ProductImage[];
  pendingImages?: PendingProductImage[];
  maxImages?: number;
  disabled?: boolean;
  uploadProgress?: number | null;
  uploadLabel?: string | null;
  errorMessage?: string | null;
  onAddFiles: (files: File[]) => void;
  onValidationError?: (message: string | null) => void;
  onSetPrimaryExisting?: (imageId: number) => void;
  onReplaceExisting?: (imageId: number, file: File) => void;
  onRemoveExisting?: (imageId: number) => void;
  onSetPrimaryPending?: (pendingId: string) => void;
  onReplacePending?: (pendingId: string, file: File) => void;
  onRemovePending?: (pendingId: string) => void;
}

export function ProductImageUploader({
  idPrefix,
  existingImages = [],
  pendingImages = [],
  maxImages = MAX_PRODUCT_IMAGES,
  disabled = false,
  uploadProgress = null,
  uploadLabel = null,
  errorMessage = null,
  onAddFiles,
  onValidationError,
  onSetPrimaryExisting,
  onReplaceExisting,
  onRemoveExisting,
  onSetPrimaryPending,
  onReplacePending,
  onRemovePending,
}: ProductImageUploaderProps) {
  const addInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const sortedExisting = [...existingImages].sort(
    (a, b) => a.position - b.position || a.id - b.id,
  );
  const totalCount = sortedExisting.length + pendingImages.length;
  const remainingSlots = Math.max(0, maxImages - totalCount);
  const activeError = errorMessage ?? localError;

  const reportError = (msg: string | null) => {
    setLocalError(msg);
    onValidationError?.(msg);
  };

  const processIncomingFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const valid: File[] = [];
    const errors: string[] = [];

    for (const file of incoming) {
      const err = validateSelectedImageFile(file);
      if (err) {
        errors.push(err);
      } else {
        valid.push(file);
      }
    }

    if (valid.length > remainingSlots) {
      const kept = valid.slice(0, remainingSlots);
      errors.push(
        remainingSlots === 0
          ? `Maximum of ${maxImages} images reached. Remove an image to upload another.`
          : `Only ${remainingSlots} more image${remainingSlots === 1 ? '' : 's'} can be added (limit: ${maxImages}).`,
      );
      if (kept.length > 0) {
        onAddFiles(kept);
      }
      reportError(errors[0] ?? null);
      return;
    }

    reportError(errors[0] ?? null);
    if (valid.length > 0) {
      onAddFiles(valid);
    }
  };

  const handleAddInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      processIncomingFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && remainingSlots > 0) {
      setDragActive(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled) return;
    if (e.dataTransfer?.files?.length) {
      processIncomingFiles(e.dataTransfer.files);
    }
  };

  const handleReplaceFile = (
    fileList: FileList | null,
    callback: (file: File) => void,
  ) => {
    const file = fileList?.[0];
    if (!file) return;
    const err = validateSelectedImageFile(file);
    if (err) {
      reportError(err);
      return;
    }
    reportError(null);
    callback(file);
  };

  const inputId = `${idPrefix}-image-upload-input`;

  return (
    <section
      aria-labelledby={`${idPrefix}-images-heading`}
      className="space-y-3 rounded-[6px] border border-line bg-cream/60 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3
            id={`${idPrefix}-images-heading`}
            className="text-sm font-semibold text-wine"
          >
            Upload Product Images
          </h3>
          <p className="text-[11px] text-muted">
            JPG, JPEG, PNG or WEBP · Up to 5 MB each · First image is the primary photo
          </p>
        </div>
        <span className="text-[11px] font-semibold tabular-nums text-sage-ink">
          {totalCount} / {maxImages} images
        </span>
      </div>

      <div
        role="region"
        aria-label="Product image drop zone"
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={[
          'flex flex-col items-center justify-center rounded-[6px] border-2 border-dashed px-4 py-6 text-center transition duration-300 ease-[var(--msc-ease-out)]',
          dragActive
            ? 'scale-[1.01] border-wine bg-sage-light/70'
            : 'border-line bg-surface hover:border-wine/50',
          disabled || remainingSlots === 0 ? 'opacity-70' : '',
        ].join(' ')}
      >
        <input
          ref={addInputRef}
          id={inputId}
          type="file"
          multiple
          accept={ACCEPT_ATTR}
          disabled={disabled || remainingSlots === 0}
          onChange={handleAddInputChange}
          className="sr-only"
        />
        <span className="grid h-11 w-11 place-items-center rounded-full bg-cream text-wine">
          <ImagePlus size={22} aria-hidden="true" />
        </span>
        <p className="mt-2.5 text-xs font-semibold text-deep">
          {remainingSlots === 0
            ? 'Maximum of 8 product images reached'
            : 'Drag and drop product images here'}
        </p>
        <p className="mt-0.5 text-[11px] text-muted">
          or select one or more photos from your device gallery or files
        </p>
        <div className="mt-3">
          <Button
            type="button"
            variant="outline"
            disabled={disabled || remainingSlots === 0}
            onClick={() => addInputRef.current?.click()}
            className="gap-1.5"
          >
            <Upload size={14} aria-hidden="true" />
            <span>Browse Images</span>
          </Button>
        </div>
      </div>

      {activeError ? (
        <div
          role="alert"
          className="rounded-[3px] border border-danger/30 bg-[#fae8e7] px-3 py-2 text-xs font-medium text-danger"
        >
          {activeError}
        </div>
      ) : null}

      {uploadProgress !== null ? (
        <div className="space-y-1.5 rounded-[4px] border border-sage-ink/20 bg-sage-light px-3 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-deep">
            <span>{uploadLabel || 'Uploading images...'}</span>
            <span className="tabular-nums">{Math.max(0, Math.min(100, Math.round(uploadProgress)))}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={uploadLabel || 'Image upload progress'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.max(0, Math.min(100, Math.round(uploadProgress)))}
            className="h-2 w-full overflow-hidden rounded-full bg-surface"
          >
            <div
              className="h-full rounded-full bg-wine transition-all duration-300 ease-[var(--msc-ease-out)]"
              style={{ width: `${Math.max(0, Math.min(100, Math.round(uploadProgress)))}%` }}
            />
          </div>
        </div>
      ) : null}

      {totalCount > 0 ? (
        <div className="msc-stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
          {sortedExisting.map((img, idx) => {
            const isPrimary = idx === 0;
            const replaceInputId = `${idPrefix}-replace-existing-${img.id}`;
            return (
              <div
                key={`existing-${img.id}`}
                className="overflow-hidden rounded-[6px] border border-line bg-surface"
              >
                <div className="relative aspect-[3/4] bg-cream">
                  <img
                    src={img.url}
                    alt={`Product image ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  {isPrimary ? (
                    <span className="absolute left-1.5 top-1.5 rounded-[3px] bg-wine px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.4px] text-white">
                      Primary
                    </span>
                  ) : null}
                </div>
                <div className="space-y-1.5 p-2">
                  {!isPrimary && onSetPrimaryExisting ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onSetPrimaryExisting(img.id)}
                      className="inline-flex w-full items-center justify-center gap-1 rounded-[3px] border border-line bg-cream px-2 py-1 text-[10px] font-semibold text-deep transition hover:border-wine hover:text-wine disabled:opacity-50"
                    >
                      <Star size={11} aria-hidden="true" />
                      <span>Set primary</span>
                    </button>
                  ) : (
                    <p className="py-1 text-center text-[10px] font-medium text-sage-ink">
                      Main listing photo
                    </p>
                  )}
                  <div className="flex gap-1">
                    {onReplaceExisting ? (
                      <>
                        <input
                          id={replaceInputId}
                          type="file"
                          accept={ACCEPT_ATTR}
                          disabled={disabled}
                          className="sr-only"
                          onChange={(e) => {
                            handleReplaceFile(e.target.files, (file) =>
                              onReplaceExisting(img.id, file),
                            );
                            e.target.value = '';
                          }}
                        />
                        <label
                          htmlFor={replaceInputId}
                          className={[
                            'inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-[3px] border border-line px-1.5 py-1 text-[10px] font-semibold text-deep transition hover:border-wine hover:text-wine',
                            disabled ? 'pointer-events-none opacity-50' : '',
                          ].join(' ')}
                        >
                          <RefreshCw size={11} aria-hidden="true" />
                          <span>Replace</span>
                        </label>
                      </>
                    ) : null}
                    {onRemoveExisting ? (
                      <button
                        type="button"
                        aria-label={`Delete product image ${idx + 1}`}
                        disabled={disabled}
                        onClick={() => onRemoveExisting(img.id)}
                        className="inline-flex items-center justify-center rounded-[3px] border border-danger/30 px-2 py-1 text-[10px] font-semibold text-danger transition hover:bg-[#fae8e7] disabled:opacity-50"
                      >
                        <Trash2 size={11} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}

          {pendingImages.map((item, idx) => {
            const overallIdx = sortedExisting.length + idx;
            const isPrimary = overallIdx === 0;
            const replaceInputId = `${idPrefix}-replace-pending-${item.id}`;
            return (
              <div
                key={`pending-${item.id}`}
                className="overflow-hidden rounded-[6px] border border-line bg-surface"
              >
                <div className="relative aspect-[3/4] bg-cream">
                  <img
                    src={item.previewUrl}
                    alt={`Selected preview ${item.file.name}`}
                    className="h-full w-full object-cover"
                  />
                  {isPrimary ? (
                    <span className="absolute left-1.5 top-1.5 rounded-[3px] bg-wine px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.4px] text-white">
                      Primary
                    </span>
                  ) : null}
                </div>
                <div className="space-y-1.5 p-2">
                  <p className="truncate text-[10px] font-medium text-deep" title={item.file.name}>
                    {item.file.name}
                  </p>
                  <p className="text-[10px] tabular-nums text-muted">
                    {formatImageSize(item.file.size)}
                  </p>
                  {!isPrimary && sortedExisting.length === 0 && onSetPrimaryPending ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onSetPrimaryPending(item.id)}
                      className="inline-flex w-full items-center justify-center gap-1 rounded-[3px] border border-line bg-cream px-2 py-1 text-[10px] font-semibold text-deep transition hover:border-wine hover:text-wine disabled:opacity-50"
                    >
                      <Star size={11} aria-hidden="true" />
                      <span>Set primary</span>
                    </button>
                  ) : null}
                  <div className="flex gap-1">
                    {onReplacePending ? (
                      <>
                        <input
                          id={replaceInputId}
                          type="file"
                          accept={ACCEPT_ATTR}
                          disabled={disabled}
                          className="sr-only"
                          onChange={(e) => {
                            handleReplaceFile(e.target.files, (file) =>
                              onReplacePending(item.id, file),
                            );
                            e.target.value = '';
                          }}
                        />
                        <label
                          htmlFor={replaceInputId}
                          className={[
                            'inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-[3px] border border-line px-1.5 py-1 text-[10px] font-semibold text-deep transition hover:border-wine hover:text-wine',
                            disabled ? 'pointer-events-none opacity-50' : '',
                          ].join(' ')}
                        >
                          <RefreshCw size={11} aria-hidden="true" />
                          <span>Replace</span>
                        </label>
                      </>
                    ) : null}
                    {onRemovePending ? (
                      <button
                        type="button"
                        aria-label={`Remove ${item.file.name}`}
                        disabled={disabled}
                        onClick={() => onRemovePending(item.id)}
                        className="inline-flex items-center justify-center rounded-[3px] border border-danger/30 px-2 py-1 text-[10px] font-semibold text-danger transition hover:bg-[#fae8e7] disabled:opacity-50"
                      >
                        <Trash2 size={11} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
