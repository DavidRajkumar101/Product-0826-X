import { Controller, Get, Param, ParseUUIDPipe, Query } from "@nestjs/common";
import { Public } from "../../common/auth";
import { CatalogService } from "./catalog.service";

function toInt(value: string | undefined, fallback: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.min(Math.floor(parsed), max);
}

@Controller("catalog")
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get("categories")
  categories() {
    return this.catalog.categories();
  }

  @Public()
  @Get("products")
  products(
    @Query("q") q?: string,
    @Query("categoryId") categoryId?: string,
    @Query("minPricePaise") minPricePaise?: string,
    @Query("maxPricePaise") maxPricePaise?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    return this.catalog.products({
      q,
      categoryId: categoryId || undefined,
      minPricePaise: minPricePaise === undefined ? undefined : toInt(minPricePaise, 0, 10_000_000),
      maxPricePaise: maxPricePaise === undefined ? undefined : toInt(maxPricePaise, 0, 10_000_000),
      limit: toInt(limit, 20, 50),
      offset: toInt(offset, 0, 100_000),
    });
  }

  @Public()
  @Get("autosuggest")
  autosuggest(@Query("q") q?: string, @Query("limit") limit?: string) {
    return this.catalog.autosuggest(q ?? "", toInt(limit, 5, 10));
  }

  @Public()
  @Get("products/:id")
  product(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.catalog.product(id);
  }
}
