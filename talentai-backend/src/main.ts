import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { findProdUrlProblems } from './config/prod-urls';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.use(cookieParser());

  // Refuse to start in production unless the public-facing URLs are set, are https and do not point at this machine.
  if (process.env.NODE_ENV === 'production') {
    const problems = findProdUrlProblems(process.env);
    if (problems.length) throw new Error(`Production URL mapping is wrong: ${problems.join('; ')}`);
  }

  // Global prefix + version are env-driven (API_PREFIX / API_VERSION) so the
  // whole API surface can be re-namespaced without touching route decorators.
  const prefix = config.get<string>('apiPrefix')!;
  app.setGlobalPrefix(prefix, { exclude: [] });

  app.enableCors({
    origin: config.get<string[]>('corsOrigins'),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Humiq Loop API')
    .setDescription('Candidate, Employer, Admin and Payroll modules')
    .setVersion(config.get<string>('apiVersion')!)
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(`${prefix}/docs`, app, document);

  const port = config.get<number>('port')!;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`Humiq Loop API listening on port ${port} under /${prefix}  (docs: /${prefix}/docs)`);
}
bootstrap();
