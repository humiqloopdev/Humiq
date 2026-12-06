import { CallHandler, ExecutionContext, HttpException, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { writeAudit } from '../audit/audit.util';
import { AuthUser } from '../decorators/current-user.decorator';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Records every state-changing request (success or failure) in audit_logs: who, what, which record, and the
// outcome. Request VALUES are never stored (they can hold passwords, answers, resumes); only the field names
// that were sent. Runs after the auth guard, so authenticated requests carry their user.
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest();
    if (!MUTATING.has(req.method)) return next.handle();

    const res = http.getResponse();
    const started = Date.now();
    // `complete` fires once per request (streamed responses emit many times, so `next` would log repeatedly).
    return next.handle().pipe(
      tap({
        complete: () => void this.record(req, res.statusCode, started),
        error: (err) => void this.record(req, err instanceof HttpException ? err.getStatus() : 500, started),
      }),
    );
  }

  private record(req: any, statusCode: number, started: number) {
    const user = req.user as AuthUser | undefined;
    const route: string = req.route?.path ?? req.path ?? '';
    const params: Record<string, string> = req.params ?? {};
    const resource = route.split('/').filter(Boolean).find((s) => s !== 'api' && !s.startsWith(':')) ?? null;
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : null;

    return writeAudit(this.prisma, {
      actorId: user?.id,
      actorEmail: user?.email ?? (typeof body?.email === 'string' ? body.email : null),
      actorRole: user?.role,
      action: `${req.method} ${route}`,
      targetType: resource,
      targetId: Object.values(params)[0] ?? null,
      method: req.method,
      path: req.originalUrl?.split('?')[0] ?? req.path,
      statusCode,
      ip: req.ip,
      userAgent: req.headers?.['user-agent'],
      metadata: { params, bodyFields: body ? Object.keys(body).slice(0, 50) : [], durationMs: Date.now() - started },
    });
  }
}
