CREATE TABLE `genres` (
	`key` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `episodes` ADD `is_public` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `stories` ADD `cover_key` text;--> statement-breakpoint
ALTER TABLE `users` ADD `all_access` integer DEFAULT 0 NOT NULL;