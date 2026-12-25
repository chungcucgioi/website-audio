CREATE TABLE `chapters` (
	`id` text PRIMARY KEY NOT NULL,
	`story_id` text NOT NULL,
	`title` text NOT NULL,
	`number` integer NOT NULL,
	`object_key` text NOT NULL,
	`bytes` integer NOT NULL,
	`search_key` text NOT NULL,
	`created` integer NOT NULL,
	FOREIGN KEY (`story_id`) REFERENCES `stories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chapters_story_number` ON `chapters` (`story_id`,`number`);