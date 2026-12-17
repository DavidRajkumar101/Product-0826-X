import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../lib/i18n";
import { TicketReference } from "../TicketReference";

const ID = "302828ee-a599-4a97-9cc0-0e7f486c7067";

function renderReference(props?: { localized?: boolean; showCopy?: boolean }) {
  return render(<I18nProvider><TicketReference id={ID} {...props} /></I18nProvider>);
}

describe("TicketReference", () => {
  afterEach(() => vi.restoreAllMocks());

  it("copies the UUID-derived reference and confirms success", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderReference();
    fireEvent.click(screen.getByRole("button", { name: "Copy ticket ID" }));
    await screen.findByText("Copied");
    expect(writeText).toHaveBeenCalledWith("SUP-302828EE");
    expect(screen.getByText("SUP-302828EE")).toBeInTheDocument();
  });

  it("shows a graceful error when clipboard access fails", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    renderReference();
    fireEvent.click(screen.getByRole("button", { name: "Copy ticket ID" }));
    await screen.findByText("Could not copy ticket ID");
  });

  it("can hide the copy control and keep admin text language-neutral", () => {
    renderReference({ showCopy: false, localized: false });
    expect(screen.getByText("SUP-302828EE")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
