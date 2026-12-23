# Entity-Relationship Diagram

The MVP keeps one shared expenses ledger. Utility bills are expense categories; electricity availability is separate append-only history. Every apartment-owned row is scoped by `apartment_id`.

> Status: `users`, `apartments`, and `apartment_members` exist in the initial migration (`server/prisma/migrations/20261127000000_init`). The remaining tables land in the Phase 1 tasks listed in `TASKS.md`.

```mermaid
erDiagram
  users ||--o{ apartment_members : "joins"
  apartments ||--o{ apartment_members : "has"
  users ||--o{ apartments : "creates"
  users ||--o{ refresh_tokens : "owns"
  refresh_tokens ||--o| refresh_tokens : "replaced by"
  apartments ||--o{ tasks : "contains"
  users ||--o{ tasks : "assigned to"
  users ||--o{ tasks : "creates"
  apartments ||--o{ expenses : "contains"
  users ||--o{ expenses : "pays"
  expenses ||--o{ expense_shares : "split into"
  users ||--o{ expense_shares : "owes"
  apartments ||--o{ electricity_status_history : "records"
  users ||--o{ electricity_status_history : "changes"
  users ||--o{ device_tokens : "registers"

  users {
    varchar id PK
    varchar email UK "lowercase, unique"
    varchar password_hash "Argon2id"
    varchar display_name
    varchar locale "en or my"
    datetime suspended_at "nullable"
    int session_version
    datetime created_at
    datetime updated_at
  }

  apartments {
    varchar id PK
    varchar name
    varchar address "nullable"
    varchar invite_code UK "rotatable"
    varchar created_by_id FK
    datetime created_at
    datetime updated_at
  }

  apartment_members {
    varchar id PK
    varchar apartment_id FK
    varchar user_id FK
    enum role "admin, member, guest"
    datetime joined_at
  }

  refresh_tokens {
    varchar id PK
    varchar user_id FK
    varchar token_hash UK "sha256 hex"
    varchar family_id "rotation family"
    datetime expires_at
    datetime revoked_at "nullable"
    varchar replaced_by_token_id FK "nullable"
    varchar user_agent "nullable"
    datetime created_at
  }

  tasks {
    varchar id PK
    varchar apartment_id FK
    varchar title
    text description "nullable"
    varchar assigned_to_id FK "nullable"
    varchar created_by_id FK
    enum status "pending, completed"
    datetime due_at "nullable"
    datetime completed_at "nullable"
    datetime created_at
    datetime updated_at
  }

  expenses {
    varchar id PK
    varchar apartment_id FK
    varchar title
    enum category "electricity, water, internet, rent, other"
    bigint amount_mmk "integer kyats"
    varchar paid_by_id FK
    varchar created_by_id FK
    datetime spent_at
    varchar note "nullable"
    datetime created_at
    datetime updated_at
  }

  expense_shares {
    varchar id PK
    varchar apartment_id FK
    varchar expense_id FK
    varchar user_id FK
    bigint amount_mmk "integer kyats"
    datetime created_at
  }

  electricity_status_history {
    varchar id PK
    varchar apartment_id FK
    enum status "online, offline"
    varchar note "nullable"
    varchar changed_by_id FK
    datetime changed_at
  }

  device_tokens {
    varchar id PK
    varchar user_id FK
    varchar token UK "FCM registration token"
    enum platform "android, ios"
    datetime last_seen_at
    datetime created_at
  }
```

## Constraints and indexes

### users

- `email` unique; stored lowercase.
- `password_hash` is never selected by API responses.
- No hard-delete endpoint in the MVP; deleting a user would orphan expenses and history.
- Directory indexes on `display_name` and `(created_at, id)` support prefix search and newest-first pages.
- `suspended_at` blocks access. Suspension increments `session_version` so previously issued access tokens stay invalid after restoration.

### account_moderation_events

- One append-only row per account status change records the acting administrator ID, target account ID, new suspension state, reason, and UTC timestamp.
- Index `(target_user_id, created_at, id)` supports the account's audit history. IDs are retained as audit values independent of account deletion.

### apartments

- `invite_code` unique. Use 8 characters from an unambiguous alphabet (no `0/O`, `1/I/L`), uppercase in storage, compared case-insensitively.
- `created_by_id` references `users.id` with `ON DELETE RESTRICT`.
- Index: `created_by_id`.
- Directory indexes on `name` and `(created_at, id)` support search and newest-first pages.

### apartment_members

- `UNIQUE(apartment_id, user_id)` — one membership per user per apartment.
- Index: `(user_id, joined_at, id)` for stable newest-first membership and apartment queries.
- Index: `(apartment_id, role)` for finding another admin during a role change or departure.
- `role` is the only authorization source; it is never copied into a JWT.
- Service-level invariant: at least one `admin` remains at all times.

### refresh_tokens

- `token_hash` unique — SHA-256 of the opaque token, never the token itself.
- `family_id` is the ID of the original row, which locks updates to that session. Every token in the family shares its original expiry.
- `replaced_by_token_id` is a unique, nullable self-reference with `ON DELETE SET NULL`.
- Indexes: `user_id`, `(family_id, revoked_at)` for family revocation, and `expires_at` for cleanup.
- A maintenance job can delete expired families. Retain every row in a family until its expiry so replay detection and locking keep working.

### tasks

- `apartment_id` scopes every query. A task assignee must belong to the apartment. Membership removal clears that member's assignments in the same transaction.
- `status = completed` requires `completed_at`; reverting to `pending` clears it.
- Indexes: `(apartment_id, status)`, `(apartment_id, due_at, created_at, id)`, `(assigned_to_id, apartment_id)`, and `created_by_id`.
- Deleting an apartment cascades tasks; deleting a user is restricted while they created tasks.

### task_reminders

The `task_reminders` outbox stores tenant-scoped due-chore reminders. A composite foreign key links each reminder to its task. A unique key on apartment, task, recipient, and due time prevents duplicate reminders from overlapping scheduler runs.

### expenses

- `amount_mmk` is a positive integer number of kyats, never a float.
- `category` is a MySQL enum; utility bills are categories, not separate tables.
- `paid_by_id` and `created_by_id` may differ — an admin can record a bill someone else paid.
- `spent_at` is UTC; clients send ISO 8601.
- Indexes cover `(apartment_id, spent_at, id)`, `(apartment_id, category, spent_at, id)`, `(apartment_id, paid_by_id)`, and both user foreign keys.
- Deleting an expense cascades its shares; only an admin can delete in the MVP.

### expense_shares

- `UNIQUE(apartment_id, expense_id, user_id)`. A composite foreign key binds each share to its expense's apartment.
- `amount_mmk` is persisted, never recalculated from the current member list.
- Service invariant: `SUM(expense_shares.amount_mmk) = expenses.amount_mmk`, every share is a positive integer, and every user is a current member.
- Equal split: `floor(amount / n)` each; the remaining kyats go to the payer's share. The payer must be one of the participants. Custom splits must add up exactly.
- Indexes: `(apartment_id, user_id)` for balance queries and `user_id` for the user foreign key.

### electricity_status_history

- Append-only: no `updated_at`, no update or delete endpoints.
- Current status is the row with the greatest `changed_at` for the apartment, using `id` to break ties.
- Index: `(apartment_id, changed_at, id)` for reverse chronological history and `changed_by_id` for the user foreign key.
- Restrict `changed_by_id` deletion so history keeps its author.

### device_tokens

- Phase 2 (FCM). `token` unique; a token can move between users, so registration upserts on the token.
- Index: `user_id`.

## Deletion behavior

| Delete | Behavior |
|---|---|
| Apartment | Cascades members, tasks, expenses (and shares), electricity history, community posts and polls; not exposed in the MVP |
| User | Not exposed; `RESTRICT` from financial/history rows to preserve the ledger |
| Expense | Cascades shares; admin only |
| Task | Allowed for creator or admin. Generated weekly occurrences retain their history and can be completed. |
| Membership | Allowed for admin, or self when another admin remains; never for the last admin |

## Money and time

- Amounts are integers in **MMK (kyats)**. The API field is `amountMmk`; the column is `amount_mmk`.
- Timestamps are stored in UTC and rendered in `Asia/Yangon` by the app. Do not store local wall-clock times.
- `spent_at`, `due_at`, and `changed_at` are domain times; `created_at`/`updated_at` are audit times.

## Community and ledger extensions

- Weekly chore occurrences identify their source task and Yangon week. The pair is unique and the scheduled query uses the weekly rotation lookup index.
- Expenses store an optional receipt format. The private Supabase object path is derived from the apartment ID and expense ID.
- `expense_shares.settled_at` records repayment and is indexed with apartment ID for outstanding share lookups.
- Community posts are indexed by apartment, kind, creation time, and ID. Polls use the same ordering without kind. The vote primary key scopes one vote per user to a poll in the same apartment.
