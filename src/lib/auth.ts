import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "./db";
import { authEmail } from "./business/notifications";

// Customer accounts: email + password, and Google when GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are set.
// Admin sign-in is separate (src/lib/adminSession.ts) and never goes through Better Auth.

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
export const isGoogleAuthEnabled = process.env.GOODWILL_WORKFLOW_TEST !== "1" && Boolean(googleClientId && googleClientSecret);

const secret =
  process.env.BETTER_AUTH_SECRET ||
  process.env.ADMIN_SESSION_SECRET ||
  "goodwill-production-session-fallback-secret-key-32chars";

export function normalisePhone(raw: string | null | undefined) {
  return (raw || "").replace(/\D/g, "").slice(-10);
}

const isProduction = process.env.NODE_ENV === "production";
const hasEmailProvider = Boolean(process.env.RESEND_API_KEY);

export const auth = betterAuth({
  database: prismaAdapter(db, {
    provider: process.env.DATABASE_URL?.startsWith("postgres") ? "postgresql" : "sqlite",
  }),
  advanced: {
    cookiePrefix: process.env.GOODWILL_WORKFLOW_TEST === "1" ? "gw-workflow" : "better-auth",
    useSecureCookies: false,
  },
  secret: secret || "dev-only-better-auth-secret-change-me",
  baseURL: process.env.BETTER_AUTH_URL || process.env.URL || "http://localhost:3000",
  trustedOrigins: [
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:*",
    "http://127.0.0.1:*",
    "http://10.*:*",
    "http://192.168.*:*",
    "http://172.*:*",
    "https://goodwillelectric.goodwillelectric16.workers.dev",
    "https://*.workers.dev",
    "https://goodwillelectric.in",
    "https://www.goodwillelectric.in",
    ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : []),
    ...(process.env.URL ? [process.env.URL] : []),
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
    requireEmailVerification: isProduction && hasEmailProvider,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await authEmail(user.email, url, "customer-reset");
    },
  },
  emailVerification: {
    sendOnSignUp: hasEmailProvider,
    sendOnSignIn: false,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      if (hasEmailProvider) {
        await authEmail(user.email, url, "verify");
      }
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: {
      "/request-password-reset": { window: 60, max: 3 },
      "/sign-in/email": { window: 60, max: 8 },
    },
  },
  socialProviders: isGoogleAuthEnabled
    ? { google: { clientId: googleClientId!, clientSecret: googleClientSecret!, prompt: "select_account" } }
    : {},
  account: {
    // A Google sign-in with the same verified email joins the existing password account
    accountLinking: { enabled: true, trustedProviders: ["google"] },
    skipStateCookieCheck: true,
  },
  user: {
    additionalFields: {
      phone: { type: "string", required: false, input: true },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: false },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const phone = normalisePhone((user as { phone?: string }).phone);
          return { data: { ...user, phone: phone.length === 10 ? phone : null } };
        },
        after: async (user) => {
          await syncCrmCustomer(user as { name: string; email: string; phone?: string | null });
        },
      },
    },
  },
  plugins: [nextCookies()],
});

// Keep the shop's CRM customer record in step with the account (orders are linked by phone)
export async function syncCrmCustomer(user: { name: string; email?: string | null; phone?: string | null }) {
  try {
    if (user.phone) {
      const crm = await db.customer.findUnique({ where: { phone: user.phone } });
      if (!crm) await db.customer.create({ data: { name: user.name, phone: user.phone, email: user.email || null, tier: "retail" } });
      else if (!crm.email && user.email) await db.customer.update({ where: { id: crm.id }, data: { email: user.email } });
    } else if (user.email) {
      const crm = await db.customer.findFirst({ where: { email: user.email } });
      if (crm && !crm.name) await db.customer.update({ where: { id: crm.id }, data: { name: user.name } });
    }
  } catch (error) {
    console.error("CRM customer sync failed:", error);
  }
}
