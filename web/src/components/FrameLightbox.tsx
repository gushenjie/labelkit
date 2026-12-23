"use client";

import { useCallback, useEffect } from "react";
import { api, Frame } from "@/lib/api";
import { FRAME_STATUS_SIMPLE } from "@/lib/status";
import { Icon } from "@/components/Icon";

type Props = {
  open: boolean;
  frames: Frame[];
  index: number;
  projectId: string;
  onClose: () => void;
  onIndexChange: (index: number) => void;
  onReview?: (frame: Frame) => void;
  reviewLabel?: string;
};

function frameStatusTone(status: string): "success" | "danger" | "info" | "muted" {
  if (status === "human_ok" || status === "no_target" || status === "auto_ok") return "success";
  if (status === "human_wrong") return "danger";
  if (status === "needs_human" || status === "llm_labeled" || status === "auto_fixed") return "info";
  return "muted";
}

export function FrameLightbox({
  open,
  frames,
  index,
  projectId,
  onClose,
  onIndexChange,
  onReview,
  reviewLabel = "进入标注复核",
}: Props) {
  const frame = frames[index];
  const total = frames.length;

  const goPrev = useCallback(() => {
    if (total === 0) return;
    onIndexChange((index - 1 + total) % total);
  }, [index, total, onIndexChange]);

  const goNext = useCallback(() => {
    if (total === 0) return;
    onIndexChange((index + 1) % total);
  }, [index, total, onIndexChange]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, goPrev, goNext]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!open || !frame) return null;

  const statusLabel = FRAME_STATUS_SIMPLE[frame.status] ?? frame.status;
  const statusTone = frameStatusTone(frame.status);

  return (
    <div
      className="modal-backdrop frame-lightbox-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="标注图片预览"
    >
      <div
        className="frame-lightbox"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="frame-lightbox__head">
          <div className="frame-lightbox__title">
            <strong title={frame.filename}>{frame.filename}</strong>
            <div className="frame-lightbox__meta">
              <span>
                {index + 1} / {total}
              </span>
              <span className={`status-badge status-badge--${statusTone}`}>
                <span className="status-badge__dot" aria-hidden="true" />
                {statusLabel}
              </span>
              {frame.annotations.length > 0 && (
                <span>{frame.annotations.length} 个框</span>
              )}
            </div>
          </div>
          <div className="frame-lightbox__actions">
            {onReview && (
              <button type="button" className="btn-primary" onClick={() => onReview(frame)}>
                {reviewLabel}
              </button>
            )}
            <button type="button" className="modal-close-button" onClick={onClose} aria-label="关闭">
              <Icon name="x" size={18} />
            </button>
          </div>
        </header>

        <div className="frame-lightbox__stage">
          {total > 1 && (
            <button
              type="button"
              className="frame-lightbox__nav frame-lightbox__nav--prev"
              onClick={goPrev}
              aria-label="上一张"
            >
              <Icon name="chevron-left" size={22} />
            </button>
          )}
          <img
            src={api.frameImageUrl(projectId, frame.id, true)}
            alt={frame.filename}
            className="frame-lightbox__image"
          />
          {total > 1 && (
            <button
              type="button"
              className="frame-lightbox__nav frame-lightbox__nav--next"
              onClick={goNext}
              aria-label="下一张"
            >
              <Icon name="chevron-right" size={22} />
            </button>
          )}
        </div>

        {total > 1 && (
          <footer className="frame-lightbox__foot">
            ← → 翻页 · Esc 关闭
          </footer>
        )}
      </div>
    </div>
  );
}
