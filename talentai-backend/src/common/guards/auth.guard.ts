import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { decode } from '@auth/core/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

// Verifies the Auth.js session JWT issued by the ExpressAuth middleware mounted
// at /api/auth/*. Auth.js stores the session as an encrypted JWT in a cookie
// (authjs.session-token, or __Secure-authjs.session-token behind HTTPS).
//
// NOTE: the exact `decode()` signature can shift between @auth/core minor
// versions - pin the version in package.json and confirm against installed
// node_modules/@auth/core/jwt.d.ts before deploying.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    // Auth.js picks the cookie name from the protocol it sees, which behind a reverse proxy can differ
    // from NODE_ENV, so accept either name. The cookie name is also the JWT salt used to decrypt it.
    const secureCookieName = '__Secure-authjs.session-token';
    const plainCookieName = 'authjs.session-token';

    const bearer = request.headers['authorization']?.replace('Bearer ', '');
    const cookieName = request.cookies?.[secureCookieName] ? secureCookieName : plainCookieName;
    const cookieToken = request.cookies?.[cookieName];
    const token = bearer || cookieToken;

    if (!token) {
      throw new UnauthorizedException('No session token provided');
    }

    try {
      const payload = await decode({
        token,
        secret: this.config.get<string>('auth.secret')!,
        salt: cookieName,
      } as any);

      if (!payload || !payload.sub) {
        throw new UnauthorizedException('Invalid session');
      }

      request.user = {
        id: payload.sub,
        email: (payload as any).email,
        role: (payload as any).role,
      };
      return true;
    } catch (err) {
      throw new UnauthorizedException('Invalid or expired session');
    }
  }
}
