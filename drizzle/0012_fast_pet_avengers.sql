CREATE TABLE `playback_ownership` (
	`user_id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`epoch` integer NOT NULL,
	`sequence` integer DEFAULT 0 NOT NULL,
	`updated` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `reading_progress` (
	`user_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`page` integer NOT NULL,
	`revision` integer NOT NULL,
	`updated` integer NOT NULL,
	PRIMARY KEY(`user_id`, `chapter_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `progress` ADD `playback_epoch` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `progress` ADD `sequence` integer DEFAULT 0 NOT NULL;