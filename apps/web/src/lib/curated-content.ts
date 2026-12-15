export function categoryArt(name: string): string | null {
  const value = name.toLowerCase();
  if (value.includes("fruit") || value.includes("veget")) return "/products/tomato-nattu.jpg";
  if (value.includes("dairy") || value.includes("milk") || value.includes("egg")) return "/products/amul-taaza-toned-milk.jpg";
  if (value.includes("atta") || value.includes("rice") || value.includes("dal") || value.includes("staple")) return "/products/aashirvaad-whole-wheat-atta.jpg";
  if (value.includes("snack") || value.includes("biscuit") || value.includes("munch")) return "/products/britannia-dark-fantasy.jpg";
  if (value.includes("tea") || value.includes("coffee") || value.includes("beverage")) return "/products/tata-tea-gold.jpg";
  if (value.includes("clean") || value.includes("care")) return "/products/dettol-original-soap.jpg";
  return null;
}

const BREAKFAST_PATTERN = /milk|bread|egg|banana|tea|coffee|nescafe|butter|curd|paneer/i;

export function isBreakfast(product: { name: string }): boolean {
  return BREAKFAST_PATTERN.test(product.name);
}

export function isUnder50(product: { best_price_paise: number | null }): boolean {
  const price = product.best_price_paise;
  return price !== null && Number.isFinite(price) && price >= 0 && price < 5000;
}

export function shopTone(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return hash % 6;
}
