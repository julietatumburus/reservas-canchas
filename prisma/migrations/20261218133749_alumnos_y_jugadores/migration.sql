-- CreateEnum
CREATE TYPE "CustomerType" AS ENUM ('ALUMNO', 'JUGADOR');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "customerId" TEXT;

-- AlterTable
ALTER TABLE "ClassAttendee" ADD COLUMN     "customerId" TEXT;

-- AlterTable
ALTER TABLE "RecurringBooking" ADD COLUMN     "customerId" TEXT;

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "type" "CustomerType" NOT NULL DEFAULT 'ALUMNO',
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "phoneDigits" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Customer_clubId_name_idx" ON "Customer"("clubId", "name");

-- CreateIndex
CREATE INDEX "Customer_clubId_phoneDigits_idx" ON "Customer"("clubId", "phoneDigits");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_clubId_userId_key" ON "Customer"("clubId", "userId");

-- CreateIndex
CREATE INDEX "Booking_customerId_idx" ON "Booking"("customerId");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringBooking" ADD CONSTRAINT "RecurringBooking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassAttendee" ADD CONSTRAINT "ClassAttendee_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Carga inicial de la base a partir de lo que ya existe.
-- ---------------------------------------------------------------------------

-- Jugadores: los que reservaron online (tienen cuenta).
INSERT INTO "Customer" ("id", "clubId", "type", "name", "phone", "phoneDigits", "email", "userId", "createdAt", "updatedAt")
SELECT
  'c' || substr(md5(random()::text || b."clubId" || b."userId"), 1, 24),
  b."clubId",
  'JUGADOR',
  COALESCE(NULLIF(trim(u."name"), ''), NULLIF(trim(max(b."customerName")), ''), split_part(u."email", '@', 1)),
  max(NULLIF(trim(b."customerPhone"), '')),
  NULLIF(regexp_replace(COALESCE(max(b."customerPhone"), ''), '\D', '', 'g'), ''),
  u."email",
  b."userId",
  min(b."createdAt"),
  now()
FROM "Booking" b
JOIN "User" u ON u."id" = b."userId"
GROUP BY b."clubId", b."userId", u."name", u."email";

UPDATE "Booking" b SET "customerId" = c."id"
FROM "Customer" c
WHERE c."clubId" = b."clubId" AND c."userId" = b."userId";

-- Alumnos: reservas cargadas a mano (no grupales), turnos fijos y alumnos de clases.
WITH src AS (
  SELECT "clubId", trim("customerName") AS n, NULLIF(trim("customerPhone"), '') AS p, "createdAt"
  FROM "Booking"
  WHERE "userId" IS NULL AND "capacity" IS NULL AND COALESCE(trim("customerName"), '') <> ''
  UNION ALL
  SELECT "clubId", trim("customerName"), NULLIF(trim("customerPhone"), ''), "createdAt"
  FROM "RecurringBooking"
  WHERE COALESCE(trim("customerName"), '') <> ''
  UNION ALL
  SELECT b."clubId", trim(a."name"), NULLIF(trim(a."phone"), ''), a."createdAt"
  FROM "ClassAttendee" a
  JOIN "Booking" b ON b."id" = a."bookingId"
  WHERE trim(a."name") <> ''
)
INSERT INTO "Customer" ("id", "clubId", "type", "name", "phone", "phoneDigits", "createdAt", "updatedAt")
SELECT
  'c' || substr(md5(random()::text || "clubId" || lower(n)), 1, 24),
  "clubId",
  'ALUMNO',
  max(n),
  max(p),
  NULLIF(regexp_replace(COALESCE(max(p), ''), '\D', '', 'g'), ''),
  min("createdAt"),
  now()
FROM src
GROUP BY "clubId", lower(n);

UPDATE "Booking" b SET "customerId" = c."id"
FROM "Customer" c
WHERE b."customerId" IS NULL AND b."userId" IS NULL AND b."capacity" IS NULL
  AND c."type" = 'ALUMNO' AND c."clubId" = b."clubId"
  AND lower(trim(b."customerName")) = lower(c."name");

UPDATE "RecurringBooking" r SET "customerId" = c."id"
FROM "Customer" c
WHERE c."type" = 'ALUMNO' AND c."clubId" = r."clubId"
  AND lower(trim(r."customerName")) = lower(c."name");

UPDATE "ClassAttendee" a SET "customerId" = c."id"
FROM "Booking" b, "Customer" c
WHERE b."id" = a."bookingId" AND c."type" = 'ALUMNO' AND c."clubId" = b."clubId"
  AND lower(trim(a."name")) = lower(c."name");
