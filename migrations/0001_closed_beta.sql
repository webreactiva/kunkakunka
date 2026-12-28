CREATE TABLE `access` (
	`email` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `daily_use` (
	`key` text NOT NULL,
	`day` text NOT NULL,
	`n` integer NOT NULL,
	PRIMARY KEY(`key`, `day`)
);
--> statement-breakpoint
INSERT INTO `access` (`email`, `status`, `message`, `locale`, `created_at`, `updated_at`) SELECT lower(`email`), 'in', '', 'en', `created_at`, `created_at` FROM `user` WHERE true ON CONFLICT DO NOTHING;
