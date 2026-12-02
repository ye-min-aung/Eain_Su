-- The new index also covers the user foreign key. Create it before removing the old one.
CREATE INDEX `apartment_members_user_id_joined_at_id_idx` ON `apartment_members`(`user_id`, `joined_at`, `id`);
DROP INDEX `apartment_members_user_id_idx` ON `apartment_members`;
