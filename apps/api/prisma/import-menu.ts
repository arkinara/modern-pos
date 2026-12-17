import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { importParsedMenuCatalog } from '../src/catalog/catalog-import';
import { parseMenuSpreadsheet } from '../src/catalog/menu-sheet-parser';

const prisma = new PrismaClient();

function parseArgs(argv: string[]): {
  filePath: string;
  sheetName?: string;
  outletId?: string;
  dryRun: boolean;
} {
  let filePath = '';
  let sheetName: string | undefined;
  let outletId: string | undefined;
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--sheet' && argv[i + 1]) {
      sheetName = argv[++i];
    } else if (arg === '--outlet' && argv[i + 1]) {
      outletId = argv[++i];
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (!arg.startsWith('-') && !filePath) {
      filePath = arg;
    }
  }

  if (!filePath) {
    throw new Error(
      'Usage: pnpm --filter @modern-pos/api import:menu <file.xlsx|file.csv> [--sheet "Test Data"] [--outlet <outletId>] [--dry-run]',
    );
  }

  return { filePath: resolve(filePath), sheetName, outletId, dryRun };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const buffer = await readFile(args.filePath);

  const outlet = args.outletId
    ? await prisma.outlet.findUnique({ where: { id: args.outletId } })
    : await prisma.outlet.findFirst({ orderBy: { createdAt: 'asc' } });

  if (!outlet) {
    throw new Error(
      args.outletId
        ? `Outlet ${args.outletId} not found.`
        : 'No outlet found in database. Run `pnpm --filter @modern-pos/api seed` first.',
    );
  }

  const parsed = await parseMenuSpreadsheet({
    buffer,
    fileName: basename(args.filePath),
    sheetName: args.sheetName,
    currencyExponent: outlet.currencyExponent,
  });

  const result = args.dryRun
    ? await importParsedMenuCatalog(prisma, {
        businessId: outlet.businessId,
        outletId: outlet.id,
        parsed,
        dryRun: true,
      })
    : await prisma.$transaction(
        (tx) =>
          importParsedMenuCatalog(tx, {
            businessId: outlet.businessId,
            outletId: outlet.id,
            parsed,
            dryRun: false,
          }),
        { timeout: 60_000 },
      );

  console.log(
    JSON.stringify(
      {
        outlet: { id: outlet.id, name: outlet.name, currency: outlet.currency },
        sheetName: result.sheetName,
        availableSheets: result.availableSheets,
        dryRun: result.dryRun,
        summary: result.summary,
        warningsCount: result.warnings.length,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
