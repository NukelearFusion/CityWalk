-- Preview schema only. Additive, leaves legacy data unchanged.
ALTER TABLE "routes" ADD COLUMN "walkingSnapshot" JSONB;
