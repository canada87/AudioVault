CREATE TABLE `record_contacts` (
	`record_id` integer NOT NULL,
	`contact_id` integer NOT NULL,
	PRIMARY KEY(`contact_id`, `record_id`),
	FOREIGN KEY (`record_id`) REFERENCES `records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE cascade
);
