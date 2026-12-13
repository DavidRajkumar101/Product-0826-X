import { Controller, Delete, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { FavoritesService } from "./favorites.service";

@Controller("favorites")
@Roles("CUSTOMER")
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.favorites.list(user.id);
  }

  @Post(":shopId")
  add(@CurrentUser() user: AuthUser, @Param("shopId", new ParseUUIDPipe()) shopId: string) {
    return this.favorites.add(user.id, shopId);
  }

  @Delete(":shopId")
  remove(@CurrentUser() user: AuthUser, @Param("shopId", new ParseUUIDPipe()) shopId: string) {
    return this.favorites.remove(user.id, shopId);
  }
}
