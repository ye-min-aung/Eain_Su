-- CreateTable
CREATE TABLE `electricity_status_history` (
    `id` VARCHAR(191) NOT NULL,
    `apartment_id` VARCHAR(191) NOT NULL,
    `status` ENUM('online', 'offline') NOT NULL,
    `note` VARCHAR(500) NULL,
    `changed_by_id` VARCHAR(191) NOT NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `electricity_history_apartment_time_idx`(`apartment_id`, `changed_at`, `id`),
    INDEX `electricity_history_changed_by_idx`(`changed_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `electricity_status_history` ADD CONSTRAINT `electricity_status_history_apartment_id_fkey` FOREIGN KEY (`apartment_id`) REFERENCES `apartments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `electricity_status_history` ADD CONSTRAINT `electricity_status_history_changed_by_id_fkey` FOREIGN KEY (`changed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
