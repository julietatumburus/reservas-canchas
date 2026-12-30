-- AlterTable
ALTER TABLE "Club" ADD COLUMN     "classPrice1Cents" INTEGER,
ADD COLUMN     "classPrice2Cents" INTEGER,
ADD COLUMN     "classPrice3Cents" INTEGER;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "discountPct" INTEGER,
ADD COLUMN     "privatePriceCents" INTEGER;
