import "server-only";

import { drizzle } from "drizzle-orm/neon-http";

type Database = ReturnType<typeof drizzle>;

let cachedDb: Database | undefined;

/**
 * Lazily initializes the server-only Drizzle client so importing modules
 * during build or tests does not crash when `DATABASE_URL` is unset.
 */
export function getDb(): Database {
   if (cachedDb) {
      return cachedDb;
   }

   const databaseUrl = process.env.DATABASE_URL;
   if (!databaseUrl) {
      throw new Error("DATABASE_URL is not configured.");
   }

   const instance = drizzle(databaseUrl);
   cachedDb = instance;
   return instance;
}
