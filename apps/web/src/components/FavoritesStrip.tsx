import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { StaggeredList } from "./motion";

interface FavoriteShop {
  shopId: string;
  name: string;
  area: string | null;
  rating: number;
  isOpen: boolean;
  isAcceptingOrders: boolean;
}

export function FavoritesStrip() {
  const { token, user } = useAuth();
  const [favorites, setFavorites] = useState<FavoriteShop[] | null>(null);

  useEffect(() => {
    if (!token || user?.role !== "CUSTOMER") { setFavorites(null); return; }
    api<FavoriteShop[]>("/favorites", { token }).then(setFavorites).catch(() => setFavorites([]));
  }, [token, user]);

  if (!token || user?.role !== "CUSTOMER" || !favorites || favorites.length === 0) return null;

  return (
    <section className="section" aria-label="Favorite shops">
      <div className="section-head">
        <div>
          <span className="section-eyebrow">YOUR FAVORITES</span>
          <h2>Saved shops</h2>
        </div>
      </div>
      <StaggeredList staggerMs={40} containerProps={{ className: "fav-strip" }}>
        {favorites.map((shop) => (
          <Link key={shop.shopId} className="fav-card" to={`/shops/${shop.shopId}`}>
            <span className="fav-avatar" aria-hidden>{shop.name.slice(0, 1)}</span>
            <strong>{shop.name}</strong>
            <small>{shop.area ?? "nearby"} · <Icon name="star" size={10} className="icon-inline" /> {shop.rating.toFixed(1)}</small>
            <span className={`badge ${shop.isAcceptingOrders ? "open" : "neutral"}`}>
              {shop.isAcceptingOrders ? "open" : "closed"}
            </span>
          </Link>
        ))}
      </StaggeredList>
    </section>
  );
}
