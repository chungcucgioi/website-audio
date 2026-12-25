CREATE TABLE `drive_files` (
	`story_id` text NOT NULL,
	`file_id` text NOT NULL,
	`episode_id` text NOT NULL,
	`checksum` text NOT NULL,
	`modified` text NOT NULL,
	`size` integer NOT NULL,
	PRIMARY KEY(`story_id`, `file_id`),
	FOREIGN KEY (`story_id`) REFERENCES `stories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`episode_id`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `listening_presence` (
	`user_id` text NOT NULL,
	`device` text NOT NULL,
	`episode_id` text NOT NULL,
	`playing` integer NOT NULL,
	`position` real NOT NULL,
	`updated` integer NOT NULL,
	PRIMARY KEY(`user_id`, `device`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`episode_id`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `presence_recent` ON `listening_presence` (`updated`);