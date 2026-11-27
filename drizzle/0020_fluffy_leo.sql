CREATE TABLE `tirzepatide_lp_config` (
	`id` int NOT NULL,
	`shippingConfigJson` text,
	`updatedAt` bigint NOT NULL DEFAULT 0,
	`scheduleCronTaskUid` varchar(65),
	`workerEnabled` int NOT NULL DEFAULT 0,
	CONSTRAINT `tirzepatide_lp_config_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tirzepatide_lp_orders` (
	`keyHash` varchar(64) NOT NULL,
	`rowType` varchar(10) NOT NULL,
	`encryptedRecord` mediumblob,
	`version` int NOT NULL DEFAULT 0,
	`createdAt` bigint NOT NULL DEFAULT 0,
	`state` varchar(40) NOT NULL,
	`nextSweepAt` bigint NOT NULL DEFAULT 0,
	`paymentTokenHash` varchar(64),
	`resumeTokenHash` varchar(64),
	`internalOrderUUID` varchar(36),
	`keragonFailed` int NOT NULL DEFAULT 0,
	CONSTRAINT `tirzepatide_lp_orders_keyHash` PRIMARY KEY(`keyHash`)
);
--> statement-breakpoint
CREATE INDEX `tirz_lp_worker_uid_idx` ON `tirzepatide_lp_config` (`scheduleCronTaskUid`);--> statement-breakpoint
CREATE INDEX `tirz_lp_payment_token_idx` ON `tirzepatide_lp_orders` (`rowType`,`paymentTokenHash`);--> statement-breakpoint
CREATE INDEX `tirz_lp_resume_token_idx` ON `tirzepatide_lp_orders` (`rowType`,`resumeTokenHash`);--> statement-breakpoint
CREATE INDEX `tirz_lp_order_uuid_idx` ON `tirzepatide_lp_orders` (`rowType`,`internalOrderUUID`);--> statement-breakpoint
CREATE INDEX `tirz_lp_due_idx` ON `tirzepatide_lp_orders` (`rowType`,`nextSweepAt`);