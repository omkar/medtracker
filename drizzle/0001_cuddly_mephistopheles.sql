ALTER TABLE "product" ALTER COLUMN "form" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "regimen" ALTER COLUMN "dose_quantity" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "regimen" ALTER COLUMN "dose_unit" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "regimen" ALTER COLUMN "schedule" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "regimen" ALTER COLUMN "prn" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "regimen" ALTER COLUMN "prn" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "strength_text" text;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "facts_confirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "regimen" ADD COLUMN "confirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "regimen" ADD COLUMN "prescribed_directions" text;