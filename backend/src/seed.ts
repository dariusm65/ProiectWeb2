import type pg from 'pg';
import { hashPassword } from './auth/password.js';
import { ROLES, type UserRole } from './config.js';

export interface SeedResult {
  seeded: Array<{ role: UserRole; email: string }>;
}

const ROLE_ENV_KEYS: Record<UserRole, { emailKey: string; passwordKey: string }> = {
  visitor: {
    emailKey: 'SEED_VISITOR_EMAIL',
    passwordKey: 'SEED_VISITOR_PASSWORD'
  },
  subscriber: {
    emailKey: 'SEED_SUBSCRIBER_EMAIL',
    passwordKey: 'SEED_SUBSCRIBER_PASSWORD'
  },
  curator: {
    emailKey: 'SEED_CURATOR_EMAIL',
    passwordKey: 'SEED_CURATOR_PASSWORD'
  },
  admin: {
    emailKey: 'SEED_ADMIN_EMAIL',
    passwordKey: 'SEED_ADMIN_PASSWORD'
  }
};

export async function seedTestRoles(
  pool: pg.Pool,
  env: NodeJS.ProcessEnv = process.env
): Promise<SeedResult> {
  const missing: string[] = [];
  const entries: Array<{ role: UserRole; email: string; password: string }> = [];

  for (const role of ROLES) {
    const { emailKey, passwordKey } = ROLE_ENV_KEYS[role];
    const rawEmail = env[emailKey]?.trim();
    const rawPassword = env[passwordKey];

    if (!rawEmail) {
      missing.push(emailKey);
    }
    if (!rawPassword || rawPassword.length < 8) {
      missing.push(passwordKey);
    }
    if (rawEmail && rawPassword && rawPassword.length >= 8) {
      entries.push({
        role,
        email: rawEmail.toLowerCase(),
        password: rawPassword
      });
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing or weak (< 8 chars) role seed environment variables: ${missing.join(', ')}`
    );
  }

  const seeded: Array<{ role: UserRole; email: string }> = [];

  for (const entry of entries) {
    const passwordHash = await hashPassword(entry.password);
    await pool.query(
      `
      INSERT INTO users (email, password_hash, role)
      VALUES ($1, $2, $3)
      ON CONFLICT (email) DO UPDATE
        SET password_hash = EXCLUDED.password_hash,
            role = EXCLUDED.role,
            updated_at = NOW()
      `,
      [entry.email, passwordHash, entry.role]
    );
    seeded.push({ role: entry.role, email: entry.email });
  }

  return { seeded };
}
