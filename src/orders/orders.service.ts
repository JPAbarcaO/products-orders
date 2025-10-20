import { HttpStatus, Inject, Injectable, Logger, OnModuleInit, ParseUUIDPipe } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { CreateOrderDto } from './dto/create-order.dto';
import { ClientProxy, Payload, RpcException } from '@nestjs/microservices';
import { Or } from 'generated/prisma/runtime/library';
import { OrderPaginationDto } from './dto';
import { firstValueFrom, last } from 'rxjs';
import { ChangeOrderStatusDto } from './dto/change-order-status.dto';
import { PRODUCT_SERVICE } from 'src/config';
import { Order } from '../../generated/prisma/index';

@Injectable()
export class OrdersService extends PrismaClient implements OnModuleInit {

  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @Inject(PRODUCT_SERVICE) private readonly productClient: ClientProxy
  ) {
    super();
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.log('Connected to the database');
  }

  async create(createOrderDto: CreateOrderDto) {

    try {

      //generate product ids array from createOrderDto items
      const productIds = createOrderDto.items.map(item => item.productId);
      const products: any[] = await firstValueFrom(
        this.productClient.send({ cmd: 'validate_products' }, productIds)
      );

      // Calculate total amount
      const totalAmount = createOrderDto.items.reduce((acc, orderItem) => {
        const price = products.find((product) => product.id === orderItem.productId).price;
        return price * orderItem.quantity;
      }, 0);

      const totalItems = createOrderDto.items.reduce((acc, orderItem) => acc + orderItem.quantity, 0);

      // Create order in the database y transaction in DB
      const order = await this.order.create({
        data: {
          totalAmount: totalAmount,
          totalItems: totalItems,
          OrderItem: {
            createMany: {
              data: []
            }
          }
        }
      });
      //no es necesario el return porque el create ya devuelve el order creado
      return order;


    } catch (error) {
      throw new RpcException({ message: 'Error validating products', code: HttpStatus.BAD_REQUEST });

    }
  }

  async findAll(orderPaginationDto: OrderPaginationDto) {
    const { page = 1, limit = 10, status } = orderPaginationDto;
    const currentPage = Number(page) > 0 ? Number(page) : 1;
    const perPage = Number(limit) > 0 ? Number(limit) : 10;

    const totalPages = await this.order.count({
      where: {
        status,
      }
    });

    return {
      data: await this.order.findMany({
        skip: (currentPage - 1) * perPage,
        take: perPage,
        where: {
          status
        }
      }),
      meta: {
        total: totalPages,
        page: currentPage,
        lastPage: Math.ceil(totalPages / perPage),
      }
    };
  }

  async findOne(id: string) {
    const order = await this.order.findUnique({
      where: { id },
      include: {
        OrderItem: {
          select: {
            price: true,
            quantity: true,
            productId: true
          }
        }
      }
    });
    if (!order) {
      throw new RpcException({ message: 'Order not found', code: HttpStatus.NOT_FOUND });
    }

    const productId = order.OrderItem.map(orderItem => orderItem.productId);
    const products: any[] = await firstValueFrom(
      this.productClient.send({ cmd: 'validate_products' }, productId)
    );


    return {
      ...order,
      orderItem: order.OrderItem.map(orderItem => ({
        ...orderItem,
        name: products.find(product => product.id === orderItem.productId).name,
      }))
    };
  }

  async changeOrderStatus(changeOrderStatusDto: ChangeOrderStatusDto) {
    const { id, status } = changeOrderStatusDto;
    const order = await this.findOne(id);

    if (order!.status === status) {
      return order;
    }

    return this.order.update({
      where: { id },
      data: { status }
    });
  }
}
