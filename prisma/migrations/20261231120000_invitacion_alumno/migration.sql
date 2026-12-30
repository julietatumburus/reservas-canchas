-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "inviteExpires" TIMESTAMP(3),
ADD COLUMN     "inviteSentAt" TIMESTAMP(3),
ADD COLUMN     "inviteTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Customer_inviteTokenHash_key" ON "Customer"("inviteTokenHash");
