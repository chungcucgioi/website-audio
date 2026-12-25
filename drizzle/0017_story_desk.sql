ALTER TABLE `stories` ADD `original_title` text;--> statement-breakpoint
ALTER TABLE `stories` ADD `youtube_title` text;--> statement-breakpoint
ALTER TABLE `stories` ADD `recommended` integer DEFAULT 0 NOT NULL;