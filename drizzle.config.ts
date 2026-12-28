import { defineConfig } from "drizzle-kit";
export default defineConfig({ dialect: "turso", schema: "./src/server/schema.ts", out: "./migrations", dbCredentials: { url: "file:./data/kunkakunka.db" } });
