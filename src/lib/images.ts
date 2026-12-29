import { getImageProps } from "next/image";
import { isResizable } from "./image-hosts";

/**
 * Right-sized image sources.
 *
 * Photos reach this app from our own Supabase storage, from a few partner
 * CDNs, and from arbitrary hosts found by the ingest scripts. The known
 * hosts (see image-hosts.ts) are resized and re-encoded on request; anything
 * else is passed through untouched, because proxying unknown hosts through
 * our image optimizer would let anyone use it as an open relay.
 */

export interface ResponsiveSource {
  src: string;
  srcSet?: string;
  sizes?: string;
}

/**
 * @param url    Original image address.
 * @param sizes  CSS `sizes` value describing how wide the image is drawn,
 *               e.g. "(min-width: 1024px) 380px, 100vw".
 */
export function responsiveSource(url: string, sizes: string): ResponsiveSource {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { src: url };
  }
  if (!isResizable(parsed)) return { src: url };

  const { props } = getImageProps({ src: url, alt: "", fill: true, sizes });
  return { src: props.src, srcSet: props.srcSet, sizes: props.sizes };
}
