import type { ExpressAuthConfig } from '@auth/express';
import Credentials from '@auth/core/providers/credentials';
import { PrismaAdapter } from '@auth/prisma-adapter';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../common/prisma/prisma.service';
import { writeAudit } from '../common/audit/audit.util';

// Builds the Auth.js configuration used by the ExpressAuth middleware.
// Handles the "Login page -> Credentials valid?" step of the Candidate and
// Employer flows, and the seeded-account login for Admin.
//
// NOTE: typed against @auth/express's own `ExpressAuthConfig` (not
// `@auth/core`'s `AuthConfig` directly) because @auth/express, @auth/core and
// @auth/prisma-adapter can each resolve their own nested copy of @auth/core
// depending on the lockfile, and their exported types aren't assignable to
// each other 1:1. Keeping `@auth/core` pinned to the same version
// @auth/express depends on (see package.json) lets npm dedupe them; this
// return type is the remaining belt-and-braces fix.
export function buildAuthConfig(prisma: PrismaService): ExpressAuthConfig {
  return {
    adapter: PrismaAdapter(prisma as any),
    secret: process.env.AUTH_SECRET,
    trustHost: (process.env.AUTH_TRUST_HOST || 'true') === 'true',
    // Decide cookie security from the public AUTH_URL, not from proxy headers that may be missing.
    useSecureCookies: (process.env.AUTH_URL || '').startsWith('https://'),
    session: { strategy: 'jwt' },
    providers: [
      Credentials({
        name: 'Credentials',
        credentials: {
          email: { label: 'Email', type: 'email' },
          password: { label: 'Password', type: 'password' },
        },
        authorize: async (credentials) => {
          if (!credentials?.email || !credentials?.password) return null;

          // Failed attempts are recorded too (email only; the password is never logged).
          const failed = (reason: string, userId?: string) =>
            writeAudit(prisma, { actorId: userId, actorEmail: String(credentials.email), action: 'auth.login.failed', targetType: 'User', targetId: userId, metadata: { reason } });

          const user = await prisma.user.findUnique({
            where: { email: String(credentials.email) },
          });
          if (!user) { await failed('unknown_email'); return null; }
          if (!user.isActive) { await failed('account_inactive', user.id); return null; }

          const valid = await bcrypt.compare(String(credentials.password), user.passwordHash);
          if (!valid) { await failed('wrong_password', user.id); return null; }

          return {
            id: user.id,
            email: user.email,
            name: user.fullName,
            role: user.role,
          } as any;
        },
      }),
    ],
    callbacks: {
      jwt: async ({ token, user }) => {
        if (user) {
          token.role = (user as any).role;
          token.sub = user.id;
        }
        return token;
      },
      session: async ({ session, token }) => {
        if (session.user) {
          (session.user as any).id = token.sub;
          (session.user as any).role = (token as any).role;
        }
        return session;
      },
    },
    events: {
      signIn: async ({ user }) => {
        await writeAudit(prisma, { actorId: user.id, actorEmail: user.email, actorRole: (user as any).role, action: 'auth.login', targetType: 'User', targetId: user.id });
      },
      signOut: async (message) => {
        const token = 'token' in message ? message.token : null;
        if (token?.sub) await writeAudit(prisma, { actorId: token.sub, actorEmail: token.email, actorRole: (token as any).role, action: 'auth.logout', targetType: 'User', targetId: token.sub });
      },
    },
    pages: {
      signIn: '/login',
    },
  };
}
