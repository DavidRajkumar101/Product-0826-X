import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductRail, type ProductHit } from "../ProductRail";
import { I18nProvider } from "../../lib/i18n";

const captured = vi.hoisted(() => ({ layoutIds: [] as string[] }));

vi.mock("framer-motion", () => {
  const capture = (props: { layoutId?: string }) => {
    if (props.layoutId) captured.layoutIds.push(props.layoutId);
  };
  return {
    motion: {
      div: ({ children, ...props }: any) => { capture(props); return <div {...props}>{children}</div>; },
      article: ({ children, ...props }: any) => { capture(props); return <article {...props}>{children}</article>; },
      h4: ({ children, ...props }: any) => { capture(props); return <h4 {...props}>{children}</h4>; },
      img: (props: any) => <img {...props} />,
    },
    AnimatePresence: ({ children }: any) => <>{children}</>,
  };
});

const product: ProductHit = {
  id: "amul-taaza",
  name: "Amul Taaza Toned Milk",
  brand: "Amul",
  unit: "500 ml",
  pack_size: "500 ml",
  best_price_paise: 2600,
  shop_count: 3,
  image_url: "/products/amul-taaza-toned-milk.jpg",
};

function props(id: string) {
  return {
    id,
    eyebrow: "TEST RAIL",
    title: id,
    actionLabel: "Bid",
    actionTo: "/bids/new",
  };
}

describe("ProductRail integration", () => {
  beforeEach(() => {
    captured.layoutIds.length = 0;
  });

  it("namespaces shared-layout IDs when the same product appears in multiple rails", () => {
    render(
      <I18nProvider>
        <MemoryRouter>
          <ProductRail {...props("fresh-picks")} products={[product]} />
          <ProductRail {...props("under-50")} products={[product]} />
        </MemoryRouter>
      </I18nProvider>,
    );

    expect(captured.layoutIds).toContain("fresh-picks:product-image-amul-taaza");
    expect(captured.layoutIds).toContain("under-50:product-image-amul-taaza");
    expect(captured.layoutIds).toContain("fresh-picks:product-name-amul-taaza");
    expect(captured.layoutIds).toContain("under-50:product-name-amul-taaza");
    expect(new Set(captured.layoutIds).size).toBe(captured.layoutIds.length);
  });

  it("shows one terminal error without a perpetual skeleton", () => {
    render(<I18nProvider><MemoryRouter><ProductRail {...props("fresh-picks")} products={null} error="Catalog unavailable" /></MemoryRouter></I18nProvider>);
    expect(screen.getByText("Could not load products")).toBeInTheDocument();
    expect(document.querySelectorAll(".skeleton-card")).toHaveLength(0);
  });

  it("omits curated rails when the shared catalog request failed", () => {
    const { container } = render(
      <I18nProvider>
        <MemoryRouter>
          <ProductRail {...props("breakfast")} products={null} error="Catalog unavailable" hideOnError />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
