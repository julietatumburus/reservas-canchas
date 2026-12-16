-- CreateEnum
CREATE TYPE "BookingKind" AS ENUM ('COURT', 'CLASS');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "capacity" INTEGER,
ADD COLUMN     "instructor" TEXT,
ADD COLUMN     "kind" "BookingKind" NOT NULL DEFAULT 'COURT',
ADD COLUMN     "unitPriceCents" INTEGER;

-- AlterTable
ALTER TABLE "Club" ADD COLUMN     "mpAllowCredit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mpRefreshToken" TEXT,
ADD COLUMN     "mpTokenExpiresAt" TIMESTAMP(3),
ADD COLUMN     "mpUserId" TEXT;

-- AlterTable
ALTER TABLE "RecurringBooking" ADD COLUMN     "instructor" TEXT,
ADD COLUMN     "kind" "BookingKind" NOT NULL DEFAULT 'COURT';

-- CreateTable
CREATE TABLE "ClassAttendee" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassAttendee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceRule" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "sport" "SportType",
    "days" INTEGER[],
    "startMinutes" INTEGER NOT NULL,
    "endMinutes" INTEGER NOT NULL,
    "hourlyCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassAttendee_bookingId_idx" ON "ClassAttendee"("bookingId");

-- CreateIndex
CREATE INDEX "PriceRule_clubId_idx" ON "PriceRule"("clubId");

-- AddForeignKey
ALTER TABLE "ClassAttendee" ADD CONSTRAINT "ClassAttendee_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceRule" ADD CONSTRAINT "PriceRule_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
