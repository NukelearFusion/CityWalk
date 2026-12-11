CREATE TABLE "place_planning_changes" (
  "id" TEXT NOT NULL,
  "placeId" TEXT NOT NULL,
  "revision" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "before" JSONB NOT NULL,
  "after" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "place_planning_changes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "place_planning_changes_placeId_revision_key" ON "place_planning_changes"("placeId", "revision");
CREATE INDEX "place_planning_changes_placeId_createdAt_id_idx" ON "place_planning_changes"("placeId", "createdAt", "id");
