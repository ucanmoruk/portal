import { cosmoPool } from "@/lib/db";
import { hasMysqlConfig } from "@/lib/mysqlCompat";

let schemaReady: Promise<void> | undefined;

export function ensureBelgeUrunSchema() {
  return schemaReady ??= (async () => {
    const pool = await cosmoPool;
    await pool.request().query(hasMysqlConfig()
      ? "ALTER TABLE Rapor ADD COLUMN IF NOT EXISTS NKRID INT NULL"
      : "IF COL_LENGTH('Rapor', 'NKRID') IS NULL ALTER TABLE Rapor ADD NKRID INT NULL");
  })().catch(error => { schemaReady = undefined; throw error; });
}
