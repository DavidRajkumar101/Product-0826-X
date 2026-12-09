import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { Type } from "class-transformer";
import { ArrayMinSize, IsArray, IsInt, IsUUID, Min, ValidateNested } from "class-validator";
import { Public } from "../../common/auth";
import { CatalogService } from "./catalog.service";

class BasketLineDto {
  @IsUUID()
  shopProductId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

class QuoteDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BasketLineDto)
  items!: BasketLineDto[];
}

@Controller("shops")
export class ShopsController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get(":id")
  shop(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.catalog.shop(id);
  }

  @Public()
  @Get(":id/products")
  listings(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("categoryId") categoryId?: string,
  ) {
    return this.catalog.listings(id, categoryId || undefined);
  }

  @Public()
  @Post(":id/quote")
  quote(@Param("id", new ParseUUIDPipe()) id: string, @Body() body: QuoteDto) {
    return this.catalog.quoteForBasket(id, body.items);
  }
}
