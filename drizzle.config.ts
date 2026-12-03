import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Match Next.js local env precedence (.env.local overrides .env; shell env still wins).
config({ path: ".env.local" });
config();

export default defineConfig({
   out: "./drizzle",
   schema: "./lib/db/schema.ts",
   dialect: "postgresql",
   dbCredentials: {
      url: process.env.DATABASE_URL ?? "",
   },
});
