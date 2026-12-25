CREATE TABLE `account_recovery` (
	`user_id` text PRIMARY KEY NOT NULL,
	`digest` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_recovery_digest_unique` ON `account_recovery` (`digest`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`target` text NOT NULL,
	`previous` text,
	`action` text NOT NULL,
	`reason` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `listen_metrics` (
	`day` text NOT NULL,
	`kind` text NOT NULL,
	`environment` text NOT NULL,
	`total` integer NOT NULL,
	PRIMARY KEY(`day`, `kind`, `environment`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`intent` text NOT NULL,
	`version` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`merchant` text NOT NULL,
	`environment` text NOT NULL,
	`episode_id` text,
	`story_id` text,
	`label` text,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`checked` integer DEFAULT 0 NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`reason` text,
	`reference` text,
	`paid_at` integer,
	FOREIGN KEY (`version`) REFERENCES `plan_versions`(`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_intent` ON `orders` (`user_id`,`intent`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_pending_vip` ON `orders` (`user_id`,`environment`) WHERE "orders"."state"='pending';--> statement-breakpoint
CREATE INDEX `order_queue` ON `orders` (`state`,`checked`);--> statement-breakpoint
CREATE TABLE `payment_events` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice` text NOT NULL,
	`kind` text NOT NULL,
	`txn` text,
	`received` integer NOT NULL,
	`amount` text,
	`result` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`txn` text PRIMARY KEY NOT NULL,
	`invoice` text NOT NULL,
	`amount` integer NOT NULL,
	`paid_at` integer NOT NULL,
	`reference` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `membership_periods` (
	`invoice` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`source` text NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`revoked` integer
);
--> statement-breakpoint
CREATE INDEX `membership_user` ON `membership_periods` (`user_id`,`end`);--> statement-breakpoint
CREATE TABLE `plan_versions` (
	`version` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`days` integer NOT NULL,
	`price` integer NOT NULL,
	`scope` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `support_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`invoice` text,
	`episode_id` text,
	`story_id` text,
	`position` integer,
	`device` text,
	`body` text NOT NULL,
	`created` integer NOT NULL,
	`resolution` text,
	`resolved` integer
);
--> statement-breakpoint
ALTER TABLE `episodes` ADD `published` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `episodes` ADD `vip` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `stories` ADD `status` text DEFAULT 'ongoing' NOT NULL;--> statement-breakpoint
ALTER TABLE `stories` ADD `writer` text;--> statement-breakpoint
ALTER TABLE `stories` ADD `narrator` text;--> statement-breakpoint
ALTER TABLE `stories` ADD `synopsis` text;--> statement-breakpoint
ALTER TABLE `stories` ADD `sample_key` text;--> statement-breakpoint
ALTER TABLE `stories` ADD `sample_duration` real;