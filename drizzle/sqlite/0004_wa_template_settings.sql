ALTER TABLE `categories` ADD `wa_template` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE TABLE `user_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`sender_name` text DEFAULT '' NOT NULL,
	`company` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
