-- CreateTable
CREATE TABLE "RoleAccess" (
    "role" "Role" NOT NULL,
    "perms" TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoleAccess_pkey" PRIMARY KEY ("role")
);
