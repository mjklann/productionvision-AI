'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Eyebrow, Tag, cx } from '@/components/ui';

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

export interface VenueUploadProps {
  file: File | null;
  onChange: (file: File | null) => void;
  maxBytes: number;
  disabled?: boolean;
}

export function VenueUpload({ file, onChange, maxBytes, disabled }: VenueUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  /** Client-side pre-check; the server validates again regardless. */
  const accept = useCallback(
    (candidate: File | undefined) => {
      if (!candidate) return;

      if (!ACCEPTED.includes(candidate.type)) {
        setError(
          `${candidate.type || 'That file type'} is not supported. Use a JPEG, PNG or WebP photograph.`,
        );
        return;
      }
      if (candidate.size > maxBytes) {
        setError(
          `That photograph is ${(candidate.size / (1024 * 1024)).toFixed(1)} MB. The limit is ${Math.round(
            maxBytes / (1024 * 1024),
          )} MB.`,
        );
        return;
      }

      setError(null);
      onChange(candidate);
    },
    [maxBytes, onChange],
  );

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragging(false);
          accept(e.dataTransfer.files[0]);
        }}
        className={cx(
          'relative border border-dashed transition-colors duration-150',
          dragging ? 'border-accent bg-panel-2' : 'border-line-strong bg-panel-2/40',
          disabled && 'opacity-60',
        )}
      >
        {previewUrl ? (
          <div className="relative">
            {/* Local object URL of a user-selected file — next/image adds nothing here. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={file?.name ? `Venue photograph: ${file.name}` : 'Selected venue photograph'}
              className="max-h-[420px] w-full object-contain"
            />
            <div className="flex items-center justify-between gap-4 border-t border-line px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm text-text">{file?.name}</p>
                <p className="text-xs text-text-dim">
                  {file ? `${(file.size / (1024 * 1024)).toFixed(1)} MB · ${file.type}` : null}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  variant="ghost"
                  type="button"
                  disabled={disabled}
                  onClick={() => inputRef.current?.click()}
                >
                  Replace
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onChange(null);
                    setError(null);
                    if (inputRef.current) inputRef.current.value = '';
                  }}
                >
                  Remove
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-4 px-6 py-20 text-center transition-colors duration-150 hover:bg-panel-2 disabled:cursor-not-allowed"
          >
            <svg
              viewBox="0 0 48 34"
              className="h-10 w-14 text-line-strong"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.25"
              aria-hidden="true"
            >
              <rect x="0.75" y="0.75" width="46.5" height="32.5" />
              <path d="M0.75 25.5 14 14l9 8 7-6 17.25 14.5" />
              <circle cx="34" cy="9" r="3.25" />
            </svg>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm text-text">Drop a venue photograph here, or click to browse</p>
              <p className="text-xs text-text-dim">
                JPEG, PNG or WebP · up to {Math.round(maxBytes / (1024 * 1024))} MB
              </p>
            </div>
          </button>
        )}

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED.join(',')}
          className="hidden"
          disabled={disabled}
          onChange={(e) => accept(e.target.files?.[0])}
        />
      </div>

      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Tag>Wide shot</Tag>
          <Tag>Even lighting</Tag>
          <Tag>Empty room</Tag>
          <Eyebrow className="normal-case tracking-normal">
            A wide, well-lit shot of the empty space gives the strongest analysis.
          </Eyebrow>
        </div>
      )}
    </div>
  );
}
