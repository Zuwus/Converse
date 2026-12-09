import path from "node:path";
import { config } from "dotenv";

// Local development keeps the shared service settings in the API's ignored .env.
// In deployed environments variables are injected by the runtime instead.
config({ path: path.resolve(process.cwd(), "../../apps/api/.env"), override: false, quiet: true });
await import("./index.js");
