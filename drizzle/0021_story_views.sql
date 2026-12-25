CREATE TABLE `story_view_windows` (
	`story_id` text NOT NULL,
	`viewer` text NOT NULL,
	`seen` integer NOT NULL,
	PRIMARY KEY(`story_id`, `viewer`),
	FOREIGN KEY (`story_id`) REFERENCES `stories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `view_window_time` ON `story_view_windows` (`seen`);--> statement-breakpoint
ALTER TABLE `stories` ADD `view_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `attempts_window` ON `attempts` (`window`);