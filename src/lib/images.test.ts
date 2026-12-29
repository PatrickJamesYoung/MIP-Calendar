import { describe, expect, it } from "vitest";
import { isResizable } from "./image-hosts";
import { responsiveSource } from "./images";

const SIZES = "(min-width: 768px) 128px, 96px";

describe("isResizable", () => {
  it("accepts our storage and the listed partner CDNs", () => {
    for (const u of [
      "https://oqnratorzgejmjqzyubi.supabase.co/storage/v1/object/public/gear-images/items/a/1.png",
      "https://images.squarespace-cdn.com/content/v1/abc/poster.png",
      "https://static1.squarespace.com/static/abc/def/",
      "https://can2-prod.s3.amazonaws.com/events/photos/003/normal/x",
    ]) {
      expect(isResizable(new URL(u))).toBe(true);
    }
  });

  it("rejects other hosts, other paths, and plain http", () => {
    for (const u of [
      "https://example.org/poster.png",
      "https://oqnratorzgejmjqzyubi.supabase.co/storage/v1/object/sign/private/1.png",
      "https://can2-prod.s3.amazonaws.com/other/x",
      "http://images.squarespace-cdn.com/content/v1/abc/poster.png",
    ]) {
      expect(isResizable(new URL(u))).toBe(false);
    }
  });
});

describe("responsiveSource", () => {
  it("passes unknown hosts through unchanged", () => {
    const url = "https://example.org/poster.png";
    expect(responsiveSource(url, SIZES)).toEqual({ src: url });
  });

  it("passes values that are not URLs through unchanged", () => {
    expect(responsiveSource("not a url", SIZES)).toEqual({ src: "not a url" });
  });
});
