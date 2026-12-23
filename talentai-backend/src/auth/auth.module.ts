import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthJsMiddleware } from './auth.middleware';

@Module({
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Everything under /api/auth/* (signin, callback, session, csrf, signout)
    // is handled directly by Auth.js, bypassing Nest controllers/guards.
    // The role-specific signup routes are ordinary Nest controller endpoints, so they are excluded.
    consumer
      .apply(AuthJsMiddleware)
      .exclude(
        { path: 'auth/candidate/signup', method: RequestMethod.POST },
        { path: 'auth/employer/signup', method: RequestMethod.POST },
        { path: 'auth/password/reset', method: RequestMethod.POST },
        { path: 'auth/password/reset/confirm', method: RequestMethod.POST },
      )
      .forRoutes({ path: 'auth/*', method: RequestMethod.ALL });
  }
}
