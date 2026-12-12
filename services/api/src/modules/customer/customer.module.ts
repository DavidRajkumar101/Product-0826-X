import { Module } from "@nestjs/common";
import { CustomerController } from "./customer.controller";
import { CustomerService } from "./customer.service";
import { PhotoUploadInterceptor } from "./photo";

@Module({
  controllers: [CustomerController],
  providers: [CustomerService, PhotoUploadInterceptor],
})
export class CustomerModule {}
