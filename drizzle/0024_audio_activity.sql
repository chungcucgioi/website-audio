CREATE TABLE `publication_recipients` (
	`user_id` text NOT NULL,
	`story_id` text NOT NULL,
	`event_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `event_id`),
	FOREIGN KEY (`event_id`) REFERENCES `story_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`,`story_id`) REFERENCES `favorites`(`user_id`,`story_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `publication_event` ON `publication_recipients` (`event_id`);--> statement-breakpoint
ALTER TABLE `episodes` ADD `audio_activity` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `uploads` ADD `replace_updated` integer;--> statement-breakpoint
ALTER TABLE `uploads` ADD `replace_version` integer;
--> statement-breakpoint
-- A hidden legacy upload with a publication event has already been released.
-- Never use the migration date or editorial timestamps as audio activity.
WITH first_release AS (
 SELECT episode_id, min(created) AS stamp FROM story_events WHERE kind='new' GROUP BY episode_id
)
UPDATE episodes SET audio_activity=max(1,coalesce(
 (SELECT stamp FROM first_release WHERE episode_id=episodes.id),created))
WHERE published=1 OR id IN (SELECT episode_id FROM first_release);
--> statement-breakpoint
-- Retain original read receipts. Historical viewer grants have no complete audit trail.
INSERT OR IGNORE INTO publication_recipients(user_id,story_id,event_id)
 SELECT f.user_id,f.story_id,n.id FROM story_events n
 JOIN episodes e ON e.id=n.episode_id AND e.story_id=n.story_id
 JOIN stories s ON s.id=n.story_id
 JOIN favorites f ON f.story_id=s.id AND f.created<n.created
 JOIN users u ON u.id=f.user_id AND u.archived_at IS NULL
 WHERE n.kind='new' AND n.created=e.audio_activity
 AND (s.visibility='public' OR u.role='admin' OR EXISTS (
   SELECT 1 FROM story_viewers sv WHERE sv.story_id=s.id AND sv.user_id=f.user_id
 ));
