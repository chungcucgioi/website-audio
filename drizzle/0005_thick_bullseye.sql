CREATE INDEX `grants_lookup` ON `grants` (`user_id`,`story_id`,`episode_id`);--> statement-breakpoint
CREATE INDEX `progress_recent` ON `progress` (`user_id`,`updated`);--> statement-breakpoint
CREATE INDEX `sessions_expiry` ON `sessions` (`expires`);--> statement-breakpoint
CREATE INDEX `stories_catalog` ON `stories` (`archived`,`visibility`,`created`);