import { defineConfig } from "prisma/config";
try { process.loadEnvFile(); } catch {} // .env is optional in CI
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url: process.env.DATABASE_URL },
});
