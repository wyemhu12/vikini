"use client";

import React, { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

export interface StudioPreviewImageProps {
  src: string;
  alt: string;
  width: number;
  height: number;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  decoding?: "async" | "sync" | "auto";
  containerClassName?: string;
  imgClassName?: string;
  showErrorIcon?: boolean;
}

type SettledImageState = {
  src: string;
  status: "loaded" | "error";
};

/**
 * Preview image with token-driven Skeleton placeholder, cached-image detection,
 * GPU-only opacity/scale transition, and error fallback.
 */
export function StudioPreviewImage({
  src,
  alt,
  width,
  height,
  loading = "lazy",
  fetchPriority = "auto",
  decoding = "async",
  containerClassName,
  imgClassName,
  showErrorIcon = false,
}: StudioPreviewImageProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [settled, setSettled] = useState<SettledImageState | null>(null);

  const isLoaded = settled?.src === src && settled.status === "loaded";
  const hasError = settled?.src === src && settled.status === "error";

  useEffect(() => {
    const el = imgRef.current;
    if (!el?.complete) return;
    const nextStatus: SettledImageState["status"] = el.naturalWidth > 0 ? "loaded" : "error";
    setSettled((prev) =>
      prev?.src === src && prev.status === nextStatus ? prev : { src, status: nextStatus }
    );
  }, [src]);

  return (
    <div className={cn("relative overflow-hidden", containerClassName)}>
      {!isLoaded && !hasError && (
        <Skeleton
          data-testid="studio-preview-skeleton"
          className="absolute inset-0 h-full w-full rounded-none bg-(--raised)"
        />
      )}

      {hasError ? (
        <div
          data-testid="studio-preview-fallback"
          className="absolute inset-0 flex items-center justify-center bg-(--raised)"
        >
          {showErrorIcon && <ImageOff aria-hidden="true" className="h-5 w-5 text-(--muted)" />}
        </div>
      ) : (
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading={loading}
          fetchPriority={fetchPriority}
          decoding={decoding}
          onLoad={() => setSettled({ src, status: "loaded" })}
          onError={() => setSettled({ src, status: "error" })}
          className={cn(
            "transition-[opacity,scale] duration-200 ease-out motion-reduce:transition-opacity",
            isLoaded ? "opacity-100" : "opacity-0",
            imgClassName
          )}
        />
      )}
    </div>
  );
}
