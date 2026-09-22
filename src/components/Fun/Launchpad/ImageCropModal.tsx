import { Check, X, ZoomIn, ZoomOut } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "../../../contexts/LanguageContext";
import "./ImageCropModal.css";

interface ImageCropModalProps {
  file: File;
  onCancel: () => void;
  onApply: (cropped: File, previewDataUrl: string) => void;
}

interface Frame {
  zoom: number;
  x: number;
  y: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const MAX_OUTPUT = 1024;
const WHEEL_STEP = 1.08;
const BUTTON_STEP = 1.25;

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

const outputMime = (type: string) => (type === "image/jpeg" ? "image/jpeg" : "image/png");

const outputName = (name: string, mime: string) => {
  const stem = name.replace(/\.[^.]+$/, "") || "coin";
  return `${stem}-square.${mime === "image/jpeg" ? "jpg" : "png"}`;
};

const ImageCropModal: React.FC<ImageCropModalProps> = ({ file, onCancel, onApply }) => {
  const { t } = useLanguage();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);

  const objectUrl = useMemo(() => URL.createObjectURL(file), [file]);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState(0);
  const [frame, setFrame] = useState<Frame>({ zoom: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState("");

  useEffect(() => () => URL.revokeObjectURL(objectUrl), [objectUrl]);

  const base = natural && view ? view / Math.min(natural.w, natural.h) : 0;
  const scale = base * frame.zoom;
  const drawnW = natural ? natural.w * scale : 0;
  const drawnH = natural ? natural.h * scale : 0;

  const clampPos = useCallback(
    (x: number, y: number, dw: number, dh: number, v: number) => ({
      x: clamp(x, v - dw, 0),
      y: clamp(y, v - dh, 0),
    }),
    [],
  );

  const measure = useCallback(() => {
    const el = viewportRef.current;
    if (el) setView(el.clientWidth);
  }, []);

  useEffect(() => {
    measure();
    const el = viewportRef.current;
    const observer = el && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (el && observer) observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  useEffect(() => {
    if (!natural || !view) return;
    const b = view / Math.min(natural.w, natural.h);
    setFrame({ zoom: 1, x: (view - natural.w * b) / 2, y: (view - natural.h * b) / 2 });
  }, [natural, view]);

  const zoomTo = useCallback(
    (next: (zoom: number) => number, aroundX: number, aroundY: number) => {
      if (!natural || !view) return;
      const b = view / Math.min(natural.w, natural.h);
      setFrame((prev) => {
        const z = clamp(next(prev.zoom), MIN_ZOOM, MAX_ZOOM);
        const sOld = b * prev.zoom;
        const sNew = b * z;
        const ix = (aroundX - prev.x) / sOld;
        const iy = (aroundY - prev.y) / sOld;
        const pos = clampPos(aroundX - ix * sNew, aroundY - iy * sNew, natural.w * sNew, natural.h * sNew, view);
        return { zoom: z, x: pos.x, y: pos.y };
      });
    },
    [natural, view, clampPos],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const factor = event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
      zoomTo((z) => z * factor, event.clientX - rect.left, event.clientY - rect.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomTo]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId || !natural || !view) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    dragRef.current = { id: drag.id, x: event.clientX, y: event.clientY };
    const b = view / Math.min(natural.w, natural.h);
    setFrame((prev) => {
      const s = b * prev.zoom;
      const pos = clampPos(prev.x + dx, prev.y + dy, natural.w * s, natural.h * s, view);
      return { ...prev, x: pos.x, y: pos.y };
    });
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.id === event.pointerId) dragRef.current = null;
  };

  const apply = async () => {
    const img = imgRef.current;
    if (!img || !natural || !view || busy) return;
    setBusy(true);
    setErrorKey("");
    try {
      const srcSize = view / scale;
      const sx = -frame.x / scale;
      const sy = -frame.y / scale;
      const out = Math.max(1, Math.min(MAX_OUTPUT, Math.round(srcSize)));
      const canvas = document.createElement("canvas");
      canvas.width = out;
      canvas.height = out;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("funCropErrorCanvas");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, srcSize, srcSize, 0, 0, out, out);
      const mime = outputMime(file.type);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
      if (!blob) throw new Error("funCropErrorExport");
      const cropped = new File([blob], outputName(file.name, mime), { type: mime });
      onApply(cropped, canvas.toDataURL(mime, 0.92));
    } catch (err) {
      const key = err instanceof Error && err.message.startsWith("funCrop") ? err.message : "funCropErrorGeneric";
      setErrorKey(key);
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const isGif = file.type === "image/gif";
  const ready = Boolean(natural && view);
  const center = view / 2;

  return (
    <div className="crop-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <div className="crop-popup" role="dialog" aria-modal="true" aria-labelledby="crop-title">
        <div className="crop-header">
          <div>
            <h2 className="crop-title" id="crop-title">
              {t("funCropTitle")}
            </h2>
            <p className="crop-subtitle">{t("funCropHint")}</p>
          </div>
          <button className="crop-close" type="button" onClick={onCancel} aria-label={t("funCropClose")}>
            <X size={18} />
          </button>
        </div>

        <div
          className="crop-viewport"
          ref={viewportRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <img
            ref={imgRef}
            src={objectUrl}
            alt=""
            draggable={false}
            onLoad={(event) => {
              const el = event.currentTarget;
              if (!el.naturalWidth || !el.naturalHeight) {
                setErrorKey("funCropErrorNotImage");
                return;
              }
              setNatural({ w: el.naturalWidth, h: el.naturalHeight });
              measure();
            }}
            onError={() => setErrorKey("funCropErrorRead")}
            style={
              ready
                ? { width: drawnW, height: drawnH, transform: `translate(${frame.x}px, ${frame.y}px)` }
                : { opacity: 0 }
            }
          />
          {!ready && !errorKey && <span className="crop-loading">{t("funCropLoading")}</span>}
          <div className="crop-grid" aria-hidden="true" />
        </div>

        <div className="crop-zoom">
          <button
            type="button"
            className="crop-zoom-button"
            onClick={() => zoomTo((z) => z / BUTTON_STEP, center, center)}
            disabled={!ready || frame.zoom <= MIN_ZOOM}
            aria-label={t("funCropZoomOut")}
          >
            <ZoomOut size={16} />
          </button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={frame.zoom}
            disabled={!ready}
            onChange={(event) => {
              const target = Number(event.target.value);
              zoomTo(() => target, center, center);
            }}
            aria-label={t("funCropZoom")}
          />
          <button
            type="button"
            className="crop-zoom-button"
            onClick={() => zoomTo((z) => z * BUTTON_STEP, center, center)}
            disabled={!ready || frame.zoom >= MAX_ZOOM}
            aria-label={t("funCropZoomIn")}
          >
            <ZoomIn size={16} />
          </button>
        </div>

        {isGif && <p className="crop-note">{t("funCropGifNote")}</p>}
        {errorKey && <p className="crop-error">{t(errorKey)}</p>}

        <div className="crop-footer">
          <button type="button" className="crop-secondary" onClick={onCancel} disabled={busy}>
            {t("funCropCancel")}
          </button>
          <button type="button" className="crop-primary" onClick={apply} disabled={!ready || busy}>
            <Check size={16} />
            {busy ? t("funCropSaving") : t("funCropConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ImageCropModal;
