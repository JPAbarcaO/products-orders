import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { env } from 'process';
import { NATS_SERVICE } from 'src/config';

@Module({
    imports: [
        // ClientsModule.register([
        //   {
        //     name: ORDER_SERVICE,
        //     transport: Transport.TCP,
        //     options: {
        //       host: env.orderMicroserviceHost,
        //       port: env.orderMicroservicePort,
        //     },
        //   },
        // ]),
        ClientsModule.register([
            {
                name: NATS_SERVICE,
                transport: Transport.NATS,
                options: {
                    servers: env.natsServers,
                },
            },
        ]),
    ],
    exports: [
        // ClientsModule.register([
        //   {
        //     name: ORDER_SERVICE,
        //     transport: Transport.TCP,
        //     options: {
        //       host: env.orderMicroserviceHost,
        //       port: env.orderMicroservicePort,
        //     },
        //   },
        // ]),
        ClientsModule.register([
          {
            name: NATS_SERVICE,
            transport: Transport.NATS,
            options: {
              servers: env.natsServers,
            },
          },
        ]),
      ],
})
export class NatsModule { }
