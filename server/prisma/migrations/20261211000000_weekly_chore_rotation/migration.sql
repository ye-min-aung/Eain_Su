ALTER TABLE tasks
    ADD COLUMN weekly_rotation BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN rotation_source_id VARCHAR(191) NULL,
    ADD COLUMN rotation_week DATETIME(3) NULL;

CREATE INDEX tasks_rotation_lookup_idx ON tasks(weekly_rotation, created_at);
CREATE UNIQUE INDEX tasks_rotation_occurrence_key ON tasks(rotation_source_id, rotation_week);
