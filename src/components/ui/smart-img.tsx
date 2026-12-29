import type { CSSProperties } from "react";
import { responsiveSource } from "@/lib/images";

interface SmartImgProps {
  src: string;
  alt: string;
  /** How wide the image is drawn, as a CSS `sizes` value. */
  sizes: string;
  className?: string;
  style?: CSSProperties;
  /** Set for the one image that is the main content above the fold. */
  priority?: boolean;
}

/**
 * A plain <img> that asks for a file no larger than the space it fills.
 * Works in server and client components.
 */
export function SmartImg({
  src,
  alt,
  sizes,
  className,
  style,
  priority = false,
}: SmartImgProps) {
  const source = responsiveSource(src, sizes);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source.src}
      srcSet={source.srcSet}
      sizes={source.sizes}
      alt={alt}
      className={className}
      style={style}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
    />
  );
}
