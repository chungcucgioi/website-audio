CREATE TABLE `admin_aliases` (
	`admin_id` text NOT NULL,
	`user_id` text NOT NULL,
	`alias` text NOT NULL,
	`updated` integer NOT NULL,
	PRIMARY KEY(`admin_id`, `user_id`),
	FOREIGN KEY (`admin_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `password_resets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`email` text NOT NULL,
	`credential_tag` text NOT NULL,
	`expires` integer NOT NULL,
	`created` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `resets_user` ON `password_resets` (`user_id`);--> statement-breakpoint
CREATE INDEX `resets_expiry` ON `password_resets` (`expires`);