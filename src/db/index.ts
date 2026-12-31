import fs from 'node:fs';
import path from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

export type AppDatabase = NodePgDatabase<typeof schema>;

declare global {
  var _postgresPool: Pool | undefined;
  var _externalSchemaReady: Promise<void> | undefined;
  var _pgliteClient: PGlite | undefined;
  var _pgliteDrizzle: AppDatabase | undefined;
  var _pgliteSchemaReady: Promise<void> | undefined;
}

export const isExternalPostgresConfigured = Boolean(process.env.SQL_HOST?.trim());

export const createPool = () => {
  if (!global._postgresPool) {
    const host = process.env.SQL_HOST?.trim() || '';
    const port = process.env.SQL_PORT?.trim() ? Number(process.env.SQL_PORT.trim()) : undefined;
    const rawSsl = process.env.SQL_SSL?.trim().toLowerCase();
    const isManagedCloudHost = /\.(supabase\.com|supabase\.co|neon\.tech)$/i.test(host);
    const useSsl = rawSsl === 'true' || (rawSsl !== 'false' && isManagedCloudHost);

    global._postgresPool = new Pool({
      host,
      port: port && Number.isFinite(port) ? port : undefined,
      user: process.env.SQL_USER?.trim(),
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME?.trim(),
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const POSTGRES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tenants (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  business_type TEXT NOT NULL DEFAULT 'Kuliner & Kopi',
  plan TEXT NOT NULL DEFAULT 'starter',
  monthly_fee_rp BIGINT NOT NULL DEFAULT 99000,
  monthly_revenue_target_rp BIGINT NOT NULL DEFAULT 0,
  phone TEXT,
  whatsapp_number TEXT,
  address TEXT,
  bank_info TEXT,
  logo_base64 TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  firebase_uid TEXT UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT false,
  tenant_id INTEGER REFERENCES tenants(id) ON DELETE SET NULL,
  created_by INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  device_info TEXT NOT NULL DEFAULT 'Perangkat Web',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_revoked
  ON user_sessions (user_id, revoked_at);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id SERIAL PRIMARY KEY,
  admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_tenant_id INTEGER REFERENCES tenants(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  metadata TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Minuman',
  selling_price BIGINT NOT NULL,
  current_hpp BIGINT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_hpp_history (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  old_hpp BIGINT NOT NULL,
  new_hpp BIGINT NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT NOT NULL,
  changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_product_hpp_history_tenant_product_eff_desc
  ON product_hpp_history (tenant_id, product_id, effective_from DESC);

CREATE TABLE IF NOT EXISTS marketing_channels (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  fixed_fee BIGINT NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  invoice_no TEXT NOT NULL UNIQUE,
  entry_mode TEXT NOT NULL DEFAULT 'pos',
  channel_id INTEGER REFERENCES marketing_channels(id) ON DELETE SET NULL,
  gross_total BIGINT NOT NULL,
  discount BIGINT NOT NULL DEFAULT 0,
  channel_fee BIGINT NOT NULL DEFAULT 0,
  net_total BIGINT NOT NULL,
  amount_paid BIGINT NOT NULL DEFAULT 0,
  change_amount BIGINT NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'paid',
  customer_name TEXT,
  notes TEXT,
  transacted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_edited_at TIMESTAMPTZ,
  last_edit_reason TEXT,
  last_edited_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_transactions_tenant_transacted_channel
  ON transactions (tenant_id, transacted_at, channel_id);

CREATE TABLE IF NOT EXISTS transaction_audit_logs (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
  invoice_no_snapshot TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  previous_summary TEXT,
  updated_summary TEXT,
  acted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tx_audit_logs_tenant_created
  ON transaction_audit_logs (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS transaction_items (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name_snapshot TEXT NOT NULL,
  qty INTEGER NOT NULL,
  price_at_sale BIGINT NOT NULL,
  hpp_at_sale BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transaction_items_tenant_tx_product
  ON transaction_items (tenant_id, transaction_id, product_id);

CREATE TABLE IF NOT EXISTS operational_expenses (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  amount BIGINT NOT NULL,
  expense_date DATE NOT NULL,
  is_recurring BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_operational_expenses_tenant_date_category
  ON operational_expenses (tenant_id, expense_date, category);

CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  due_date DATE,
  dp_amount BIGINT NOT NULL DEFAULT 0,
  payment_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT invoices_tenant_number_unique UNIQUE (tenant_id, invoice_number)
);
`;

function resolveLocalPgliteCandidates(): string[] {
  const candidates: string[] = [];

  const explicitDir = process.env.PGLITE_DATA_DIR?.trim();
  if (explicitDir) {
    candidates.push(path.resolve(explicitDir));
  }

  // On Hostinger Node.js Web App, process.cwd() lives inside an ephemeral release
  // folder (e.g. /home/<user>/domains/<domain>/hbuilds/<id> or public_html) that is
  // replaced on every GitHub auto-deploy. Storing PGlite directly under the domain
  // root preserves data across redeploys when no external PostgreSQL is connected yet.
  const cwd = process.cwd();
  const hostingerDomainMatch = cwd.match(/^(\/home\/[^/]+\/domains\/[^/]+)(?:\/|$)/);
  if (hostingerDomainMatch?.[1]) {
    candidates.push(path.join(hostingerDomainMatch[1], '.kasirlaba-pgdata'));
  }

  candidates.push(path.resolve(cwd, '.local-pgdata'));
  return Array.from(new Set(candidates));
}

async function initLocalPglite(): Promise<void> {
  if (!global._pgliteClient) {
    const [{ PGlite: PGliteCtor }, { drizzle: drizzlePglite }] = await Promise.all([
      import('@electric-sql/pglite'),
      import('drizzle-orm/pglite'),
    ]);

    let client: PGlite | undefined;
    for (const dataDir of resolveLocalPgliteCandidates()) {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
        fs.accessSync(dataDir, fs.constants.W_OK);
        const candidate = new PGliteCtor(dataDir);
        await candidate.waitReady;
        client = candidate;
        break;
      } catch (err) {
        console.warn(`PGlite could not use persistent directory "${dataDir}":`, err);
      }
    }

    if (!client) {
      console.warn(
        'WARNING: PGlite fell back to in-memory storage. Data will reset on restart unless SQL_HOST or a writable PGLITE_DATA_DIR is configured.'
      );
      client = new PGliteCtor();
      await client.waitReady;
    }

    global._pgliteClient = client;
    global._pgliteDrizzle = drizzlePglite(global._pgliteClient, {
      schema,
    }) as unknown as AppDatabase;
  }

  await global._pgliteClient.exec(POSTGRES_SCHEMA_SQL);
}

export async function closeDatabase(): Promise<void> {
  if (global._pgliteClient) {
    try {
      await global._pgliteClient.close();
    } catch (err) {
      console.error('Failed to close PGlite cleanly:', err);
    } finally {
      global._pgliteClient = undefined;
      global._pgliteDrizzle = undefined;
      global._pgliteSchemaReady = undefined;
    }
  }
  if (global._postgresPool) {
    try {
      await global._postgresPool.end();
    } catch (err) {
      console.error('Failed to close Postgres pool cleanly:', err);
    } finally {
      global._postgresPool = undefined;
    }
  }
}

export async function ensureDatabaseSchema(): Promise<void> {
  if (isExternalPostgresConfigured) {
    if (process.env.AUTO_INIT_SCHEMA?.trim().toLowerCase() !== 'false') {
      if (!global._externalSchemaReady) {
        global._externalSchemaReady = createPool()
          .query(POSTGRES_SCHEMA_SQL)
          .then(() => undefined)
          .catch((err) => {
            global._externalSchemaReady = undefined;
            throw err;
          });
      }
      await global._externalSchemaReady;
    }
    return;
  }

  if (!global._pgliteSchemaReady) {
    global._pgliteSchemaReady = initLocalPglite().catch((err) => {
      global._pgliteSchemaReady = undefined;
      throw err;
    });
  }
  await global._pgliteSchemaReady;
}

const lazyLocalDb = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    if (!global._pgliteDrizzle) {
      throw new Error('Local database is not initialized yet. Ensure ensureDatabaseSchema() runs first.');
    }
    const value = Reflect.get(global._pgliteDrizzle, prop, receiver);
    return typeof value === 'function' ? value.bind(global._pgliteDrizzle) : value;
  },
});

export const db: AppDatabase = isExternalPostgresConfigured
  ? drizzlePg(createPool(), { schema })
  : lazyLocalDb;

