import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useFactory } from '../context/FactoryContext';
import { OrderItem } from '../types/factory';

export type ProductThumbSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<ProductThumbSize, string> = {
  xs: 'w-8 h-8 rounded-md',
  sm: 'w-9 h-9 rounded-lg',
  md: 'w-10 h-10 rounded-lg',
  lg: 'w-11 h-11 rounded-xl',
  xl: 'w-16 h-16 rounded-xl',
};

export function ProductThumb({
  item,
  mediaOrderId,
  productName,
  subtitle,
  preferFinal,
  size = 'md',
  enableZoom = true,
}: {
  item?: OrderItem;
  mediaOrderId?: string;
  productName?: string;
  subtitle?: string;
  preferFinal?: boolean;
  size?: ProductThumbSize;
  enableZoom?: boolean;
}) {
  const { orders, mediaCache, fetchOrderMedia } = useFactory();
  const [inView, setInView] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const holderRef = useRef<HTMLSpanElement>(null);

  const shouldPreferFinal =
    preferFinal !== undefined ? preferFinal : Boolean(item && (item.stage >= 2 || item.rep));

  // Resolve the best orderMedia ID without any extra Firestore read if cached/known
  const targetMediaId = useMemo(() => {
    if (mediaOrderId) return mediaOrderId;
    if (!item) return '';
    if (item.hasPhoto) return item.id;
    // For Repeat Orders or stage >= 2 without own final photo yet, prefer an earlier finalized order of the same product
    if (item.rep || item.stage >= 2) {
      const prodLower = item.product.trim().toLowerCase();
      const partyLower = item.party.trim().toLowerCase();
      const prevFinal = orders
        .filter((o) => o.id !== item.id && o.hasPhoto && o.product.trim().toLowerCase() === prodLower)
        .sort((a, b) => {
          if (a.cancel !== b.cancel) return a.cancel ? 1 : -1;
          const aSame = a.party.trim().toLowerCase() === partyLower ? 0 : 1;
          const bSame = b.party.trim().toLowerCase() === partyLower ? 0 : 1;
          if (aSame !== bSame) return aSame - bSame;
          return (b.tl?.[0]?.t || 0) - (a.tl?.[0]?.t || 0);
        })[0];
      if (prevFinal) return prevFinal.id;
    }
    if (item.hasRef) return item.id;
    return '';
  }, [item, mediaOrderId, orders]);

  const cachedMedia = targetMediaId ? mediaCache[targetMediaId] : undefined;

  useEffect(() => {
    if (!targetMediaId || cachedMedia) return;
    const el = holderRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [cachedMedia, targetMediaId]);

  useEffect(() => {
    if (!inView || !targetMediaId || cachedMedia) return;
    void fetchOrderMedia(targetMediaId);
  }, [cachedMedia, fetchOrderMedia, inView, targetMediaId]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  if (!targetMediaId) return null;

  const designSrc = cachedMedia?.designPhoto || '';
  const refSrc = cachedMedia?.refPhoto || '';
  const src = shouldPreferFinal ? designSrc || refSrc : refSrc || designSrc;
  const isFinal = Boolean(designSrc && src === designSrc);
  const titleText = productName || item?.product || 'Product Photo';
  const subText = subtitle || (item ? `${item.party} · ${item.id}` : '');
  const sizeClass = SIZE_CLASSES[size];

  if (!src) {
    return (
      <span
        ref={holderRef}
        aria-hidden="true"
        className={`${sizeClass} shrink-0 inline-block bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 animate-pulse`}
      />
    );
  }

  return (
    <>
      <span
        ref={holderRef}
        role={enableZoom ? 'button' : undefined}
        tabIndex={enableZoom ? 0 : undefined}
        title={enableZoom ? `View ${titleText} photo` : titleText}
        onClick={
          enableZoom
            ? (e) => {
                e.stopPropagation();
                e.preventDefault();
                setZoomOpen(true);
              }
            : undefined
        }
        onKeyDown={
          enableZoom
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  e.preventDefault();
                  setZoomOpen(true);
                }
              }
            : undefined
        }
        className={`${sizeClass} shrink-0 inline-block overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ${
          enableZoom ? 'cursor-zoom-in hover:ring-2 hover:ring-sky-500/60 transition-shadow' : ''
        }`}
      >
        <img
          src={src}
          alt={titleText}
          loading="lazy"
          className="w-full h-full object-cover block"
        />
      </span>

      {zoomOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => {
              e.stopPropagation();
              setZoomOpen(false);
            }}
            className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-2xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl"
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {titleText}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {isFinal ? 'Final Approved Design' : 'Sample Photo'}
                    {subText ? ` · ${subText}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setZoomOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  aria-label="Close photo preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
                <img
                  src={src}
                  alt={titleText}
                  className="max-h-[75vh] max-w-full object-contain rounded-lg"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
