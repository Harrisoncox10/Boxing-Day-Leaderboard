export const DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/postgres';
/** Each worker has its own database, so tests can run side by side. */
export const WORKERS = 3;
export const databaseFor = (worker: number) => {
  const url = new URL(DATABASE_URL);
  url.pathname = `/party_test_${worker}`;
  return url;
};
/** Tells the gateway which worker's database a request is for. */
export const WORKER_HEADER = 'x-e2e-worker';
export const API_PORT = 54321;
/** The first worker's; the others follow on. */
export const POSTGREST_PORT = 54330;
export const APP_PORT = 3200;
export const PIN = '424242';
export const PUBLISHABLE_KEY = 'sb_publishable_e2e';
