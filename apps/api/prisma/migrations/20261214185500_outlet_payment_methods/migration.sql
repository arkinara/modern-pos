-- AlterTable: add per-outlet enabled payment methods (Cash and QRIS Non-cash)
ALTER TABLE "outlets"
  ADD COLUMN "cashPaymentEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "qrisPaymentEnabled" BOOLEAN NOT NULL DEFAULT true;
