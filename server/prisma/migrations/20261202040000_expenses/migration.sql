-- CreateTable
CREATE TABLE `expenses` (
    `id` VARCHAR(191) NOT NULL,
    `apartment_id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `category` ENUM('electricity', 'water', 'internet', 'rent', 'other') NOT NULL,
    `amount_mmk` BIGINT NOT NULL,
    `paid_by_id` VARCHAR(191) NOT NULL,
    `created_by_id` VARCHAR(191) NOT NULL,
    `spent_at` DATETIME(3) NOT NULL,
    `note` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `expenses_apartment_id_spent_at_id_idx`(`apartment_id`, `spent_at`, `id`),
    INDEX `expenses_apartment_id_category_spent_at_id_idx`(`apartment_id`, `category`, `spent_at`, `id`),
    INDEX `expenses_apartment_id_paid_by_id_idx`(`apartment_id`, `paid_by_id`),
    INDEX `expenses_paid_by_id_idx`(`paid_by_id`),
    INDEX `expenses_created_by_id_idx`(`created_by_id`),
    UNIQUE INDEX `expenses_apartment_id_id_key`(`apartment_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expense_shares` (
    `id` VARCHAR(191) NOT NULL,
    `apartment_id` VARCHAR(191) NOT NULL,
    `expense_id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `amount_mmk` BIGINT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `expense_shares_apartment_id_user_id_idx`(`apartment_id`, `user_id`),
    INDEX `expense_shares_user_id_idx`(`user_id`),
    UNIQUE INDEX `expense_shares_apartment_id_expense_id_user_id_key`(`apartment_id`, `expense_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_apartment_id_fkey` FOREIGN KEY (`apartment_id`) REFERENCES `apartments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_paid_by_id_fkey` FOREIGN KEY (`paid_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expense_shares` ADD CONSTRAINT `expense_shares_apartment_id_expense_id_fkey` FOREIGN KEY (`apartment_id`, `expense_id`) REFERENCES `expenses`(`apartment_id`, `id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expense_shares` ADD CONSTRAINT `expense_shares_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
