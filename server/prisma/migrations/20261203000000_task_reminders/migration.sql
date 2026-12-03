-- CreateTable
CREATE TABLE `task_reminders` (
    `id` VARCHAR(36) NOT NULL,
    `apartment_id` VARCHAR(191) NOT NULL,
    `task_id` VARCHAR(191) NOT NULL,
    `recipient_id` VARCHAR(191) NOT NULL,
    `due_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `task_reminders_delivery_key`(`apartment_id`, `task_id`, `recipient_id`, `due_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `tasks_status_due_at_idx` ON `tasks`(`status`, `due_at`);

-- CreateIndex
CREATE UNIQUE INDEX `tasks_apartment_id_id_key` ON `tasks`(`apartment_id`, `id`);

-- AddForeignKey
ALTER TABLE `task_reminders` ADD CONSTRAINT `task_reminders_apartment_id_task_id_fkey` FOREIGN KEY (`apartment_id`, `task_id`) REFERENCES `tasks`(`apartment_id`, `id`) ON DELETE CASCADE ON UPDATE CASCADE;
