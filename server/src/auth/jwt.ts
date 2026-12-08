import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { AuthUserSchema, type AuthUser } from "@campusfix/shared";

const JWT_ISSUER = "campusfix-api";
const JWT_AUDIENCE = "campusfix-client";
const BCRYPT_ROUNDS = 10;

export async function hashPassword(plainText: string): Promise<string> {
  return bcrypt.hash(plainText, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  plainText: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plainText, hash);
}

export async function signAuthToken(
  user: AuthUser,
  jwtSecret: string,
  expiresIn = "2h"
): Promise<string> {
  const key = new TextEncoder().encode(jwtSecret);
  return new SignJWT({
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    queueScope: user.queueScope,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.id)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

export async function verifyAuthToken(
  token: string,
  jwtSecret: string
): Promise<AuthUser> {
  const key = new TextEncoder().encode(jwtSecret);
  const { payload } = await jwtVerify(token, key, {
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithms: ["HS256"],
  });

  return AuthUserSchema.parse({
    id: payload.sub,
    email: payload.email,
    fullName: payload.fullName,
    role: payload.role,
    queueScope: payload.queueScope ?? null,
  });
}
