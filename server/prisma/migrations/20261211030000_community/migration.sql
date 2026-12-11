CREATE TABLE community_posts (
    id VARCHAR(191) NOT NULL,
    apartment_id VARCHAR(191) NOT NULL,
    kind ENUM('notice', 'message') NOT NULL,
    author_id VARCHAR(191) NOT NULL,
    author_name VARCHAR(100) NOT NULL,
    body VARCHAR(2000) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    INDEX community_posts_apartment_id_kind_created_at_id_idx (apartment_id, kind, created_at, id),
    CONSTRAINT community_posts_apartment_id_fkey FOREIGN KEY (apartment_id) REFERENCES apartments(id) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE polls (
    id VARCHAR(191) NOT NULL,
    apartment_id VARCHAR(191) NOT NULL,
    question VARCHAR(160) NOT NULL,
    options JSON NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE INDEX polls_apartment_id_id_key (apartment_id, id),
    INDEX polls_apartment_id_created_at_id_idx (apartment_id, created_at, id),
    CONSTRAINT polls_apartment_id_fkey FOREIGN KEY (apartment_id) REFERENCES apartments(id) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE poll_votes (
    apartment_id VARCHAR(191) NOT NULL,
    poll_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NOT NULL,
    choice INTEGER NOT NULL,
    PRIMARY KEY (apartment_id, poll_id, user_id),
    CONSTRAINT poll_votes_apartment_id_poll_id_fkey FOREIGN KEY (apartment_id, poll_id) REFERENCES polls(apartment_id, id) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
