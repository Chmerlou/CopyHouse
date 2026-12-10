-- CreateEnum
CREATE TYPE "SourceFormat" AS ENUM ('PDF', 'DOCX', 'JPEG', 'PNG');

-- CreateEnum
CREATE TYPE "PageCountStatus" AS ENUM ('EXACT', 'PRELIMINARY', 'FAILED');

-- CreateEnum
CREATE TYPE "BindingCode" AS ENUM ('GLUE', 'SPIRAL');

-- CreateTable
CREATE TABLE "binding_types" (
    "code" "BindingCode" NOT NULL,
    "price_kopecks" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "binding_types_pkey" PRIMARY KEY ("code")
);

-- AlterTable
ALTER TABLE "documents" ADD COLUMN "source_storage_key" TEXT;
ALTER TABLE "documents" ADD COLUMN "print_storage_key" TEXT;
ALTER TABLE "documents" ADD COLUMN "source_format" "SourceFormat";
ALTER TABLE "documents" ADD COLUMN "page_count_status" "PageCountStatus";

UPDATE "documents"
SET "source_storage_key" = "storage_key",
    "print_storage_key" = "storage_key",
    "source_format" = 'PDF',
    "page_count_status" = 'EXACT';

ALTER TABLE "documents" ALTER COLUMN "source_storage_key" SET NOT NULL;
ALTER TABLE "documents" ALTER COLUMN "print_storage_key" SET NOT NULL;
ALTER TABLE "documents" ALTER COLUMN "source_format" SET NOT NULL;
ALTER TABLE "documents" ALTER COLUMN "page_count_status" SET NOT NULL;
ALTER TABLE "documents" ALTER COLUMN "page_count_status" SET DEFAULT 'EXACT';
ALTER TABLE "documents" DROP COLUMN "storage_key";

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN "binding_type" "BindingCode";
ALTER TABLE "quotes" ADD COLUMN "binding_price" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "quote_offers" ADD COLUMN "print_subtotal" INTEGER;
UPDATE "quote_offers" SET "print_subtotal" = "total";
ALTER TABLE "quote_offers" ALTER COLUMN "print_subtotal" SET NOT NULL;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN "binding_type" "BindingCode";
ALTER TABLE "orders" ADD COLUMN "binding_price" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "print_points" ADD COLUMN "rating_sum" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "print_points" ADD COLUMN "rating_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "print_point_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "text" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "recipient_email" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_events" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reviews_order_id_key" ON "reviews"("order_id");

-- CreateIndex
CREATE INDEX "reviews_print_point_id_created_at_idx" ON "reviews"("print_point_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_order_id_type_key" ON "notifications"("order_id", "type");

-- CreateIndex
CREATE INDEX "order_events_order_id_idx" ON "order_events"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_events_order_id_revision_key" ON "order_events"("order_id", "revision");

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_print_point_id_fkey" FOREIGN KEY ("print_point_id") REFERENCES "print_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
