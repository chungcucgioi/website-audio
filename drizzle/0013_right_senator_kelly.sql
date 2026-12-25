DROP INDEX `chapters_story_number`;--> statement-breakpoint
ALTER TABLE `chapters` ADD `deleted` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `chapters_story_number` ON `chapters` (`story_id`,`number`) WHERE "chapters"."deleted" = 0;--> statement-breakpoint
ALTER TABLE `chapter_uploads` ADD `replace_chapter_id` text;--> statement-breakpoint
ALTER TABLE `chapter_uploads` ADD `replace_object_key` text;