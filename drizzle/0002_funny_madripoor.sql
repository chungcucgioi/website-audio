CREATE TABLE `app_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `comments` (
	`id` text PRIMARY KEY NOT NULL,
	`story_id` text NOT NULL,
	`user_id` text NOT NULL,
	`body` text NOT NULL,
	`deleted` integer DEFAULT 0 NOT NULL,
	`created` integer NOT NULL,
	`updated` integer NOT NULL,
	FOREIGN KEY (`story_id`) REFERENCES `stories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `comments_story_created` ON `comments` (`story_id`,`created`);--> statement-breakpoint
CREATE INDEX `comments_user_created` ON `comments` (`user_id`,`created`);--> statement-breakpoint
CREATE TABLE `upload_parts` (
	`upload_id` text NOT NULL,
	`part_number` integer NOT NULL,
	`etag` text NOT NULL,
	PRIMARY KEY(`upload_id`, `part_number`),
	FOREIGN KEY (`upload_id`) REFERENCES `uploads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
DROP INDEX `story_number`;--> statement-breakpoint
ALTER TABLE `episodes` ADD `deleted` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `episodes` ADD `manual_order` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `episodes` ADD `segments` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `episodes` ADD `updated` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `episodes_story_created` ON `episodes` (`story_id`,`created`);--> statement-breakpoint
CREATE INDEX `episodes_story_manual` ON `episodes` (`story_id`,`manual_order`);--> statement-breakpoint
CREATE UNIQUE INDEX `story_number` ON `episodes` (`story_id`,`number`) WHERE "episodes"."deleted" = 0;--> statement-breakpoint
ALTER TABLE `stories` ADD `cover_url` text;--> statement-breakpoint
ALTER TABLE `stories` ADD `episode_sort` text DEFAULT 'number' NOT NULL;--> statement-breakpoint
ALTER TABLE `stories` ADD `updated` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `uploads` ADD `fingerprint` text;--> statement-breakpoint
ALTER TABLE `uploads` ADD `replace_episode_id` text;--> statement-breakpoint
ALTER TABLE `uploads` ADD `completed_episode_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `active_upload_number` ON `uploads` (`story_id`,`number`) WHERE "uploads"."completed_episode_id" IS NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `full_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `phone` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `avatar_url` text;--> statement-breakpoint
ALTER TABLE `users` ADD `avatar_key` text;--> statement-breakpoint
ALTER TABLE `users` ADD `updated` integer DEFAULT 0 NOT NULL;