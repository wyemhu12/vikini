import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("keeps custom text-13 token alongside semantic color tokens", () => {
    expect(cn("text-13", "text-(--text)")).toBe("text-13 text-(--text)");
    expect(cn("text-(--muted)", "text-13")).toBe("text-(--muted) text-13");
    expect(cn("text-xs md:text-13", "text-(--on-accent)")).toBe(
      "text-xs md:text-13 text-(--on-accent)"
    );
  });

  it("treats text-13 as a font-size utility when resolving conflicts", () => {
    expect(cn("text-xs", "text-13")).toBe("text-13");
    expect(cn("text-13", "text-sm")).toBe("text-sm");
    expect(cn("text-13", "md:text-sm")).toBe("text-13 md:text-sm");
  });

  it("preserves trailing leading-* utilities and arbitrary rem font sizes", () => {
    expect(cn("text-13", "leading-6")).toBe("text-13 leading-6");
    expect(cn("text-[0.9375rem]", "text-(--text)")).toBe("text-[0.9375rem] text-(--text)");
  });
});
