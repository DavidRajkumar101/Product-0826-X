# Wave 11 — Launch polish design

Date: 2026-12-17 · Branch: `release/wave-11-launch-polish` (from verified Wave 10 `b63d338`)

## Intent

Act on the remaining customer-facing improvements without claiming owner-, provider-, or hardware-dependent work is complete. Wave 10 established English-first Hindi/Tamil flows and a 12-view layout gate. Wave 11 completes the code-actionable polish: broader translation coverage, reproducible audits, useful support references, saved-per-shop carts, and a smaller startup payload.

## Goals

- Translate remaining customer routes and customer-owned children in English, Hindi, and Tamil, retaining English fallback and all stored/API values.
- Turn the settled 12-view overlap/layout audit into a reproducible repository script with explicit browser/API prerequisites.
- Show a short, deterministic support-ticket reference with copy feedback in customer Help and the admin inbox; UUIDs remain the canonical API/database identifiers.
- Preserve one active shop checkout while saving other shop baskets locally. Switching shops must explain that the previous basket is saved and allow resuming it.
- Reduce startup JavaScript by lazy-loading the Home route and Socket.IO client without changing realtime behavior.
- Document exact external production-readiness steps and ship the verified web/APK update.

## Non-goals and anti-goals

- No multi-shop checkout, split order, cross-shop rider, or settlement redesign.
- No runtime machine translation, new backend translation fields, migration, or translation of product/shop/address names.
- No deletion of wallet balances/history or reintroduction of wallet UI/payment fields.
- No new short-ID database sequence or change to support-ticket API routes.
- No fabricated stable domain, provider credentials, native-language approval, or physical-device result.
- Merchant/rider/admin text and global money/status helpers remain unchanged except for the language-neutral ticket reference in the admin inbox.

## Approaches

1. **One coordinated Wave 11 release with independently testable tracks (chosen).** The tracks share the i18n file and one final public/APK verification cycle. Separate waves would repeat deployment and audit work without improving isolation.
2. **Derive short ticket references from UUIDs (chosen).** `SUP-` plus eight normalized hexadecimal characters is deterministic and needs no migration. It is a display/copy label, not an authorization key or replacement for UUID routing. A database sequence would add complexity for no user-visible benefit now.
3. **One active cart plus a persisted map of shop baskets (chosen).** Existing `nego.cart` remains the active-basket compatibility record; `nego.cartsByShop` stores all baskets. A multi-shop checkout would alter server-owned order, stock, delivery, and settlement rules and is rejected.
4. **Actual lazy loading rather than chunk relabeling (chosen).** Lazy Home and dynamically imported Socket.IO remove work from first load. Manual vendor chunks alone would only rename the same initial payload.
5. **External blockers stay explicit (chosen).** Stable API domain, real Twilio/Razorpay/R2 credentials, native-language sign-off, and a physical handset require owner/provider/hardware action. The repo gets an exact runbook, not a false completion claim.

## Interfaces and behavior

- `ticketReference(id: string): string` produces `SUP-XXXXXXXX`; `TicketReference` displays it with a 44 px copy control and success/error feedback.
- Cart state adds `savedBaskets`, `resumeBasket(shopId)`, `switchInfo`, and `clearSwitchInfo`. Adding from another shop preserves the old basket and activates the new one; `clear()` removes only the active basket; resuming restores quantities and shop metadata.
- Socket subscription becomes asynchronous internally. Event listeners still attach on mount/token change, detach on cleanup, and one socket per token is preserved.
- The permanent UI audit accepts a base URL and uses the same real customer states as the Wave 10 288-combination matrix.

## Constraints

- Money remains integer paise; checkout bodies, statuses, stock, order transitions, and backend wallet behavior are unchanged.
- New Hindi/Tamil copy remains implementer-authored pending native review.
- Preserve 44 px targets, launch GPS, Wave 8/9 behavior, and the 12-view zero-unintended-collision requirement.
- Playwright is development-only; no runtime dependency is added for the audit.
- Production builds continue using the currently healthy API tunnel until its owner replaces it with a stable domain.

## Builder discretion

Exact conservative Hindi/Tamil wording, component placement for saved-basket controls, and non-critical copy styling may follow existing patterns. Any behavioral uncertainty defaults to preserving Wave 10 behavior.
