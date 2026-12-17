-- AlterTable: add per-outlet tax-includes-service-charge and rounding activation flags
ALTER TABLE "outlets"
  ADD COLUMN "taxIncludesServiceCharge" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "roundingEnabled" BOOLEAN NOT NULL DEFAULT false;
