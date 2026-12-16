-- AlterTable
ALTER TABLE "Club" ADD COLUMN     "baseHourlyCents" INTEGER NOT NULL DEFAULT 0;

-- Backfill: precio por hora de cada club a partir de los horarios cargados
-- (preferimos la ventana de 60′; si no, el precio de la ventana llevado a 1 hora).
UPDATE "Club" c
SET "baseHourlyCents" = sub.h
FROM (
  SELECT ct."clubId",
         COALESCE(
           MAX(w."priceCents") FILTER (WHERE w."slotMinutes" = 60),
           ROUND(MAX(w."priceCents" * 60.0 / w."slotMinutes"))
         )::int AS h
  FROM "WeeklyAvailability" w
  JOIN "Court" ct ON ct."id" = w."courtId"
  WHERE w."priceCents" > 0 AND w."slotMinutes" > 0
  GROUP BY ct."clubId"
) sub
WHERE sub."clubId" = c."id";
