-- CreateTable
CREATE TABLE "api_keys" (
    "user_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("user_id","provider")
);

-- Only the server reads this, like every other table
ALTER TABLE "api_keys" ENABLE ROW LEVEL SECURITY;
