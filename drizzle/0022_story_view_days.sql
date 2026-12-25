CREATE TABLE `story_view_days` (
	`day` integer NOT NULL,
	`story_id` text NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `story_id`),
	FOREIGN KEY (`story_id`) REFERENCES `stories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `story_views_by_story` ON `story_view_days` (`story_id`);