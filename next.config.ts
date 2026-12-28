import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  outputFileTracingRoot: projectRoot,
  serverExternalPackages: ["@electric-sql/pglite", "nodemailer", "pg"],
  outputFileTracingIncludes: {
    "/*": ["./private/modelo/**/*", "./migrations/**/*"],
  },
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
};

export default nextConfig;
