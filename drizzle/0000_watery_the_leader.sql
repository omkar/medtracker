CREATE TABLE "interaction_rule" (
	"id" text PRIMARY KEY NOT NULL,
	"substance_a" text NOT NULL,
	"substance_b" text NOT NULL,
	"severity" text NOT NULL,
	"citation" text NOT NULL,
	"clinician_note" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "label_extraction" (
	"id" text PRIMARY KEY NOT NULL,
	"person_id" text,
	"extracted_at" text NOT NULL,
	"ingredients" jsonb NOT NULL,
	"overall_confidence" double precision NOT NULL,
	"validation_flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"provenance" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "person" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"name" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product" (
	"id" text PRIMARY KEY NOT NULL,
	"person_id" text NOT NULL,
	"label_name" text NOT NULL,
	"kind" text NOT NULL,
	"form" text NOT NULL,
	"brand" text,
	"source" text NOT NULL,
	"consumer_medication_bucket" jsonb NOT NULL,
	"clinical_substance" jsonb,
	"exact_drug_product_candidate" jsonb,
	"ingredients" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "regimen" (
	"product_id" text PRIMARY KEY NOT NULL,
	"dose_quantity" double precision NOT NULL,
	"dose_unit" text NOT NULL,
	"schedule" text NOT NULL,
	"timing" text,
	"prn" boolean DEFAULT false NOT NULL,
	"notes" text,
	"start_date" text,
	"prescriber" text
);
--> statement-breakpoint
CREATE TABLE "sheet_snapshot" (
	"id" text PRIMARY KEY NOT NULL,
	"person_id" text NOT NULL,
	"generated_at" text NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "substance_registry" (
	"normalized_name" text PRIMARY KEY NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"kind" text NOT NULL,
	"default_tier" text NOT NULL,
	"flags" jsonb NOT NULL,
	"nutrient" jsonb
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "label_extraction" ADD CONSTRAINT "label_extraction_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regimen" ADD CONSTRAINT "regimen_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_snapshot" ADD CONSTRAINT "sheet_snapshot_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;