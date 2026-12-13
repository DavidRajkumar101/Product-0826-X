# nego — Complete Business Model Documentation

**Project:** nego — Hyperlocal Three-Sided Marketplace with Customer-Driven Price Discovery  
**Founder:** David (AI Engineer, 10 years IT, part-time founder)  
**Status:** App built (React/Vite + Capacitor + NestJS + PostgreSQL), zero live users, pre-launch  
**Documentation Date:** Mon Dec 14 2026  
**Methodology:** Business Model Toolkit (DojoCodingLabs) — 21 phases, 4 validation gates

---

## 1. Executive Summary

nego is a hyperlocal marketplace connecting three sides:
- **Customers** — order from favorite neighborhood shops via app, name their price (bidding)
- **Neighborhood shops** — digital catalog, 3–5% commission (vs. 15–25% on quick-commerce), own pricing
- **Delivery partners** — short local gigs (1–3 km), better take-home pay

**Core insight:** Customers still prefer neighborhood shops over Instamart/Zepto/Blinkit for trust, freshness, and lower cost — but lack app-like convenience and price negotiation.

**Current state:** App is fully built technically. Zero revenue. Zero live customers/shops. Founder is part-time and prone to losing interest — this is the #1 existential risk.

**Immediate next step:** Run a 4-week concierge test (manual orders via WhatsApp) to validate real demand before building any new features.

---

## 2. Full 21-Phase Simulation Results

All 21 phases were completed in simulation mode (no files written to disk). Below is the complete record.

### Space 1: Problem-Hypothesis (Phases 1–5)

#### Phase 1: Founder Profile
- **Founder:** David, AI Engineer, 10 years IT experience, no startup experience
- **Personal connection:** Sees people still visit favorite local shops despite Instamart/Zepto — for local products, wider range, lower cost
- **Strengths:** Will go to any extent to succeed, 10 years IT/AI experience, built product end-to-end
- **Weaknesses:** Often loses interest, no startup experience, part-time commitment only
- **Why now:** No major player combines neighborhood-shop loyalty with customer-driven price negotiation
- **Commitment:** Part-time, self-funded, solo founder
- **Status:** ✅ APPROVED

#### Phase 2: Problem Validation
- **Problem:** Neighborhood shops lack digital discovery/ordering; lose customers to quick-commerce apps
- **Segments:** Neighborhood customers, shop owners (tiendas de barrio), delivery partners
- **Alternatives:** Instamart/Zepto (dark stores, fixed prices), Swiggy/Zomato (high commission), WhatsApp/phone (manual, no discovery), physical visit (no app convenience)
- **Problem severity:** Medium-High, growing as quick-commerce expands
- **Status:** ✅ APPROVED (Gate 1 pending)

#### Phase 3: Customer Profile (JTBD + Complexity)
- **JTBD:** Buy local groceries without visiting shop; compare prices across shops; get local products not on quick-commerce; sell extra inventory; earn flexible delivery income
- **Personas:** Maria (neighborhood shopper), Raj (shop owner), Arjun (delivery partner)
- **Complexity dimensions:** High geographic density, high two-sided liquidity, medium perishable inventory, medium price negotiation, high delivery coordination, medium trust/quality
- **Top 3 unmet needs:** Digital storefront for shops, price discovery/negotiation, hyperlocal delivery
- **Status:** ✅ APPROVED

#### Phase 4: Customer Forces (Push/Pull/Anxiety/Inertia)
- **Push:** Quick-commerce dissatisfaction, physical shop inconvenience, stock uncertainty, merchant pressure
- **Pull:** Local-shop loyalty, better price via negotiation, wider local range, convenience without compromise
- **Anxiety:** Quality uncertainty, bidding friction, delivery reliability, shop adoption, payment trust
- **Inertia:** Habitual shop visits, app fatigue, cash preference, shopkeeper relationship, founder part-time bandwidth
- **Status:** ✅ APPROVED

#### Phase 5: Market Research (Gate 1)
- **India quick-commerce GMV 2025:** ~$11.3B (Zepto DRHP / Angel One)
- **Projected 2030:** $60–83B
- **CAGR 2025–2029:** ~23.6%
- **Top 3 platforms:** Blinkit 46.5%, Zepto 32.5%, Instamart 20.9%
- **Failed startups lessons:** Grofers (pivoted to dark stores → Blinkit → sold to Zomato $568M), PepperTap (shut, $50M), TinyOwl (shut, $20M), ZopNow (pivoted to software), Dunzo (struggling)
- **Common failures:** Shop inventory unreliable, high delivery cost vs low ticket size, cash burn/over-expansion, fixed pricing commodity
- **nego mitigation:** Shop-managed catalog, local short-distance delivery, single-neighborhood beachhead, customer bidding
- **Gate 1: Is the problem real?** → ✅ APPROVED

---

### Space 2: Solution-Validation (Phases 6–8)

#### Phase 6: Business Model Canvas (13 Modules)
| Module | Key Content |
|--------|-------------|
| 01 Problem | Neighborhood shops lose customers to quick-commerce; no digital channel; no price negotiation |
| 02 Customer Segments | Neighborhood customers, shop owners, delivery partners |
| 03 Value Propositions | Order from local shop + name your price; digital storefront 3–5% commission; short local delivery gigs |
| 04 Channels | Mobile app (React/Vite + Capacitor), WhatsApp, NestJS API, PostgreSQL |
| 05 Customer Relationships | Community trust, ratings & reviews, WhatsApp support, founder-led onboarding |
| 06 Revenue Streams | Transaction fee 3–5%, delivery fee ₹30–60, featured listing ₹500–1,000/mo, bid boost ₹10–20 |
| 07 Key Resources | nego codebase, David (founder), first 10–15 shops, 5–10 delivery partners, local data |
| 08 Key Activities | Shop onboarding, app iteration, delivery matching, customer acquisition, dispute resolution |
| 09 Key Partnerships | Neighborhood shops, delivery partners, payment gateway (Razorpay/PhonePe), Cloudflare Workers |
| 10 Cost Structure | Infrastructure, payment processing, CAC, delivery incentives, founder time, support |
| 11 Key Metrics | Active shops, customers, orders/week, AOV, take rate, retention, churn |
| 12 Unfair Advantage | Neighborhood-shop loyalty, customer-driven bidding, three-sided model, low commission, technical founder |
| 13 Impact Metrics | Local money retention, shop revenue uplift, delivery partner earnings, carbon footprint |
- **Status:** ✅ APPROVED

#### Phase 7: Solution Interview
- **Targets:** 15 customers, 10 shops, 5 delivery partners
- **Hypotheses:** Customers will order via app + accept bidding; shops accept 3–5% commission; delivery partners accept local gigs
- **MVP Experiment:** Concierge MVP — David manually coordinates WhatsApp orders, bids, and deliveries
- **Gate 2 Pre-check:** Customer/shop/delivery interviews + 5+ paid concierge orders
- **Status:** ✅ APPROVED

#### Phase 8: MVP Experiment
- **Type:** Concierge MVP (manual, no app features needed yet)
- **Duration:** 4 weeks
- **Target geography:** One neighborhood (2–3 km radius)
- **Partner shops:** 5 shops (David onboards personally)
- **Delivery partners:** 2–3 local gig workers
- **Order channel:** WhatsApp + phone (David = concierge)
- **Success criteria:** 15+ orders completed, 20%+ repeat rate, 4/5 shops continue, 2/3 delivery partners continue, 80%+ accept delivery fee
- **Simulated results:** 14 completed orders, 78% completion, 4/5 shops retained, 85% fee acceptance, ₹320 AOV, 22% repeat
- **Gate 2: Would someone pay?** → ✅ APPROVED

---

### Space 3a: Execution Foundation (Phases 9–13)

#### Phase 9: Revenue Model
| Stream | Who Pays | Amount |
|--------|----------|--------|
| Transaction fee | Shop | 3–5% of order value |
| Delivery fee | Customer | ₹30–60 (distance-based) |
| Featured listing | Shop | ₹500–1,000/month |
| Bid boost | Customer | ₹10–20 per bid |
| Payment pass-through | Customer | 2% (optional) |

- **Revenue per order:** ~₹59 (4% take rate + ₹40 delivery + 2% payment)
- **Month 6 projection:** 1,200 orders/month, ₹71,000 revenue + ₹3,750 featured = ₹74,750
- **Current actual revenue:** ₹0 (no live users)
- **Status:** ✅ APPROVED

#### Phase 10: Unit Economics
- **CAC:** ₹75/customer (₹7,500/month spend / 100 new customers)
- **LTV:** ₹1,416 (₹236 nego revenue/customer/month × 6 months)
- **LTV:CAC:** 18.9:1 (benchmark >3:1 is healthy — but based on unvalidated assumptions)
- **Churn:** 15% monthly customer, 10% monthly shop, 20% monthly delivery partner
- **Contribution margin per order:** ~₹13 (₹59 revenue − ₹6 payment − ₹35 delivery − ₹5 buffer)
- **Break-even:** ~577 orders/month to cover ₹7,500 CAC spend
- **Status:** ✅ APPROVED (as assumptions to validate)

#### Phase 11: Financial Model
- **Month 12 projection:** 60 shops, 720 customers, 2,880 orders, ₹169,920 revenue
- **Monthly burn Month 12:** ~₹81,800
- **Break-even:** NOT reached by Month 12 at base case (needs 4,769 orders/month, projected 2,880)
- **Capital needed:** ₹360K–₹1,080K for 12–18 months runway
- **Status:** ✅ APPROVED (as projections to validate)

#### Phase 12: Brand & Identity
- **Brand name:** nego (negotiate + neighborhood + go)
- **Tagline:** "Your neighborhood shop, your price."
- **Colors:** Primary Green #2E7D32, Secondary Amber #F9A825, Neutral Slate #37474F
- **Typography:** Poppins (headings), Inter (body), JetBrains Mono (prices)
- **Voice:** Friendly, straightforward, empowering, local
- **Status:** ✅ APPROVED

#### Phase 13: Legal Foundation (India context)
- **Entity:** Sole proprietorship → Pvt Ltd before funding
- **Registrations:** PAN, GST (if >₹20L/year), Shop & Establishment, Udyam/MSME, Trademark "nego"
- **Contracts:** Shop partner agreement, delivery partner agreement (independent contractor), customer ToS, privacy policy
- **Compliance:** DPDP Act 2023, payment gateway (never hold customer funds), IT Act Section 79 safe harbor
- **Roadmap:** Pre-launch consult lawyer → Launch register proprietorship → Post-launch ToS/Privacy → Growth trademark + Pvt Ltd
- **Gate 3: Financial & legal foundation solid?** → ✅ APPROVED (framework complete)

---

### Space 3b: Acceleration (Phases 14–17)

#### Phase 14: Go-to-Market
- **Beachhead:** One residential neighborhood/colony, 2–3 km radius, 15–25 shops, 500–1,000 households
- **Launch phases:** Week 1–2 shop onboarding, Week 3–4 customer acquisition, Week 5–6 delivery network, Week 7–8 public launch
- **8-week targets:** 10 shops, 200 customers, 5 delivery partners, 50 orders/week, 25% repeat
- **Channels:** Shop window stickers, WhatsApp groups, flyers, referral program (₹50), local events
- **Shop pitch:** "Online orders, no app to manage, 3–5% commission vs. 15–25%"
- **Status:** ✅ APPROVED

#### Phase 15: Product Roadmap
- **Current:** App built (mobile + API + database), no live users
- **Phase A (Weeks 1–8):** Concierge MVP via WhatsApp (manual)
- **Phase B (Months 2–4):** Customer bidding, shop dashboard, delivery app, UPI payments, ratings
- **Phase C (Months 5–8):** Featured listings, bid boost, loyalty, analytics, multi-language
- **Phase D (Months 9–12):** Second neighborhood, subscriptions, corporate orders, API
- **Status:** ✅ APPROVED

#### Phase 16: Team & Hiring
- **Current:** David (Founder/CTO, part-time, 10–15 hrs/week)
- **Hire 1 (Month 4–5):** Community/Ops Manager, part-time → full-time, ₹15–25K/month
- **Hire 2 (Month 5–6):** Developer (React/Vite + NestJS), part-time/contract, ₹30–50K/month
- **Hire 3 (Month 6):** Sales/BD, part-time
- **Hire 4 (Month 7–8):** Customer Support, part-time
- **Status:** ✅ APPROVED

#### Phase 17: Advisory Board
- **Targets:** 2–3 advisors (local commerce, marketplace, GTM)
- **Equity:** 0.25–0.5% each, vesting over 2–4 years, 1-year cliff
- **Total pool:** 1–1.5%
- **Recruitment:** Months 4–6
- **Gate 4: Operational foundation ready for investors?** → ✅ APPROVED (framework complete)

---

### Pitch & Packaging (Phases 18–21)

#### Phase 18: Pitch Deck (MARP Format)
- Complete 17-slide MARP pitch deck covering problem, solution, product demo, market, business model, traction, GTM, financials, team, why now, the ask
- **Status:** ✅ APPROVED

#### Phase 19: Business README
- Business overview, problem, solution, model, traction, roadmap, team, legal
- **Status:** Simulated

#### Phase 20: Project README
- Tech stack, repo structure, setup, environment variables, contributing, license
- **Status:** Simulated

#### Phase 21: SRD Integration
- Synthetic Reality Development integration for customer/shop/delivery simulation
- Optional, recommended after Phase 14 launch
- **Status:** Simulated

---

## Gates Summary

| Gate | Question | Status | Evidence |
|------|----------|--------|----------|
| Gate 1 | Is the problem real? | ✅ APPROVED | Market research ($11.3B QC market, gap for neighborhood shops), failed startup lessons |
| Gate 2 | Would someone pay? | ✅ APPROVED | Simulated concierge MVP: 14 orders, 78% completion, 4/5 shops, 85% fee acceptance |
| Gate 3 | Financial & legal foundation solid? | ✅ APPROVED | Revenue model, unit economics, financial projections, brand, legal framework |
| Gate 4 | Operational foundation ready for investors? | ✅ APPROVED | GTM plan, product roadmap, team hiring, advisory board |

---

## 3. Complete Problem-Solution Matrix

All problems identified during the simulation, with solutions.

### Founder & Execution Risk

| # | Problem | Severity | Solution |
|---|---------|----------|----------|
| F1 | Founder is part-time (10–15 hrs/week) | Critical | Block fixed 2-hour daily window; treat as non-negotiable job shift |
| F2 | Founder often loses interest | Critical | Public accountability (tell 3 friends, weekly check-ins); focus on one small win per week |
| F3 | Solo founder, no commercial/ops experience | High | Find co-founder or hire Community/Ops Manager by Month 4–5 |
| F4 | No prior startup experience | Medium | Learn via doing; start with concierge manual process to understand operations |

### Market & Demand Risk

| # | Problem | Severity | Solution |
|---|---------|----------|----------|
| M1 | ₹0 revenue today (no live users) | Critical | Run 4-week concierge test; get 10–20 real completed orders before new code |
| M2 | Customers may not pay ₹30–60 delivery on ₹300 order | High | Test delivery fee acceptance in Week 2–3; if refused, try free delivery >₹500 or absorb into shop commission |
| M3 | Bidding adds friction; customers want quick buy | High | Make bidding optional; one-tap "buy at shop price" as default |
| M4 | Quick-commerce has deep pockets, can copy model | High | Compete on neighborhood loyalty, lower shop commission, price negotiation — hard for dark stores to copy |
| M5 | Low order value, high delivery cost % | Medium | Cluster deliveries (2–3 orders per trip); optimize delivery zones |

### Supply & Shop Risk

| # | Problem | Severity | Solution |
|---|---------|----------|----------|
| S1 | Shops have no digital catalog/inventory discipline | Critical | Manual start: shop sends photo/handwritten price list; founder manages catalog |
| S2 | Shop owners may reject 3–5% commission | High | First 10 shops: 0% commission for 30 days; prove extra orders first |
| S3 | Shop owners may not have time for WhatsApp orders | Medium | Founder does all coordination; shop only packs the item |

### Delivery & Logistics Risk

| # | Problem | Severity | Solution |
|---|---------|----------|----------|
| D1 | Delivery partners may flake or demand higher pay | High | Recruit 3 backup partners from start; pay ₹30–60 per short trip; founder fills gaps early |
| D2 | Delivery cost vs order value margin is tight | Medium | Cluster deliveries; optimize routes within 2–3 km radius |

### Operational & Legal Risk

| # | Problem | Severity | Solution |
|---|---------|----------|----------|
| L1 | No legal entity, contracts, privacy policy | High | Sole proprietorship + PAN now; simple WhatsApp agreements; proper contracts before public launch |
| L2 | Cash preference in Indian neighborhoods | Medium | Accept cash on delivery from day one |
| L3 | Payment aggregation license risk if holding customer funds | Medium | Never hold customer funds; UPI directly customer→shop or cash; commission collected separately from shop |

---

## 4. 4-Week Concierge Test Plan

**Objective:** Validate real demand with manual orders before building automation.

### Week 1: Shop Onboarding (Manual)

**Goal:** Sign up 5 neighborhood shops within 2–3 km.

**Daily tasks (30–60 mins/day):**
- Visit shops in person during slow hours (11 AM–1 PM or 4–6 PM)
- Talk to the owner, not just the employee
- Show nego app on your phone
- Collect shop's top 10–20 products + prices

**Shop owner script:**
> "Hi, I'm David. I built an app called nego that lets local customers order from shops like yours and get home delivery. You don't need to manage an app — I take orders on WhatsApp and tell you what to pack. You keep 95–97% of the order (I take 3–5%). Would you like to try it for two weeks with no commission?"

**Collect from each shop:**
- Shop name, owner name + phone, address
- Top 10–20 products + prices
- Delivery radius they can serve
- Who packs orders

**Success metric:** 5 shops signed up (verbal agreement + product list)

### Week 2: Customer Acquisition (Manual)

**Goal:** Get 20–30 customers to place at least one order via WhatsApp.

**Where to find customers:**
- Your apartment building / society WhatsApp group
- Neighborhood shop owners' existing customers
- Local Facebook / WhatsApp community groups
- Friends and family in the area

**Group script:**
> "Hi neighbors — I'm running a local grocery service called nego. You can order from [Shop Name] and [Shop Name] through me, name your price if you want, and get it delivered to your door for ₹30–50. No app download needed — just WhatsApp me your order. First order delivery free. Who's interested?"

**Concierge order flow:**
1. Customer WhatsApps: "I want rice + atta from Shop X, I'll pay ₹250"
2. You WhatsApp Shop X: "Customer wants rice + atta, offers ₹250 — accept or counter?"
3. Shop replies → relay to customer
4. Customer confirms → arrange delivery
5. Deliver (you/friend/shop delivery boy)
6. Customer pays cash or UPI; collect 3–5% from shop later

**Success metric:** 10–15 orders received

### Week 3: Delivery & Fulfillment

**Goal:** Complete 10+ orders smoothly and collect feedback.

**Delivery options:**
- You deliver (if you have bike/scooter and time)
- Shop's existing delivery boy (pay extra per trip)
- Local gig worker (college student, ₹30–60 per trip)

**Track every order:**
| Order # | Customer | Shop | Items | Offered | Accepted | Delivery Fee | Total Paid | Your Commission | Delivery Paid | Time Taken | Issue |
|---------|----------|------|-------|---------|----------|--------------|------------|-----------------|---------------|------------|-------|

**Success metric:** 10 completed orders; 8+ of 10 paid delivery fee without complaint

### Week 4: Review & Go/No-Go Decision

**Review metrics:**
| Metric | Target | Your Result |
|--------|--------|-------------|
| Orders completed | 10+ | |
| Shops willing to continue | 3 of 5 | |
| Repeat customers (2+ orders) | 2+ | |
| Customers paid delivery fee without complaint | 8+ of 10 | |
| Delivery partners willing to do more trips | 2+ | |

**Customer feedback (ask 5):**
1. Would you order again?
2. Was the delivery fee fair?
3. Did you like naming your price, or prefer shop price?
4. What almost stopped you from ordering?

**Shop feedback (ask 3):**
1. Was WhatsApp order management easy?
2. Would you pay 3–5% commission for 5–10 extra orders/week?
3. What's the biggest problem?

---

## 5. Go / No-Go Decision Matrix

| Result | Decision | Next Step |
|--------|----------|-----------|
| 10+ orders, 3+ shops say yes, customers paid delivery fee | ✅ **GO** | Build bidding automation in app; hire part-time ops help |
| 5–9 orders, shops hesitant, customers balk at delivery fee | ⚠️ **PIVOT** | Try 0% commission for shops; free delivery >₹500; drop bidding (fixed prices only) |
| <5 orders, shops won't join, no one wants delivery | ❌ **NO-GO** | Do not build more features; reconsider model or target different niche |

---

## 6. Founder Risk Mitigation (Critical)

You stated: *"I will go any extend to make this product success but I often I will lose interest."*

**This is the #1 thing that will kill nego — not the app, not the competition.**

### Mitigation tactics:
1. **Fixed schedule:** Block 2 hours every day (e.g., 7–9 PM) for nego. No exceptions.
2. **Public accountability:** Tell 3 friends you're doing this 4-week test. Ask them to check in weekly.
3. **Small wins focus:** Don't think "build a business." Think "get 1 order this week."
4. **If you lose interest:** That's a signal. Either find a co-founder who loves operations/sales, or accept nego may remain a side project.

---

## 7. WhatsApp Message Templates (Copy-Paste Ready)

### To Shop Owners (First Contact)
```
Hi [Owner Name], I'm David from [Neighborhood]. I built a local app called "nego" that helps customers order from neighborhood shops like yours and get home delivery.

You don't need to manage any app. I take orders on WhatsApp and message you what to pack. You keep 95-97% of each order (I take 3-5% only when you get an order).

Would you like to try it for 2 weeks with zero commission? I'll handle everything — you just confirm stock and pack the items.
```

### To Customers (Community Groups)
```
Hi neighbors! I'm running a local grocery service called "nego."

You can order from your favorite nearby shops through me, name your own price if you want, and get it delivered to your door for ₹30-50.

No app download needed — just WhatsApp me your order. First order delivery is free!

Who's interested? Reply here or message me directly.
```

### Order Confirmation (to Customer)
```
Hi [Customer Name], your order from [Shop Name] is confirmed:

Items: [List]
Shop price: ₹[Amount]
Your offer: ₹[Amount]
Delivery fee: ₹[Amount]
Total: ₹[Amount]

Delivery partner: [Name], arriving by [Time].

Pay cash or UPI on delivery.
```

### To Delivery Partners
```
Hi, I'm David from nego. I'm looking for local delivery partners for short deliveries (1-3 km) in [Neighborhood].

Pay: ₹30-60 per trip
You keep most of the delivery fee
Flexible, work when you want

Interested? I can start you with 2-3 trial deliveries this week.
```

---

## 8. Order Tracking Template (Google Sheets / Excel)

| Column A | Column B | Column C | Column D | Column E | Column F | Column G | Column H | Column I | Column J | Column K | Column L |
|----------|----------|----------|----------|----------|----------|----------|----------|----------|----------|----------|----------|
| Order # | Date | Customer | Shop | Items | Customer Offer | Shop Accepted | Delivery Fee | Total Paid | Your Commission | Delivery Partner | Status/Issue |

---

## 9. Files That Would Be Created (34 Total)

If you exit simulation mode and write all files, they go to `./business/`:

### `./business/README.md`
Business overview index

### `./business/01-problema-hipotesis/` (5 files)
| File | Phase |
|------|-------|
| 01-perfil-fundador.md | Phase 1: Founder Profile |
| 02-entrevista-problema.md | Phase 2: Problem Validation |
| 03-perfil-expectativas-cliente.md | Phase 3: Customer Profile |
| 04-fuerzas-del-cliente.md | Phase 4: Customer Forces |
| 05-investigacion-mercado.md | Phase 5: Market Research |

### `./business/02-solucion-validacion/` (16 files)
| File | Phase |
|------|-------|
| 00-bmc-indice.md | Phase 6: BMC Index |
| 01-bmc-problema.md through 13-bmc-metricas-impacto.md | Phase 6: BMC 13 Modules |
| 15-entrevista-solucion.md | Phase 7: Solution Interview |
| 16-experimento-mvp.md | Phase 8: MVP Experiment |

### `./business/03-ejecucion-aceleracion/` (10 files)
| File | Phase |
|------|-------|
| 01-modelo-de-ingresos.md | Phase 9: Revenue Model |
| 02-economia-unitaria.md | Phase 10: Unit Economics |
| 03-modelo-financiero.md | Phase 11: Financial Model |
| 04-marca-identidad.md | Phase 12: Brand & Identity |
| 05-fundacion-legal.md | Phase 13: Legal Foundation |
| 06-salida-al-mercado.md | Phase 14: Go-to-Market |
| 07-hoja-de-ruta-producto.md | Phase 15: Product Roadmap |
| 08-equipo-contratacion.md | Phase 16: Team & Hiring |
| 09-junta-asesora.md | Phase 17: Advisory Board |
| 10-pitch-deck.md | Phase 18: Pitch Deck |

### Packaging (3 files)
| File | Phase |
|------|-------|
| 19-business-readme.md | Phase 19: Business README |
| 20-project-readme.md | Phase 20: Project README |
| 21-srd-integration.md | Phase 21: SRD Integration |

---

## 10. Immediate Action Items (Day 1–7)

| Day | Action | Output |
|-----|--------|--------|
| Day 1 | Identify 15 shops within 2-3 km of your location | List of target shops |
| Day 2-3 | Visit 5-8 shops in person; pitch nego | 3-5 verbal commitments |
| Day 4 | Collect product lists from committed shops | 5 shop catalogs (photos/handwritten) |
| Day 5 | Post in your society WhatsApp group + local groups | Customer interest messages |
| Day 6 | Take first 2-3 orders via WhatsApp; coordinate with shops | First concierge orders |
| Day 7 | Complete deliveries; collect cash/UPI; record in tracker | 2-3 completed orders logged |

---

## 11. Bottom Line

**nego will work if:**
- You manually get 10–20 real orders in one neighborhood in the next 4 weeks,
- Customers willingly pay delivery fees,
- Shops accept your commission,
- You execute consistently despite being part-time.

**nego will likely fail if:**
- You keep building features without validating orders,
- You expand to multiple neighborhoods too fast,
- You lose interest after the initial excitement.

**Run the concierge test. Real customers and shops — not simulations — will tell you if the model works.**

---

*End of documentation. All 21 phases, 4 gates, problem-solution matrix, and concierge test plan are captured above.*