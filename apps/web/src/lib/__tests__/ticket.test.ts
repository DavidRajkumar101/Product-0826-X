import { describe, expect, it } from "vitest";
import { ticketReference } from "../ticket";

describe("ticketReference", () => {
  it("formats a deterministic short reference from a UUID", () => {
    expect(ticketReference("302828ee-a599-4a97-9cc0-0e7f486c7067")).toBe("SUP-302828EE");
    expect(ticketReference("302828ee-a599-4a97-9cc0-0e7f486c7067")).toBe("SUP-302828EE");
  });

  it("accepts UUID punctuation and uppercase input", () => {
    expect(ticketReference("ABCDEF12-3456-7890-ABCD-EF1234567890")).toBe("SUP-ABCDEF12");
  });

  it("does not expose malformed or empty identifiers", () => {
    expect(ticketReference("")).toBe("SUP-UNKNOWN");
    expect(ticketReference("not-a-uuid")).toBe("SUP-UNKNOWN");
  });
});
