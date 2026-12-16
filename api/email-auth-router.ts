import * as cookie from "cookie";
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  localAuthAccounts,
  localAuthBootstrap,
  users,
} from "@db/schema";
import { Session } from "@contracts/constants";
import { createRouter, publicQuery } from "./middleware";
import type { TrpcContext } from "./context";
import { getDb } from "./queries/connection";
import { env } from "./lib/env";
import { getSessionCookieOptions } from "./lib/cookies";
import { signSessionToken } from "./kimi/session";

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

const emailInput = z
  .string()
  .trim()
  .email("Ingresa un correo válido")
  .max(320)
  .transform(value => value.toLowerCase());
const passwordInput = z
  .string()
  .min(12, "La contraseña debe tener al menos 12 caracteres")
  .max(128, "La contraseña no puede superar 128 caracteres");

type Attempt = { failures: number; resetAt: number };
const attempts = new Map<string, Attempt>();
let dummyHash: Promise<string> | undefined;

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveKey(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    "scrypt",
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString("base64url"),
    derived.toString("base64url"),
  ].join("$");
}

async function verifyPassword(
  password: string,
  encoded: string,
): Promise<boolean> {
  try {
    const [algorithm, n, r, p, saltValue, hashValue] = encoded.split("$");
    if (algorithm !== "scrypt" || !n || !r || !p || !saltValue || !hashValue)
      return false;
    const expected = Buffer.from(hashValue, "base64url");
    const derived = await deriveKey(
      password,
      Buffer.from(saltValue, "base64url"),
      expected.length,
      { N: Number(n), r: Number(r), p: Number(p) },
    );
    return (
      expected.length === derived.length && timingSafeEqual(expected, derived)
    );
  } catch {
    return false;
  }
}

function tokenDigest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function attemptKey(ctx: TrpcContext, email: string): string {
  const ip =
    ctx.req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    ctx.req.headers.get("x-real-ip") ||
    "local";
  return `${ip}:${email}`;
}

function assertAttemptAllowed(key: string) {
  const attempt = attempts.get(key);
  if (!attempt || attempt.resetAt <= Date.now()) return;
  if (attempt.failures >= MAX_FAILURES) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Demasiados intentos. Espera 15 minutos e inténtalo nuevamente.",
    });
  }
}

function recordFailure(key: string) {
  const current = attempts.get(key);
  if (!current || current.resetAt <= Date.now()) {
    attempts.set(key, { failures: 1, resetAt: Date.now() + WINDOW_MS });
    return;
  }
  current.failures += 1;
}

async function establishSession(ctx: TrpcContext, unionId: string) {
  const token = await signSessionToken({ unionId, clientId: env.appId });
  const options = getSessionCookieOptions(ctx.req.headers);
  ctx.resHeaders.append(
    "set-cookie",
    cookie.serialize(Session.cookieName, token, {
      httpOnly: options.httpOnly,
      path: options.path,
      sameSite: options.sameSite?.toLowerCase() as "lax" | "none",
      secure: options.secure,
      maxAge: Session.maxAgeMs / 1000,
    }),
  );
}

function invalidCredentials(): TRPCError {
  return new TRPCError({
    code: "UNAUTHORIZED",
    message: "Correo o contraseña incorrectos.",
  });
}

export const emailAuthRouter = createRouter({
  status: publicQuery.query(async () => {
    const configured = await getDb()
      .select({ id: localAuthAccounts.id })
      .from(localAuthAccounts)
      .limit(1);
    return { configured: configured.length > 0 };
  }),

  setup: publicQuery
    .input(
      z.object({
        email: emailInput,
        password: passwordInput,
        setupToken: z.string().min(40).max(128),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await getDb()
        .select({ id: localAuthAccounts.id })
        .from(localAuthAccounts)
        .limit(1);
      if (existing.length > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "El acceso por correo ya fue configurado.",
        });
      }

      const passwordHash = await hashPassword(input.password);
      const unionId = `email:${randomUUID()}`;
      const digest = tokenDigest(input.setupToken);

      const user = await getDb().transaction(async tx => {
        const tokens = await tx
          .select()
          .from(localAuthBootstrap)
          .where(eq(localAuthBootstrap.tokenHash, digest))
          .limit(1)
          .for("update");
        const token = tokens[0];
        if (
          !token ||
          token.consumedAt ||
          token.expiresAt.getTime() <= Date.now()
        ) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "La clave de configuración no es válida o ya expiró.",
          });
        }

        const configured = await tx
          .select({ id: localAuthAccounts.id })
          .from(localAuthAccounts)
          .limit(1);
        if (configured.length > 0) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "El acceso por correo ya fue configurado.",
          });
        }

        await tx.insert(users).values({
          unionId,
          name: "Administrador Alerta Mesh",
          email: input.email,
          role: "admin",
          lastSignInAt: new Date(),
        });
        const inserted = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.unionId, unionId))
          .limit(1);
        const userId = inserted[0]?.id;
        if (!userId) throw new Error("No se pudo crear el acceso por correo");
        await tx.insert(localAuthAccounts).values({
          userId,
          email: input.email,
          passwordHash,
        });
        await tx
          .update(localAuthBootstrap)
          .set({ consumedAt: new Date() })
          .where(eq(localAuthBootstrap.id, token.id));
        return { id: userId, unionId };
      });

      await establishSession(ctx, user.unionId);
      return { success: true };
    }),

  login: publicQuery
    .input(z.object({ email: emailInput, password: z.string().min(1).max(128) }))
    .mutation(async ({ ctx, input }) => {
      const key = attemptKey(ctx, input.email);
      assertAttemptAllowed(key);

      const rows = await getDb()
        .select({ account: localAuthAccounts, user: users })
        .from(localAuthAccounts)
        .innerJoin(users, eq(users.id, localAuthAccounts.userId))
        .where(eq(localAuthAccounts.email, input.email))
        .limit(1);
      const row = rows[0];

      if (!row) {
        dummyHash ??= hashPassword(randomBytes(32).toString("base64url"));
        await verifyPassword(input.password, await dummyHash);
        recordFailure(key);
        throw invalidCredentials();
      }

      const valid = await verifyPassword(
        input.password,
        row.account.passwordHash,
      );
      if (!valid) {
        recordFailure(key);
        throw invalidCredentials();
      }

      attempts.delete(key);
      await getDb()
        .update(users)
        .set({ lastSignInAt: new Date() })
        .where(eq(users.id, row.user.id));
      await establishSession(ctx, row.user.unionId);
      return { success: true };
    }),
});
