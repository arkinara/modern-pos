-- AlterTable: support Category -> Sub Category hierarchy
ALTER TABLE "categories" ADD COLUMN "parentId" UUID;

-- AlterTable: support Menu code (SKU), per-item tax and service charge flags
ALTER TABLE "menu_items"
  ADD COLUMN "code" TEXT,
  ADD COLUMN "taxable" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "serviceChargeable" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "categories_businessId_parentId_idx" ON "categories"("businessId", "parentId");

-- CreateIndex
CREATE UNIQUE INDEX "menu_items_businessId_code_key" ON "menu_items"("businessId", "code");

-- AddForeignKey
ALTER TABLE "categories"
  ADD CONSTRAINT "categories_parentId_businessId_fkey"
  FOREIGN KEY ("parentId", "businessId")
  REFERENCES "categories"("id", "businessId")
  ON DELETE RESTRICT ON UPDATE CASCADE;
