ALTER TABLE expense_shares ADD COLUMN settled_at DATETIME(3) NULL;
CREATE INDEX expense_shares_settlement_idx ON expense_shares(apartment_id, settled_at);
