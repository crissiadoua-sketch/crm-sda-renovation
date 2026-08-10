import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";
import { resolve } from "path";

dotenv.config({ path: resolve(__dirname, "../.env") });

const NUMEROS = ["DEV-2026-018", "DEV-2026-019", "DEV-2026-020"];

async function main() {
  const sql = neon(process.env.DIRECT_URL ?? process.env.DATABASE_URL!);

  for (const numero of NUMEROS) {
    const rows = await sql`SELECT id, statut FROM "Devis" WHERE numero = ${numero}`;
    if (rows.length === 0) {
      console.log(`${numero} — introuvable`);
      continue;
    }
    const { id, statut } = rows[0];

    const sigs = await sql`DELETE FROM "Signature" WHERE "devisId" = ${id} RETURNING id`;
    if (sigs.length > 0) console.log(`${numero} — signature supprimée`);

    await sql`
      UPDATE "Devis"
      SET statut = 'BROUILLON',
          "signatureToken" = NULL
      WHERE id = ${id}
    `;
    console.log(`${numero} — remis en BROUILLON (était : ${statut})`);
  }
}

main().catch(console.error);
