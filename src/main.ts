import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';
import { env } from './config';


async function bootstrap() {
  const logger = new Logger('OrderMs');

  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.TCP,
    options: { port: env.port },
  });
  await app.listen();
  logger.log(`Application running on port ${env.port}`);
}
bootstrap();
