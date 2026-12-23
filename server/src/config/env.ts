import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.string().trim().min(1).default('*'),
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),
  DATABASE_URL: z.string().min(1).optional(),
  SUPABASE_URL: z.url({ protocol: /^https$/ }).optional(),
  SUPABASE_SECRET_KEY: z.string().trim().min(1).optional(),
  CRON_SECRET: z.string().refine((secret) => Buffer.byteLength(secret) >= 32, 'CRON_SECRET must contain at least 32 bytes').optional(),
  SUPER_ADMIN_USER_IDS: z.string().default('').transform((value) => value.split(',').map((id) => id.trim()).filter(Boolean))
    .pipe(z.array(z.string().regex(/^[a-z0-9]{25}$/)).max(25)),
  JWT_ACCESS_SECRET: z.string().refine(
    (secret) => Buffer.byteLength(secret) >= 32,
    'JWT_ACCESS_SECRET must contain at least 32 bytes',
  ).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.issues);
  process.exit(1);
}

export const env = parsed.data;
