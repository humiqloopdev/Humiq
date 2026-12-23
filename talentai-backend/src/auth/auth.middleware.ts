import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { ExpressAuth } from '@auth/express';
import { PrismaService } from '../common/prisma/prisma.service';
import { buildAuthConfig } from './auth.config';

export function isPasswordResetControllerRequest(method: string, originalUrl: string): boolean {
  const pathname = originalUrl.split('?')[0];
  return method.toUpperCase() === 'POST'
    && /(?:^|\/)auth\/password\/reset(?:\/confirm)?\/?$/.test(pathname);
}

// Mounts Auth.js's Express handler for everything under /api/auth/*
// (signin, callback, session, signout, csrf). This is what handles
// POST /api/auth/callback/credentials for the Candidate/Employer/Admin
// "Login page" steps in the flow diagram.
@Injectable()
export class AuthJsMiddleware implements NestMiddleware {
  private handler: ReturnType<typeof ExpressAuth>;

  constructor(private prisma: PrismaService) {
    this.handler = ExpressAuth(buildAuthConfig(this.prisma));
  }

  use(req: Request, res: Response, next: NextFunction) {
    if (isPasswordResetControllerRequest(req.method, req.originalUrl)) {
      return next();
    }

    // @auth/express derives its basePath from req.baseUrl, which Nest leaves
    // empty for middleware bound via forRoutes; restore the full mount path.
    req.baseUrl = req.originalUrl.split('?')[0];
    return this.handler(req, res, next);
  }
}
