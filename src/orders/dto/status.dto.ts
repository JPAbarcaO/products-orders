import { IsEnum, IsOptional } from "class-validator";
import { Order, OrderStatus } from "generated/prisma";
import { OrderStatusList } from "../enum/order.enum";

export class StatusDto {

    @IsOptional()
    @IsEnum(OrderStatusList,
        {
            message: `status must be one of the following values: ${OrderStatusList.join(', ')}`
        })
    status: OrderStatus;
}