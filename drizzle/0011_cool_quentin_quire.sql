CREATE TABLE `chapter_upload_parts` (
	`upload_id` text NOT NULL,
	`part_number` integer NOT NULL,
	`etag` text NOT NULL,
	`sha256` text NOT NULL,
	`bytes` integer NOT NULL,
	`nonblank` integer NOT NULL,
	`prefix` text NOT NULL,
	`suffix` text NOT NULL,
	PRIMARY KEY(`upload_id`, `part_number`),
	FOREIGN KEY (`upload_id`) REFERENCES `chapter_uploads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `chapter_uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`story_id` text NOT NULL,
	`title` text NOT NULL,
	`number` integer NOT NULL,
	`object_key` text NOT NULL,
	`upload_id` text NOT NULL,
	`size` integer NOT NULL,
	`fingerprint` text NOT NULL,
	`completed_chapter_id` text,
	`created` integer NOT NULL,
	FOREIGN KEY (`story_id`) REFERENCES `stories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `active_chapter_upload_number` ON `chapter_uploads` (`story_id`,`number`) WHERE "chapter_uploads"."completed_chapter_id" IS NULL;