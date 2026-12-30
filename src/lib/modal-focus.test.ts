import { describe, expect, it } from "vitest";
import { trapTarget } from "./modal-focus";

describe("trapTarget", () => {
  it("lets the browser move focus between controls in the middle", () => {
    expect(trapTarget(4, 1, false)).toBeNull();
    expect(trapTarget(4, 2, true)).toBeNull();
  });

  it("wraps from the last control to the first", () => {
    expect(trapTarget(4, 3, false)).toBe(0);
  });

  it("wraps from the first control back to the last", () => {
    expect(trapTarget(4, 0, true)).toBe(3);
  });

  it("pulls focus in when it sits on the window itself or outside it", () => {
    expect(trapTarget(4, -1, false)).toBe(0);
    expect(trapTarget(4, -1, true)).toBe(3);
  });

  it("stays on a lone control", () => {
    expect(trapTarget(1, 0, false)).toBe(0);
    expect(trapTarget(1, 0, true)).toBe(0);
  });

  it("does nothing when the window has no controls", () => {
    expect(trapTarget(0, -1, false)).toBeNull();
  });
});
