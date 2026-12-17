import { useCart } from "../lib/cart";
import { useI18n } from "../lib/i18n";

export function SavedBaskets() {
  const { savedBaskets, shopId, resumeBasket } = useCart();
  const { t } = useI18n();
  const others = savedBaskets.filter((basket) => basket.shopId !== shopId);
  if (others.length === 0) return null;

  return (
    <section className="saved-baskets" aria-labelledby="saved-baskets-heading">
      <div>
        <h2 id="saved-baskets-heading">{t("cart.savedTitle")}</h2>
        <p className="small muted">{t("cart.savedHint")}</p>
      </div>
      <div className="saved-basket-list">
        {others.map((basket) => {
          const count = basket.lines.reduce((total, line) => total + line.quantity, 0);
          const shop = basket.shopName ?? "";
          return (
            <button
              type="button"
              key={basket.shopId}
              className="saved-basket-button"
              onClick={() => resumeBasket(basket.shopId!)}
              aria-label={t("cart.resumeFor", { shop })}
            >
              <span><strong>{shop}</strong><small>{t("cart.savedItems", { count })}</small></span>
              <span className="saved-basket-resume">{t("cart.resume")} →</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
