-- CreateTable
CREATE TABLE "AppState" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'main',
    "timezone" TEXT NOT NULL,
    "lastUpdatedAt" DATETIME,
    "refreshStartedAt" DATETIME,
    "refreshFinishedAt" DATETIME,
    "refreshStatus" TEXT,
    "refreshError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "RefreshRun" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "status" TEXT NOT NULL,
    "error" TEXT
);

-- CreateTable
CREATE TABLE "PlayerDayActivity" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "playerId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "FirstLogin" (
    "playerId" TEXT NOT NULL PRIMARY KEY,
    "firstLoginAt" DATETIME NOT NULL,
    "firstLoginDay" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DailyMetrics" (
    "day" TEXT NOT NULL PRIMARY KEY,
    "loggedInPlayers" INTEGER NOT NULL,
    "newPlayers" INTEGER NOT NULL,
    "returningPlayers" INTEGER NOT NULL,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "RetentionMetrics" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "cohortDay" TEXT NOT NULL,
    "horizonDays" INTEGER NOT NULL,
    "cohortSize" INTEGER NOT NULL,
    "retained" INTEGER NOT NULL,
    "rate" REAL NOT NULL,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "PlayerDayActivity_day_idx" ON "PlayerDayActivity"("day");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerDayActivity_playerId_day_key" ON "PlayerDayActivity"("playerId", "day");

-- CreateIndex
CREATE INDEX "FirstLogin_firstLoginDay_idx" ON "FirstLogin"("firstLoginDay");

-- CreateIndex
CREATE INDEX "RetentionMetrics_cohortDay_idx" ON "RetentionMetrics"("cohortDay");

-- CreateIndex
CREATE UNIQUE INDEX "RetentionMetrics_cohortDay_horizonDays_key" ON "RetentionMetrics"("cohortDay", "horizonDays");
