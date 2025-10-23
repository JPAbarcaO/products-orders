import { HttpStatus, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { PrismaClient } from '@prisma/client';
import { firstValueFrom } from 'rxjs';
import { NATS_SERVICE } from 'src/config';
import { OrderPaginationDto } from './dto';
import { ChangeOrderStatusDto } from './dto/change-order-status.dto';
import { CreateOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrdersService extends PrismaClient implements OnModuleInit {

  private readonly logger = new Logger(OrdersService.name);

  /**
   * Constructor del servicio de órdenes
   * @param client Cliente proxy para comunicación mediante NATS
   */
  constructor(
    @Inject(NATS_SERVICE) private readonly client: ClientProxy
  ) {
    super();
  }

  /**
   * Método del ciclo de vida que se ejecuta cuando el módulo se inicializa
   * Establece la conexión con la base de datos
   */
  async onModuleInit() {
    await this.$connect();
    this.logger.log('Connected to the database');
  }

  /**
   * Crea una nueva orden en el sistema
   * @param createOrderDto DTO con la información necesaria para crear la orden
   * @returns La orden creada con todos sus detalles
   * @throws RpcException si hay un error al validar los productos o crear la orden
   * 
   * El proceso incluye:
   * 1. Validación de productos con el microservicio de productos
   * 2. Cálculo del monto total basado en precios y cantidades
   * 3. Cálculo del total de items
   * 4. Creación de la orden en la base de datos
   */
  async create(createOrderDto: CreateOrderDto) {

    try {

      //generate product ids array from createOrderDto items
      const productIds = createOrderDto.items.map(item => item.productId);
      const products: any[] = await firstValueFrom(
        this.client.send({ cmd: 'validate_products' }, productIds)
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

  /**
   * Obtiene todas las órdenes del sistema con paginación
   * @param orderPaginationDto DTO con los parámetros de paginación y filtros
   * @returns Objeto con los datos paginados y metadata de paginación
   * 
   * La respuesta incluye:
   * - data: Array de órdenes para la página actual
   * - meta: Información de paginación (total, página actual, última página)
   * 
   * Valores por defecto:
   * - page: 1
   * - limit: 10
   */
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

  /**
   * Busca una orden específica por su ID
   * @param id Identificador único de la orden
   * @returns La orden encontrada con sus items y detalles de productos
   * @throws RpcException si la orden no existe
   * 
   * El método:
   * 1. Busca la orden en la base de datos
   * 2. Incluye los items de la orden
   * 3. Obtiene información adicional de los productos mediante el microservicio
   * 4. Combina la información para retornar una respuesta completa
   */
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
      this.client.send({ cmd: 'validate_products' }, productId)
    );


    return {
      ...order,
      orderItem: order.OrderItem.map(orderItem => ({
        ...orderItem,
        name: products.find(product => product.id === orderItem.productId).name,
      }))
    };
  }

  /**
   * Actualiza el estado de una orden
   * @param changeOrderStatusDto DTO con el ID de la orden y el nuevo estado
   * @returns La orden actualizada
   * @throws RpcException si la orden no existe
   * 
   * Características:
   * - Verifica la existencia de la orden antes de actualizar
   * - Si el estado nuevo es igual al actual, retorna la orden sin cambios
   * - Actualiza el estado solo si es diferente al actual
   */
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
