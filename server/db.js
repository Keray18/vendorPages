import pg from "pg";

// On Vercel the Neon integration was connected with the "STORAGE" prefix (DATABASE_URL was already taken),
// so its variables win. Locally, .env's DATABASE_URL is used.
const connectionString =
  process.env.STORAGE_DATABASE_URL ??
  process.env.STORAGE_POSTGRES_URL ??
  process.env.STORAGE_URL ??
  process.env.DATABASE_URL;

export const pool = new pg.Pool({ connectionString });
