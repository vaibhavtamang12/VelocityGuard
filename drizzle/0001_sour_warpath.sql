CREATE TABLE `auditLogs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`eventType` varchar(64) NOT NULL,
	`entityType` varchar(32) NOT NULL,
	`entityId` varchar(80) NOT NULL,
	`payloadJson` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `auditLogs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `circuitBreakers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`merchantId` varchar(80) NOT NULL,
	`state` varchar(32) NOT NULL,
	`active` int NOT NULL,
	`cooldownEndsAtMs` varchar(20),
	`reason` text,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `circuitBreakers_id` PRIMARY KEY(`id`),
	CONSTRAINT `circuitBreakers_merchantId_unique` UNIQUE(`merchantId`)
);
--> statement-breakpoint
CREATE TABLE `graphRelationships` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sourceNode` varchar(128) NOT NULL,
	`targetNode` varchar(128) NOT NULL,
	`relation` varchar(32) NOT NULL,
	`weight` int NOT NULL DEFAULT 1,
	`lastObservedAtMs` varchar(20) NOT NULL,
	CONSTRAINT `graphRelationships_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `incidents` (
	`id` varchar(80) NOT NULL,
	`merchantId` varchar(80) NOT NULL,
	`severity` enum('LOW','HIGH','CRITICAL') NOT NULL,
	`title` varchar(255) NOT NULL,
	`riskScore` int NOT NULL,
	`status` enum('OPEN','MONITORING','RECOVERED') NOT NULL DEFAULT 'OPEN',
	`explanationJson` json NOT NULL,
	`evidenceJson` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `incidents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`transactionId` varchar(80) NOT NULL,
	`timestampMs` varchar(20) NOT NULL,
	`userId` varchar(80) NOT NULL,
	`merchantId` varchar(80) NOT NULL,
	`amountPaise` int NOT NULL,
	`currency` varchar(8) NOT NULL,
	`ipHash` varchar(128) NOT NULL,
	`country` varchar(4) NOT NULL,
	`deviceId` varchar(80) NOT NULL,
	`cardToken` varchar(80) NOT NULL,
	`paymentMethod` varchar(16) NOT NULL,
	`scenario` varchar(32) NOT NULL,
	`riskScore` int NOT NULL,
	`decision` enum('ALLOW','MONITOR','STEP_UP','BLOCK') NOT NULL,
	`featureJson` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `transactions_id` PRIMARY KEY(`id`),
	CONSTRAINT `transactions_transactionId_unique` UNIQUE(`transactionId`)
);
--> statement-breakpoint
CREATE INDEX `audit_entity_time_idx` ON `auditLogs` (`entityType`,`entityId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `graph_pair_idx` ON `graphRelationships` (`sourceNode`,`targetNode`);--> statement-breakpoint
CREATE INDEX `incident_merchant_status_idx` ON `incidents` (`merchantId`,`status`);--> statement-breakpoint
CREATE INDEX `transaction_merchant_time_idx` ON `transactions` (`merchantId`,`timestampMs`);--> statement-breakpoint
CREATE INDEX `transaction_user_time_idx` ON `transactions` (`userId`,`timestampMs`);