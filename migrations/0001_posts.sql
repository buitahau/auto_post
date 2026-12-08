CREATE TABLE "posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic" text NOT NULL,
	"content" text,
	"status" text NOT NULL,
	"error_code" text,
	"error_message" text,
	"generation_attempts" integer DEFAULT 0 NOT NULL,
	"prompt_version" text,
	"generation_meta" jsonb,
	"facebook_post_id" text,
	"facebook_permalink" text,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT date_trunc('milliseconds', now()) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT date_trunc('milliseconds', now()) NOT NULL,
	CONSTRAINT "posts_status_check" CHECK ("posts"."status" in ('generating', 'generation_failed', 'draft', 'publishing', 'publish_failed', 'published', 'discarded'))
);
--> statement-breakpoint
CREATE INDEX "posts_status_created_at_idx" ON "posts" USING btree ("status","created_at" DESC NULLS LAST);