CREATE UNIQUE INDEX "one_open_session_per_table"
ON "TableSession" ("outletId", "tableNo")
WHERE "closedAt" IS NULL;
