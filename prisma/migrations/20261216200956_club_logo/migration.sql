-- CreateTable
CREATE TABLE "ClubLogo" (
    "clubId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "mime" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClubLogo_pkey" PRIMARY KEY ("clubId")
);

-- AddForeignKey
ALTER TABLE "ClubLogo" ADD CONSTRAINT "ClubLogo_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
