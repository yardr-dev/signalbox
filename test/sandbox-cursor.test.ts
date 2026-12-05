import { describe, expect, test } from "vitest";
import { clearHoverCursor, setHoverCursor } from "../src/sandbox-cursor";

describe("the sandbox's mouse cursor", () => {
  test("leaving an unadded stage clears its grab hand even when no target was lit", () => {
    const host = { style: { cursor: "" } } as Pick<HTMLElement, "style">;
    setHoverCursor(host, true, false);
    expect(host.style.cursor).toBe("grab");
    clearHoverCursor(host, false);
    expect(host.style.cursor).toBe("");
  });

  test("leaving during a drag keeps the closed hand", () => {
    const host = { style: { cursor: "grabbing" } } as Pick<HTMLElement, "style">;
    clearHoverCursor(host, true);
    expect(host.style.cursor).toBe("grabbing");
  });
});
