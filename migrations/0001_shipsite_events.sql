CREATE TABLE `shipsite_events` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`path` text NOT NULL,
	`props` text,
	`occurred_at` text NOT NULL,
	`sid` text
);
--> statement-breakpoint
CREATE INDEX `idx_shipsite_events_occurred_at` ON `shipsite_events` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_shipsite_events_name_occurred_at` ON `shipsite_events` (`name`,`occurred_at`);
