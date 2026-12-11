import path from "node:path";
import { config } from "dotenv";

// Prefer the repository's ignored .env.local for local shared service settings,
// then fill in anything missing from the API's ignored .env. Injected environment
// variables take precedence over both files. Deployed environments use injection.
config({ path: path.resolve(process.cwd(), "../../.env.local"), override: false, quiet: true });
config({ path: path.resolve(process.cwd(), "../../apps/api/.env"), override: false, quiet: true });
await import("./index.js");
