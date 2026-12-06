import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    // A value the database schema cannot accept (e.g. an unknown enum) is the caller's mistake, not a server fault.
    const badInput = exception instanceof Prisma.PrismaClientValidationError;

    // Errors from the body parser (e.g. 413 payload too large) carry their own 4xx status.
    const own = (exception as { status?: unknown })?.status;
    const clientStatus = typeof own === 'number' && own >= 400 && own < 500 ? own : undefined;

    const status = exception instanceof HttpException ? exception.getStatus() : badInput ? HttpStatus.BAD_REQUEST : clientStatus ?? HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException ? exception.getResponse() : badInput ? 'One or more fields have an invalid value' : clientStatus ? 'Request could not be processed' : 'Internal server error';

    if (status >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : exception);
    }

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      ...(typeof message === 'string' ? { message } : (message as object)),
    });
  }
}
