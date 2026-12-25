import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import type { UserRepository } from "#repositories/mongoRepositories";
import type { PublicUser, StoredUser } from "#types/domain";
import { HttpError } from "#utils/httpError";

export interface AuthResult {
  token: string;
  user: PublicUser;
}

function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
  };
}

export function createAuthService(deps: {
  userRepo: UserRepository;
  jwtSecret: string;
  jwtExpiresIn: string;
}) {
  const secretBytes = new TextEncoder().encode(deps.jwtSecret);

  async function signToken(user: PublicUser): Promise<string> {
    return new SignJWT({ email: user.email, name: user.name })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(deps.jwtExpiresIn)
      .sign(secretBytes);
  }

  return {
    async signup(input: { name: string; email: string; password: string }): Promise<AuthResult> {
      const existing = await deps.userRepo.findByEmail(input.email);
      if (existing) {
        throw new HttpError(409, "An account with this email already exists", "email_exists");
      }

      const passwordHash = await bcrypt.hash(input.password, 10);
      const created = await deps.userRepo.create({
        name: input.name,
        email: input.email,
        passwordHash,
      });
      const user = toPublicUser(created);
      return { token: await signToken(user), user };
    },

    async login(input: { email: string; password: string }): Promise<AuthResult> {
      const stored = await deps.userRepo.findByEmail(input.email);
      if (!stored) {
        throw new HttpError(401, "Invalid email or password", "invalid_credentials");
      }

      const ok = await bcrypt.compare(input.password, stored.passwordHash);
      if (!ok) {
        throw new HttpError(401, "Invalid email or password", "invalid_credentials");
      }

      const user = toPublicUser(stored);
      return { token: await signToken(user), user };
    },

    async getProfile(userId: string): Promise<PublicUser> {
      const stored = await deps.userRepo.findById(userId);
      if (!stored) {
        throw new HttpError(404, "User not found", "not_found");
      }
      return toPublicUser(stored);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
