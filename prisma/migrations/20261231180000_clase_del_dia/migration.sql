-- AlterTable
ALTER TABLE "ClassSession" ADD COLUMN     "cancelled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "priceCents" INTEGER,
ADD COLUMN     "recurringId" TEXT;

-- CreateTable
CREATE TABLE "RecurringMember" (
    "id" TEXT NOT NULL,
    "recurringId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RecurringMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecurringMember_customerId_idx" ON "RecurringMember"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "RecurringMember_recurringId_customerId_key" ON "RecurringMember"("recurringId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassSession_recurringId_date_key" ON "ClassSession"("recurringId", "date");

-- AddForeignKey
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "RecurringBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringMember" ADD CONSTRAINT "RecurringMember_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "RecurringBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringMember" ADD CONSTRAINT "RecurringMember_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

