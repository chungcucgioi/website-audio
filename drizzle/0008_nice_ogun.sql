ALTER TABLE `episodes` ADD `integrity_verified` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `upload_parts` ADD `sha256` text;--> statement-breakpoint
ALTER TABLE `upload_parts` ADD `verified` integer DEFAULT 0 NOT NULL;