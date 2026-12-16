import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../../lib/i18n";
import { LanguageSelector } from "../LanguageSelector";

describe("LanguageSelector", () => {
  it("offers all three languages and switches the active native-language choice", () => {
    render(<I18nProvider><LanguageSelector /></I18nProvider>);
    expect(screen.getByRole("group", { name: "Choose language" })).toBeInTheDocument();
    const hindi = screen.getByRole("button", { name: "हिन्दी" });
    const tamil = screen.getByRole("button", { name: "தமிழ்" });
    expect(hindi).toHaveAttribute("aria-pressed", "false");
    expect(tamil).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(hindi);
    expect(hindi).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.lang).toBe("hi-IN");

    fireEvent.click(tamil);
    expect(tamil).toHaveAttribute("aria-pressed", "true");
    expect(hindi).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.lang).toBe("ta-IN");
  });
});
