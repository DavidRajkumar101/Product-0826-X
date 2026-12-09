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
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    return this.catalog.products({
      q,
      categoryId: categoryId || undefined,
      limit: toInt(limit, 20, 50),
      offset: toInt(offset, 0, 100_000),
    });
  }

  @Public()
  @Get("products/:id")
  product(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.catalog.product(id);
  }
}
