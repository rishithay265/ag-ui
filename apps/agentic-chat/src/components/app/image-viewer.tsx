"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Maximize2,
  PenLine,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useToast } from "./providers";

type ViewerApi = {
  open: (id: string) => void;
  /** Puts an image into the composer so the next message can edit it. */
  useInPrompt?: (image: Attachment) => void;
};

const ViewerContext = createContext<ViewerApi>({ open: () => {} });

async function copyImage(image: Attachment) {
  const blob = await (await fetch(image.data)).blob();
  const png =
    blob.type === "image/png"
      ? blob
      : await new Promise<Blob>((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            c.getContext("2d")?.drawImage(img, 0, 0);
            c.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/png");
          };
          img.onerror = reject;
          img.src = image.data;
        });
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

function openInTab(image: Attachment) {
  if (!image.data.startsWith("data:")) return window.open(image.data, "_blank", "noopener");
  void fetch(image.data)
    .then((r) => r.blob())
    .then((b) => window.open(URL.createObjectURL(b), "_blank", "noopener"));
}

function ToolButton({
  label,
  onClick,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "grid size-11 place-items-center rounded-full text-white/80 transition-[background-color,color,transform] hover:bg-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none active:scale-95",
        className
      )}
    >
      {children}
    </button>
  );
}

function Lightbox({
  images,
  index,
  onIndex,
  onClose,
  useInPrompt,
}: {
  images: Attachment[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  useInPrompt?: (image: Attachment) => void;
}) {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState("50% 50%");
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchX = useRef<number | null>(null);
  const image = images[index];
  const many = images.length > 1;

  const go = useCallback(
    (delta: number) => {
      setZoom(1);
      onIndex((index + delta + images.length) % images.length);
    },
    [index, images.length, onIndex]
  );

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && many) go(1);
      else if (e.key === "ArrowLeft" && many) go(-1);
      else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(4, z * 1.5));
      else if (e.key === "-") setZoom((z) => Math.max(1, z / 1.5));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, many, onClose]);

  if (!image) return null;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Image ${index + 1} of ${images.length}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.18 }}
      className="fixed inset-0 z-[100] flex flex-col bg-black/92 backdrop-blur-xl"
      onClick={onClose}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:px-5">
        <p className="min-w-0 truncate text-sm text-white/70">
          {many ? (
            <span className="mr-2 font-mono tabular-nums text-white">
              {index + 1} / {images.length}
            </span>
          ) : null}
          {image.name}
        </p>
        <div className="flex items-center gap-0.5">
          <ToolButton
            label={zoom > 1 ? "Zoom out" : "Zoom in"}
            onClick={() => {
              setOrigin("50% 50%");
              setZoom((z) => (z > 1 ? 1 : 2));
            }}
            className="hidden sm:grid"
          >
            {zoom > 1 ? <ZoomOut className="size-5" /> : <ZoomIn className="size-5" />}
          </ToolButton>
          {useInPrompt ? (
            <ToolButton
              label="Edit this image"
              onClick={() => {
                useInPrompt(image);
                onClose();
              }}
            >
              <PenLine className="size-5" />
            </ToolButton>
          ) : null}
          <ToolButton
            label="Copy image"
            onClick={() =>
              void copyImage(image).then(
                () => toast({ title: "Image copied", status: "success" }),
                () => toast({ title: "This browser could not copy the image", status: "error" })
              )
            }
          >
            <Copy className="size-5" />
          </ToolButton>
          <ToolButton label="Open in a new tab" onClick={() => openInTab(image)} className="hidden sm:grid">
            <ExternalLink className="size-5" />
          </ToolButton>
          <a
            href={image.data}
            download={image.name}
            aria-label="Download image"
            title="Download image"
            onClick={(e) => e.stopPropagation()}
            className="grid size-11 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
          >
            <Download className="size-5" />
          </a>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="ml-1 grid size-11 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
          >
            <X className="size-5" />
          </button>
        </div>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 sm:px-16"
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current === null || !many || zoom > 1) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          touchX.current = null;
        }}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <motion.img
            key={image.id}
            src={image.data}
            alt={image.name}
            draggable={false}
            initial={reduce ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: zoom }}
            exit={reduce ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", duration: 0.35, bounce: 0.1 }}
            style={{ transformOrigin: origin }}
            onClick={(e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
              setZoom((z) => (z > 1 ? 1 : 2.25));
            }}
            onMouseMove={(e) => {
              if (zoom <= 1) return;
              const r = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - r.left) / r.width) * 100;
              const y = ((e.clientY - r.top) / r.height) * 100;
              setOrigin(`${Math.min(100, Math.max(0, x))}% ${Math.min(100, Math.max(0, y))}%`);
            }}
            className={cn(
              "max-h-full max-w-full rounded-lg object-contain shadow-2xl select-none",
              zoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in"
            )}
          />
        </AnimatePresence>

        {many ? (
          <>
            <ToolButton
              label="Previous image"
              onClick={() => go(-1)}
              className="absolute left-3 hidden bg-white/10 sm:grid"
            >
              <ChevronLeft className="size-6" />
            </ToolButton>
            <ToolButton label="Next image" onClick={() => go(1)} className="absolute right-3 hidden bg-white/10 sm:grid">
              <ChevronRight className="size-6" />
            </ToolButton>
          </>
        ) : null}
      </div>

      {many ? (
        <div
          className="flex shrink-0 justify-center gap-2 overflow-x-auto px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((img, i) => (
            <button
              key={img.id}
              type="button"
              aria-label={`Show image ${i + 1}`}
              aria-current={i === index}
              onClick={() => {
                setZoom(1);
                onIndex(i);
              }}
              className={cn(
                "size-14 shrink-0 overflow-hidden rounded-lg border-2 transition-[opacity,border-color] focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none",
                i === index ? "border-white opacity-100" : "border-transparent opacity-50 hover:opacity-90"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.data} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : (
        <div className="h-[max(1rem,env(safe-area-inset-bottom))] shrink-0" />
      )}
    </motion.div>
  );
}

/** Holds every image in the chat so any of them opens in one full-screen viewer. */
export function ImageViewerProvider({
  images,
  useInPrompt,
  children,
}: {
  images: Attachment[];
  useInPrompt?: (image: Attachment) => void;
  children: ReactNode;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const open = useCallback(
    (id: string) => {
      const i = images.findIndex((img) => img.id === id);
      if (i >= 0) setIndex(i);
    },
    [images]
  );

  return (
    <ViewerContext.Provider value={{ open, useInPrompt }}>
      {children}
      {mounted
        ? createPortal(
            <AnimatePresence>
              {index !== null ? (
                <Lightbox
                  images={images}
                  index={Math.min(index, images.length - 1)}
                  onIndex={setIndex}
                  onClose={() => setIndex(null)}
                  useInPrompt={useInPrompt}
                />
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}
    </ViewerContext.Provider>
  );
}

/** One image as a clickable card with quick actions. */
function ImageCard({ image, single, compact }: { image: Attachment; single: boolean; compact?: boolean }) {
  const { open, useInPrompt } = useContext(ViewerContext);
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      className={cn(
        "group/image relative overflow-hidden rounded-2xl border border-border bg-muted",
        single && !compact ? "w-full max-w-lg" : "w-full"
      )}
    >
      <button
        type="button"
        onClick={() => open(image.id)}
        aria-label={`Open ${image.name}`}
        className="block w-full cursor-zoom-in focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.data}
          alt={image.name}
          onLoad={() => setLoaded(true)}
          className={cn(
            "block h-auto w-full transition-[transform,opacity,filter] duration-500 ease-out group-hover/image:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/image:scale-100",
            compact ? "max-h-56 object-cover" : "max-h-[34rem] object-contain",
            loaded ? "opacity-100 blur-0" : "opacity-0 blur-md"
          )}
        />
      </button>
      {!compact && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-end gap-1 bg-gradient-to-t from-black/70 via-black/20 to-transparent p-2 pt-10 opacity-0 transition-opacity duration-200 group-focus-within/image:opacity-100 group-hover/image:opacity-100 pointer-coarse:opacity-100">
          {useInPrompt ? (
            <button
              type="button"
              onClick={() => useInPrompt(image)}
              className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-[13px] font-medium text-white backdrop-blur transition-colors hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              <PenLine className="size-4" aria-hidden />
              Edit
            </button>
          ) : null}
          <a
            href={image.data}
            download={image.name}
            aria-label={`Download ${image.name}`}
            className="pointer-events-auto grid size-10 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            <Download className="size-4" />
          </a>
          <button
            type="button"
            onClick={() => open(image.id)}
            aria-label={`View ${image.name} full screen`}
            className="pointer-events-auto grid size-10 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            <Maximize2 className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Images in a message: one large card, or a responsive grid. */
export function ImageGallery({ images, compact }: { images: Attachment[]; compact?: boolean }) {
  if (images.length === 0) return null;
  const single = images.length === 1;
  return (
    <div
      className={cn(
        "grid w-full gap-2",
        !single && (compact ? "grid-cols-2" : "grid-cols-2 lg:grid-cols-3"),
        compact && "max-w-[85%] justify-items-end"
      )}
    >
      {images.map((image) => (
        <ImageCard key={image.id} image={image} single={single} compact={compact} />
      ))}
    </div>
  );
}

/** Shown while an image model is still working on its picture. */
export function ImagePending({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const seconds = Math.max(0, Math.round((now - startedAt) / 1000));

  return (
    <div
      role="status"
      className="relative aspect-square w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-muted"
    >
      <div className="absolute inset-0 animate-[image-sweep_2.2s_ease-in-out_infinite] bg-[linear-gradient(110deg,transparent_25%,color-mix(in_oklab,var(--neon)_22%,transparent)_50%,transparent_75%)] bg-[length:250%_100%] motion-reduce:animate-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,color-mix(in_oklab,var(--neon)_16%,transparent),transparent_60%)]" />
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between p-4 text-sm">
        <span className="font-medium">Creating image</span>
        <span className="font-mono text-[13px] text-muted-foreground tabular-nums">{seconds}s</span>
      </div>
    </div>
  );
}
