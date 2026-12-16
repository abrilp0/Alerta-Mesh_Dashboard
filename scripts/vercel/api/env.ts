// Debe importarse antes que el código de la app: api/lib/env.ts lee estas variables al cargarse.
const e = process.env;

if (!e.APP_SECRET || e.APP_SECRET.length < 32)
  throw new Error("Falta APP_SECRET (mínimo 32 caracteres) en las variables de Vercel.");
for (const name of ["TIDB_HOST", "TIDB_PORT", "TIDB_USER", "TIDB_PASSWORD", "TIDB_DATABASE"])
  if (!e[name]) throw new Error(`Falta ${name} en las variables de Vercel.`);

const ssl = encodeURIComponent(JSON.stringify({ minVersion: "TLSv1.2", rejectUnauthorized: true }));
e.DATABASE_URL =
  `mysql://${encodeURIComponent(e.TIDB_USER!)}:${encodeURIComponent(e.TIDB_PASSWORD!)}` +
  `@${e.TIDB_HOST}:${e.TIDB_PORT}/${e.TIDB_DATABASE}?ssl=${ssl}`;
e.APP_ID ||= "alertamesh-web";
// El login de Kimi no se usa aquí; el código solo exige que estas URL tengan formato válido.
e.KIMI_AUTH_URL = "https://deshabilitado.invalid";
e.KIMI_OPEN_URL = "https://deshabilitado.invalid";

export {};
