ALTER TABLE users ADD COLUMN suspended_at DATETIME(3) NULL;
ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX users_display_name_idx ON users(display_name);
CREATE INDEX apartments_name_idx ON apartments(name);
CREATE INDEX users_created_at_id_idx ON users(created_at, id);
CREATE INDEX apartments_created_at_id_idx ON apartments(created_at, id);

CREATE TABLE account_moderation_events (
    id VARCHAR(191) NOT NULL,
    actor_id VARCHAR(191) NOT NULL,
    target_user_id VARCHAR(191) NOT NULL,
    suspended BOOLEAN NOT NULL,
    reason VARCHAR(300) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    INDEX account_moderation_events_target_user_id_created_at_id_idx (target_user_id, created_at, id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
