import { del, list } from "@vercel/blob";
import { prisma } from "../src/lib/prisma";

async function supprimerFichiersPreDimensionnement(): Promise<number> {
  let cursor: string | undefined;
  let total = 0;
  let hasMore = true;

  while (hasMore) {
    const page = await list({ prefix: "pre-dimensionnement/", cursor });
    const urls = page.blobs.map((blob) => blob.url);

    if (urls.length > 0) {
      await del(urls);
      total += urls.length;
    }

    hasMore = page.hasMore;
    if (hasMore && !page.cursor) {
      throw new Error("La pagination du stockage Blob n'a pas fourni de curseur.");
    }
    cursor = page.cursor;
  }

  return total;
}

async function main(): Promise<void> {
  if (process.env.VERCEL_ENV !== "production") {
    if (process.env.VERCEL === "1") return;
    throw new Error("Cette purge doit être exécutée uniquement par le build Vercel de production.");
  }

  try {
    const fichiersSupprimes = await supprimerFichiersPreDimensionnement();
    const emailsSupprimes = await prisma.$executeRawUnsafe(
      'DELETE FROM "EmailLog" WHERE "documentType" = $1',
      "pre-dim",
    );

    await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS "PreDimensionnementDocument"');
    await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS "PreDimensionnement"');

    const tables = await prisma.$queryRawUnsafe<
      { parent: string | null; documents: string | null }[]
    >(
      "SELECT to_regclass($1)::text AS parent, to_regclass($2)::text AS documents",
      '"PreDimensionnement"',
      '"PreDimensionnementDocument"',
    );

    if (tables[0]?.parent !== null || tables[0]?.documents !== null) {
      throw new Error("Les tables de pré-dimensionnement existent toujours après la purge.");
    }

    console.info(
      `Purge terminée : ${fichiersSupprimes} fichiers Blob, ${emailsSupprimes} emails, 2 tables.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Échec de la purge du pré-dimensionnement.", error);
  process.exitCode = 1;
});
