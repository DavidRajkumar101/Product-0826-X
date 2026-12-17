import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { I18nProvider, LANGUAGES, useI18n, useLocalizedStatus } from "../i18n";
import { EN } from "../i18n-en";
import { HI } from "../i18n-hi";
import { TA } from "../i18n-ta";
import { STATUS_LABELS } from "../format";

const DICTIONARIES = { "en-IN": EN, "hi-IN": HI, "ta-IN": TA } as const;

function Probe() {
  const { language, languages, setLanguage, t, formatMoney, formatRelativeTime } = useI18n();
  const status = useLocalizedStatus();
  return (
    <div>
      <span data-testid="language">{language}</span>
      <span data-testid="home">{t("nav.home")}</span>
      <span data-testid="fallback">{t("missing.key")}</span>
      <span data-testid="money">{formatMoney(2600)}</span>
      <span data-testid="relative">{formatRelativeTime(Date.now() - 120000)}</span>
      <span data-testid="status">{status("CONFIRMED")}</span>
      <span data-testid="error">{t("error.network")}</span>
      {languages.map((entry) => (
        <button key={entry.code} onClick={() => setLanguage(entry.code)}>{entry.nativeName}</button>
      ))}
    </div>
  );
}

function renderProvider() {
  return render(<I18nProvider><Probe /></I18nProvider>);
}

describe("I18nProvider", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = "";
  });

  it("defaults to English and formats whole rupees without changing paise arithmetic", () => {
    renderProvider();
    expect(screen.getByTestId("language")).toHaveTextContent("en-IN");
    expect(screen.getByTestId("home")).toHaveTextContent("Home");
    expect(screen.getByTestId("money")).toHaveTextContent(/^₹\s*26$/);
    expect(screen.getByTestId("relative")).toHaveTextContent("2m ago");
    expect(screen.getByTestId("fallback")).toHaveTextContent("missing.key");
    expect(screen.getByTestId("status")).toHaveTextContent("Confirmed");
  });

  it("switches to Hindi, persists the choice and updates html lang", async () => {
    renderProvider();
    fireEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
    expect(screen.getByTestId("language")).toHaveTextContent("hi-IN");
    await waitFor(() => expect(screen.getByTestId("home")).toHaveTextContent("होम"));
    expect(screen.getByTestId("relative")).toHaveTextContent("2मि पहले");
    expect(localStorage.getItem("nego.language")).toBe("hi-IN");
    expect(document.documentElement.lang).toBe("hi-IN");
  });

  it("switches to Tamil and keeps English fallback for an unknown key", async () => {
    renderProvider();
    fireEvent.click(screen.getByRole("button", { name: "தமிழ்" }));
    expect(screen.getByTestId("language")).toHaveTextContent("ta-IN");
    await waitFor(() => expect(screen.getByTestId("home")).toHaveTextContent("முகப்பு"));
    expect(screen.getByTestId("relative")).toHaveTextContent("2 நிமிடங்களுக்கு முன்");
    expect(screen.getByTestId("fallback")).toHaveTextContent("missing.key");
  });

  it("ignores an invalid stored language", () => {
    localStorage.setItem("nego.language", "not-a-locale");
    renderProvider();
    expect(screen.getByTestId("language")).toHaveTextContent("en-IN");
  });

  it("has native names and non-empty values for all three languages", () => {
    expect(LANGUAGES.map((entry) => entry.nativeName)).toEqual(["English", "हिन्दी", "தமிழ்"]);
    for (const language of LANGUAGES) {
      for (const value of Object.values(DICTIONARIES[language.code])) expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it("maps every existing status in all three languages", () => {
    for (const status of Object.keys(STATUS_LABELS)) {
      for (const language of LANGUAGES) {
        expect(DICTIONARIES[language.code][`status.${status}`]?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("maps stored payment and issue values used by order details", () => {
    const keys = ["payment.method.CARD", "payment.status.COD_DUE", "issue.status.ACKNOWLEDGED"];
    for (const key of keys) {
      for (const language of LANGUAGES) {
        expect(DICTIONARIES[language.code][key]?.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
