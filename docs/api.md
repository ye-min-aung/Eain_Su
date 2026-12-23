# API Contract

Status: **Phase 1 backend implemented**. Mobile implementation and subsequent phases are tracked in `TASKS.md`.

- Base URL (local): `http://localhost:3000`
- Production: `https://<service>.onrender.com`
- Domain routes: `/api/v1`
- Health: `/health` (unversioned, no database access)
- Content type: `application/json`

The OpenAPI 3.1 skeleton at the end is the machine-readable source for client work. It is a contract, not yet a served document; a `/docs` or `openapi.yaml` endpoint can be added later without changing the shapes.

## Authentication

The internal scheduler uses `POST /internal/jobs/reminders` with the `x-cron-secret` header. It returns `{ "queued": number }` for newly queued due-chore reminders or `401` if authentication fails.

Send the access token on every protected request:

```http
Authorization: Bearer <accessToken>
```

- Access tokens are HS256 JWTs that live 15 minutes. Claims include `sub` (user ID), `type: "access"`, `iss: "eainsu-api"`, `aud: "eainsu-app"`, `jti`, `iat`, and `exp`.
- Refresh tokens are opaque and are stored **only as SHA-256 hashes**. A session expires 30 days after login, including after rotation.
- `POST /api/v1/auth/refresh` rotates the refresh token. Reusing a revoked token revokes the whole token family and returns `401 INVALID_TOKEN`.
- Logout takes the refresh token in the body and revokes its session. It is idempotent and returns `204`.
- Roles are never embedded in the JWT; they are read from `apartment_members` per request.

## Response shapes

Single resource:

```json
{ "id": "clx...", "name": "..." }
```

Collection:

```json
{ "items": [] }
```

Paginated collection (`expenses`, `electricity` history):

```json
{ "items": [], "nextCursor": null }
```

Error:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": []
  }
}
```

`GET /health` is a deliberate exception and returns its own flat object.

## Errors

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body, query, or path failed Zod validation; `details` contains issues |
| 400 | `INVALID_INVITE_CODE` | Invite code does not exist or was rotated |
| 401 | `UNAUTHORIZED` | Missing, malformed, or expired access token |
| 401 | `INVALID_CREDENTIALS` | Wrong email or password (same response for both) |
| 401 | `INVALID_TOKEN` | Refresh token is expired, revoked, or reused |
| 403 | `FORBIDDEN` | Authenticated but the apartment role is insufficient |
| 404 | `NOT_FOUND` | Resource does not exist **or** the caller is not a member of its apartment |
| 409 | `EMAIL_TAKEN` | Registration email already exists |
| 409 | `ALREADY_MEMBER` | User already belongs to the apartment |
| 409 | `LAST_ADMIN` | Action would leave the apartment without an admin |
| 413 | `PAYLOAD_TOO_LARGE` | Request body exceeds the route's size limit |
| 429 | `RATE_LIMITED` | Auth rate limit exceeded; honor `Retry-After` |
| 500 | `INTERNAL_ERROR` | Unexpected failure; the server logs the error type |

Validation always returns `400` (not `422`). `404` is used instead of `403` when revealing an apartment's existence would leak data.

## Conventions

- IDs are opaque CUID strings; do not parse or sort by them.
- Money is an integer number of kyats in `amountMmk`, represented as an exact JSON integer within JavaScript's safe integer range.
- Timestamps are ISO 8601 UTC (`2026-11-27T10:15:30.000Z`). The app renders `Asia/Yangon`.
- Emails are trimmed and lowercased. Passwords are 8–128 characters.
- Unknown fields in write bodies are rejected, so client typos fail instead of being ignored.
- Equal expense split: `floor(amountMmk / n)` per participant; leftover kyats go to the payer's share. The payer must be a participant.
- Custom split: every share is a positive integer and the shares must sum exactly to `amountMmk`.
- Electricity history is append-only; there is no update or delete operation.

### Permissions

| Action | Guest | Member | Admin |
|---|---|---|---|
| Read apartment data | yes | yes | yes |
| Create/update tasks, create expenses, append electricity status | no | yes | yes |
| Delete own task | no | yes | yes |
| Delete any task or expense | no | no | yes |
| Rotate invite code, change roles, remove members | no | no | yes |

The last admin cannot be removed or demoted.

## Endpoint map

| Task | Method and path | Purpose |
|---|---|---|
| 0.2 | `GET /health` | Liveness for Render |
| 1.1 | `POST /api/v1/auth/register` | Create an account |
| 1.2 | `POST /api/v1/auth/login` | Issue access + refresh tokens |
| 1.2 | `POST /api/v1/auth/refresh` | Rotate the refresh token |
| 1.2 | `POST /api/v1/auth/logout` | Revoke the refresh token |
| 1.3 | `GET /api/v1/me` | Current user and memberships |
| 1.4 | `GET/POST /api/v1/apartments` | List or create apartments |
| 1.4 | `POST /api/v1/apartments/join` | Join with an invite code |
| 1.4 | `GET /api/v1/apartments/{apartmentId}` | Apartment detail |
| 1.4 | `POST /api/v1/apartments/{apartmentId}/invite-code/rotate` | New invite code (admin) |
| 1.5 | `GET /api/v1/apartments/{apartmentId}/members` | Member list |
| 1.5 | `PATCH/DELETE /api/v1/apartments/{apartmentId}/members/{userId}` | Change role or remove |
| 1.6 | `GET/POST /api/v1/apartments/{apartmentId}/tasks` | List or create tasks |
| 1.6 | `PATCH/DELETE /api/v1/apartments/{apartmentId}/tasks/{taskId}` | Update or delete |
| 1.7 | `GET/POST /api/v1/apartments/{apartmentId}/expenses` | Expense ledger |
| 1.7 | `GET /api/v1/apartments/{apartmentId}/expenses/balances` | Who paid / who owes |
| 1.7 | `GET/DELETE /api/v1/apartments/{apartmentId}/expenses/{expenseId}` | Expense detail / delete |
| 1.8 | `GET/POST /api/v1/apartments/{apartmentId}/electricity` | Current status + history |

The super-admin portal uses authenticated routes under `/api/v1/super-admin`. The server requires a user ID in `SUPER_ADMIN_USER_IDS` for every request.

| Method and path | Purpose |
| --- | --- |
| `GET /overview` | Total users and households |
| `GET /users` | User directory and account status |
| `GET /households` | Household names and membership counts |
| `GET /users/{userId}/audit` | Account moderation history |
| `PATCH /users/{userId}/status` | Set `suspended` and record the required `reason` |

Directory and history routes return `{ items, nextCursor }` and accept `limit` and `cursor`. Directories also accept `q` for name or email prefix search and exact ID lookup. Suspended accounts cannot sign in or use previous access or refresh tokens.

### Additional endpoints and fields

All paths below use the prefix `/api/v1/apartments/{apartmentId}` unless stated otherwise. Existing apartment membership checks apply.

| Route | Contract |
|---|---|
| `POST /tasks`, `PATCH /tasks/{id}` | An admin can set `weeklyRotation` on a source chore. The reminder job generates one occurrence per Yangon week and cycles through current admins and members. Generated chores include `rotationSourceId`. |
| `POST /expenses/{id}/receipt` | Accepts `{image}` with base64 JPEG data up to 950,000 encoded characters. The payer, expense creator, or admin can attach one receipt, subject to write permissions. |
| `GET /expenses/{id}/receipt` | Returns `{url}` with an signed download link from private Supabase Storage valid for two minutes. Expense responses include `hasReceipt`. |
| `PATCH /expenses/{id}/shares/{memberId}/settlement` | Accepts `{settled: boolean}` and returns `{settledAt}`. The payer or an admin can record or reverse a repayment. Repeated requests preserve the existing settlement date. |
| `GET /expenses/balances` | Includes net balances adjusted for recorded repayments and an `outstanding` list of gross unpaid amounts by debtor and payer. |
| `GET /expenses/monthly-report?month=YYYY-MM` | Returns monthly MMK totals and category counts using Yangon month boundaries. Amounts are decimal strings. Unpaid shares reflect their current settlement status. |
| `GET /community/posts?kind=notice` | Lists paginated notices. Use `kind=message` for chat. |
| `GET /community/chat-changed` | Waits up to 20 seconds for a new message on the API instance, then returns an empty `204`. Clients fetch messages with the authenticated posts endpoint. |
| `POST /community/posts` | Accepts `{kind, body}`. Admins publish notices and admins or members send chat messages. |
| `GET /community/polls`, `POST /community/polls` | Lists polls with counts and the caller’s choice, or creates a poll with `{question, options}` containing 2–6 distinct options. |
| `PATCH /community/polls/{pollId}/vote` | An admin or member submits a zero-based `{choice}`. A second vote replaces the same member’s original choice. |
| `POST /internal/jobs/reminders` | The scheduled call requires `x-cron-secret`. It runs weekly chore rotation and queues upcoming reminders. |

## OpenAPI skeleton

```yaml
openapi: 3.1.0
info:
  title: Eain Su API
  version: 0.1.0
  description: |
    Phase 1 contract for the Eain Su apartment manager.
    Authentication uses a short-lived access JWT and a rotating refresh token.
servers:
  - url: http://localhost:3000
    description: Local development
  - url: https://eainsu-api.onrender.com
    description: Production placeholder — replace with the real Render URL
tags:
  - name: Health
  - name: Auth
  - name: Users
  - name: Apartments
  - name: Members
  - name: Tasks
  - name: Expenses
  - name: Electricity
security:
  - bearerAuth: []

paths:
  /health:
    get:
      tags: [Health]
      operationId: getHealth
      summary: Liveness check
      security: []
      responses:
        '200':
          description: API is running. Does not touch the database.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Health'

  /api/v1/auth/register:
    post:
      tags: [Auth]
      operationId: register
      summary: Create an account
      description: Creates the user. Token issuance takes place during login. Limited to 10 requests per client IP per 15 minutes and an 8 KiB JSON body.
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/RegisterInput'
      responses:
        '201':
          description: Account created.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/User'
        '400':
          $ref: '#/components/responses/ValidationError'
        '409':
          description: Email already registered.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
              example:
                error:
                  code: EMAIL_TAKEN
                  message: Email is already registered
        '413':
          description: Request body exceeds 8 KiB.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
        '429':
          $ref: '#/components/responses/RateLimited'

  /api/v1/auth/login:
    post:
      tags: [Auth]
      operationId: login
      summary: Log in
      description: Limited to 10 attempts per client IP per 15 minutes.
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/LoginInput'
      responses:
        '200':
          description: Authenticated session.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/AuthSession'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          description: Wrong email or password.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
              example:
                error:
                  code: INVALID_CREDENTIALS
                  message: Email or password is incorrect
        '429':
          $ref: '#/components/responses/RateLimited'

  /api/v1/auth/refresh:
    post:
      tags: [Auth]
      operationId: refreshToken
      summary: Rotate the refresh token
      description: Limited to 60 requests per client IP per minute. Rotation retains the session's original expiry.
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/RefreshInput'
      responses:
        '200':
          description: New token pair. The previous refresh token is revoked.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/TokenPair'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          description: Token expired, revoked, reused, or unknown. Reuse before expiry revokes the whole family.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
              example:
                error:
                  code: INVALID_TOKEN
                  message: Refresh token is invalid
        '429':
          $ref: '#/components/responses/RateLimited'

  /api/v1/auth/logout:
    post:
      tags: [Auth]
      operationId: logout
      summary: Revoke a refresh token
      description: Idempotently revokes the session even if the refresh token rotated while logout was in progress.
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/RefreshInput'
      responses:
        '204':
          description: Token revoked or already invalid.
        '400':
          $ref: '#/components/responses/ValidationError'

  /api/v1/me:
    get:
      tags: [Users]
      operationId: getMe
      summary: Current user and apartment memberships
      responses:
        '200':
          description: Current user.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/MeResponse'
        '401':
          $ref: '#/components/responses/Unauthorized'

  /api/v1/apartments:
    get:
      tags: [Apartments]
      operationId: listApartments
      summary: List apartments the caller belongs to
      responses:
        '200':
          description: Apartments ordered by newest membership first.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ApartmentList'
        '401':
          $ref: '#/components/responses/Unauthorized'
    post:
      tags: [Apartments]
      operationId: createApartment
      summary: Create an apartment
      description: The creator becomes an admin in the same transaction.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/ApartmentInput'
      responses:
        '201':
          description: Apartment created.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Apartment'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'

  /api/v1/apartments/join:
    post:
      tags: [Apartments]
      operationId: joinApartment
      summary: Join an apartment with an invite code
      description: Limited to 10 attempts per client IP per 15 minutes.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/JoinInput'
      responses:
        '201':
          description: Membership created with the `member` role.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Membership'
        '400':
          description: Invalid invite code.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
              example:
                error:
                  code: INVALID_INVITE_CODE
                  message: Invite code is invalid
        '401':
          $ref: '#/components/responses/Unauthorized'
        '409':
          description: Caller is already a member.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
              example:
                error:
                  code: ALREADY_MEMBER
                  message: You already belong to this apartment
        '429':
          $ref: '#/components/responses/RateLimited'

  /api/v1/apartments/{apartmentId}:
    get:
      tags: [Apartments]
      operationId: getApartment
      summary: Apartment detail
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
      responses:
        '200':
          description: Apartment.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Apartment'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '404':
          $ref: '#/components/responses/NotFound'

  /api/v1/apartments/{apartmentId}/invite-code/rotate:
    post:
      tags: [Apartments]
      operationId: rotateInviteCode
      summary: Replace the invite code (admin)
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
      responses:
        '200':
          description: New code. The old code stops working immediately.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/InviteCode'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'

  /api/v1/apartments/{apartmentId}/members:
    get:
      tags: [Members]
      operationId: listMembers
      summary: List apartment members
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
      responses:
        '200':
          description: Members ordered by join date.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/MemberList'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '404':
          $ref: '#/components/responses/NotFound'

  /api/v1/apartments/{apartmentId}/members/{userId}:
    patch:
      tags: [Members]
      operationId: updateMemberRole
      summary: Change a member's role (admin)
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - $ref: '#/components/parameters/UserId'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/MemberRoleInput'
      responses:
        '200':
          description: Updated membership.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Member'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'
        '409':
          $ref: '#/components/responses/LastAdmin'
    delete:
      tags: [Members]
      operationId: removeMember
      summary: Remove a member (admin) or leave (self)
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - $ref: '#/components/parameters/UserId'
      responses:
        '204':
          description: Membership removed.
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'
        '409':
          $ref: '#/components/responses/LastAdmin'

  /api/v1/apartments/{apartmentId}/tasks:
    get:
      tags: [Tasks]
      operationId: listTasks
      summary: List tasks
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - name: status
          in: query
          required: false
          schema:
            type: string
            enum: [pending, completed]
        - name: assignedToMe
          in: query
          required: false
          schema:
            type: boolean
            default: false
      responses:
        '200':
          description: Tasks ordered by due date, with undated tasks last, then by creation date.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/TaskList'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '404':
          $ref: '#/components/responses/NotFound'
    post:
      tags: [Tasks]
      operationId: createTask
      summary: Create a task
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/TaskInput'
      responses:
        '201':
          description: Task created.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Task'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'

  /api/v1/apartments/{apartmentId}/tasks/{taskId}:
    patch:
      tags: [Tasks]
      operationId: updateTask
      summary: Update a task
      description: Members can update assignments, status, and details. Completed tasks set `completedAt`; reverting clears it.
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - $ref: '#/components/parameters/TaskId'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/TaskUpdate'
      responses:
        '200':
          description: Updated task.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Task'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'
    delete:
      tags: [Tasks]
      operationId: deleteTask
      summary: Delete a task (creator or admin)
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - $ref: '#/components/parameters/TaskId'
      responses:
        '204':
          description: Task deleted.
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'

  /api/v1/apartments/{apartmentId}/expenses:
    get:
      tags: [Expenses]
      operationId: listExpenses
      summary: List expenses (newest first)
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - name: category
          in: query
          required: false
          schema:
            $ref: '#/components/schemas/ExpenseCategory'
        - name: from
          in: query
          required: false
          description: Inclusive lower bound for `spentAt`.
          schema:
            type: string
            format: date-time
        - name: to
          in: query
          required: false
          description: Exclusive upper bound for `spentAt`.
          schema:
            type: string
            format: date-time
        - $ref: '#/components/parameters/Limit'
        - $ref: '#/components/parameters/Cursor'
      responses:
        '200':
          description: Expense page.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ExpensePage'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '404':
          $ref: '#/components/responses/NotFound'
    post:
      tags: [Expenses]
      operationId: createExpense
      summary: Record an expense and persist its shares
      description: A split supports up to 100 participants. Only an admin can record an expense paid by another member.
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/ExpenseInput'
      responses:
        '201':
          description: Expense with persisted shares.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Expense'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'

  /api/v1/apartments/{apartmentId}/expenses/balances:
    get:
      tags: [Expenses]
      operationId: getBalances
      summary: Paid and owed totals per member
      description: |
        `balanceMmk = paidMmk - owedMmk`. Positive means the member is owed money.
        Settlement suggestions are Phase 2.
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
      responses:
        '200':
          description: Balances for current members.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/BalanceList'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '404':
          $ref: '#/components/responses/NotFound'

  /api/v1/apartments/{apartmentId}/expenses/{expenseId}:
    get:
      tags: [Expenses]
      operationId: getExpense
      summary: Expense detail
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - $ref: '#/components/parameters/ExpenseId'
      responses:
        '200':
          description: Expense with shares.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Expense'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '404':
          $ref: '#/components/responses/NotFound'
    delete:
      tags: [Expenses]
      operationId: deleteExpense
      summary: Delete an expense (admin)
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - $ref: '#/components/parameters/ExpenseId'
      responses:
        '204':
          description: Expense and its shares deleted.
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'

  /api/v1/apartments/{apartmentId}/electricity:
    get:
      tags: [Electricity]
      operationId: getElectricity
      summary: Current status and history (newest first)
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
        - $ref: '#/components/parameters/Limit'
        - $ref: '#/components/parameters/Cursor'
      responses:
        '200':
          description: Current status plus a page of history. The current status is independent of the history cursor.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ElectricitySnapshot'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '404':
          $ref: '#/components/responses/NotFound'
    post:
      tags: [Electricity]
      operationId: appendElectricityStatus
      summary: Append a status change
      description: Append-only. Clients should avoid posting a status identical to the current one.
      parameters:
        - $ref: '#/components/parameters/ApartmentId'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/ElectricityInput'
      responses:
        '201':
          description: Status appended.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ElectricityStatus'
        '400':
          $ref: '#/components/responses/ValidationError'
        '401':
          $ref: '#/components/responses/Unauthorized'
        '403':
          $ref: '#/components/responses/Forbidden'
        '404':
          $ref: '#/components/responses/NotFound'

components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT

  parameters:
    ApartmentId:
      name: apartmentId
      in: path
      required: true
      schema:
        type: string
    TaskId:
      name: taskId
      in: path
      required: true
      schema:
        type: string
    ExpenseId:
      name: expenseId
      in: path
      required: true
      schema:
        type: string
    UserId:
      name: userId
      in: path
      required: true
      schema:
        type: string
    Limit:
      name: limit
      in: query
      required: false
      schema:
        type: integer
        minimum: 1
        maximum: 100
        default: 20
    Cursor:
      name: cursor
      in: query
      required: false
      schema:
        type: string

  responses:
    ValidationError:
      description: Request failed validation.
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/Error'
          example:
            error:
              code: VALIDATION_ERROR
              message: Invalid request data
              details: []
    Unauthorized:
      description: Missing, malformed, or expired access token.
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/Error'
          example:
            error:
              code: UNAUTHORIZED
              message: Authentication required
    Forbidden:
      description: The caller's apartment role is insufficient.
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/Error'
          example:
            error:
              code: FORBIDDEN
              message: You do not have permission to do that
    NotFound:
      description: Missing resource, or the caller is not a member of its apartment.
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/Error'
          example:
            error:
              code: NOT_FOUND
              message: Resource not found
    LastAdmin:
      description: The action would leave the apartment without an admin.
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/Error'
          example:
            error:
              code: LAST_ADMIN
              message: An apartment must keep at least one admin
    RateLimited:
      description: Too many requests; honor the Retry-After header.
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/Error'
          example:
            error:
              code: RATE_LIMITED
              message: Too many attempts, try again later

  schemas:
    Error:
      type: object
      required: [error]
      properties:
        error:
          type: object
          required: [code, message]
          properties:
            code:
              type: string
              example: VALIDATION_ERROR
            message:
              type: string
              example: Invalid request data
            details:
              type: array
              items: {}

    Health:
      type: object
      required: [status, service, timestamp, uptime]
      properties:
        status:
          type: string
          example: ok
        service:
          type: string
          example: eainsu-api
        timestamp:
          type: string
          format: date-time
        uptime:
          type: integer
          minimum: 0
          description: Process uptime in seconds.

    Role:
      type: string
      enum: [admin, member, guest]

    User:
      type: object
      required: [id, email, displayName, locale, createdAt, updatedAt]
      properties:
        id:
          type: string
        email:
          type: string
          format: email
        displayName:
          type: string
        locale:
          type: string
          enum: [en, my]
        createdAt:
          type: string
          format: date-time
        updatedAt:
          type: string
          format: date-time

    UserSummary:
      type: object
      required: [id, displayName]
      properties:
        id:
          type: string
        displayName:
          type: string

    RegisterInput:
      type: object
      additionalProperties: false
      required: [email, password, displayName]
      properties:
        email:
          type: string
          format: email
          maxLength: 255
        password:
          type: string
          minLength: 8
          maxLength: 128
        displayName:
          type: string
          minLength: 1
          maxLength: 100
        locale:
          type: string
          enum: [en, my]
          default: en

    LoginInput:
      type: object
      additionalProperties: false
      required: [email, password]
      properties:
        email:
          type: string
          format: email
        password:
          type: string
          minLength: 8
          maxLength: 128

    RefreshInput:
      type: object
      additionalProperties: false
      required: [refreshToken]
      properties:
        refreshToken:
          type: string
          minLength: 1

    TokenPair:
      type: object
      required: [accessToken, refreshToken, expiresIn]
      properties:
        accessToken:
          type: string
        refreshToken:
          type: string
          description: Store in SecureStore; never log it.
        expiresIn:
          type: integer
          description: Access-token lifetime in seconds.
          example: 900

    AuthSession:
      allOf:
        - $ref: '#/components/schemas/TokenPair'
        - type: object
          required: [user]
          properties:
            user:
              $ref: '#/components/schemas/User'

    MeResponse:
      type: object
      required: [user, memberships]
      properties:
        user:
          $ref: '#/components/schemas/User'
        memberships:
          type: array
          items:
            $ref: '#/components/schemas/Membership'

    Apartment:
      type: object
      required: [id, name, inviteCode, createdAt, updatedAt]
      properties:
        id:
          type: string
        name:
          type: string
        address:
          type: [string, 'null']
        inviteCode:
          type: string
          description: Visible to all members; only admins can rotate it.
        createdAt:
          type: string
          format: date-time
        updatedAt:
          type: string
          format: date-time

    ApartmentInput:
      type: object
      additionalProperties: false
      required: [name]
      properties:
        name:
          type: string
          minLength: 1
          maxLength: 120
        address:
          type: [string, 'null']
          maxLength: 255

    ApartmentList:
      type: object
      required: [items]
      properties:
        items:
          type: array
          items:
            $ref: '#/components/schemas/Apartment'

    Membership:
      type: object
      required: [apartment, role, joinedAt]
      properties:
        apartment:
          $ref: '#/components/schemas/Apartment'
        role:
          $ref: '#/components/schemas/Role'
        joinedAt:
          type: string
          format: date-time

    JoinInput:
      type: object
      additionalProperties: false
      required: [inviteCode]
      properties:
        inviteCode:
          type: string
          minLength: 8
          maxLength: 8
          description: Case-insensitive.

    InviteCode:
      type: object
      required: [inviteCode]
      properties:
        inviteCode:
          type: string
          example: 7KQ4M2XP

    Member:
      type: object
      required: [id, role, joinedAt, user]
      properties:
        id:
          type: string
          description: Membership ID, not the user ID.
        role:
          $ref: '#/components/schemas/Role'
        joinedAt:
          type: string
          format: date-time
        user:
          $ref: '#/components/schemas/UserSummary'

    MemberList:
      type: object
      required: [items]
      properties:
        items:
          type: array
          items:
            $ref: '#/components/schemas/Member'

    MemberRoleInput:
      type: object
      additionalProperties: false
      required: [role]
      properties:
        role:
          $ref: '#/components/schemas/Role'

    TaskStatus:
      type: string
      enum: [pending, completed]

    Task:
      type: object
      required:
        [id, apartmentId, title, status, createdBy, createdAt, updatedAt]
      properties:
        id:
          type: string
        apartmentId:
          type: string
        title:
          type: string
        description:
          type: [string, 'null']
        status:
          $ref: '#/components/schemas/TaskStatus'
        dueAt:
          type: [string, 'null']
          format: date-time
        completedAt:
          type: [string, 'null']
          format: date-time
        assignedTo:
          anyOf:
            - $ref: '#/components/schemas/UserSummary'
            - type: 'null'
        createdBy:
          $ref: '#/components/schemas/UserSummary'
        createdAt:
          type: string
          format: date-time
        updatedAt:
          type: string
          format: date-time

    TaskInput:
      type: object
      additionalProperties: false
      required: [title]
      properties:
        title:
          type: string
          minLength: 1
          maxLength: 160
        description:
          type: [string, 'null']
          maxLength: 2000
        assignedToId:
          type: [string, 'null']
        dueAt:
          type: [string, 'null']
          format: date-time

    TaskUpdate:
      type: object
      additionalProperties: false
      minProperties: 1
      properties:
        title:
          type: string
          minLength: 1
          maxLength: 160
        description:
          type: [string, 'null']
          maxLength: 2000
        assignedToId:
          type: [string, 'null']
        dueAt:
          type: [string, 'null']
          format: date-time
        status:
          $ref: '#/components/schemas/TaskStatus'

    TaskList:
      type: object
      required: [items]
      properties:
        items:
          type: array
          items:
            $ref: '#/components/schemas/Task'

    ExpenseCategory:
      type: string
      enum: [electricity, water, internet, rent, other]

    ExpenseShareInput:
      type: object
      additionalProperties: false
      required: [userId, amountMmk]
      properties:
        userId:
          type: string
        amountMmk:
          type: integer
          format: int64
          minimum: 1

    EqualSplit:
      type: object
      additionalProperties: false
      required: [mode, memberIds]
      properties:
        mode:
          type: string
          enum: [equal]
        memberIds:
          type: array
          minItems: 1
          maxItems: 100
          uniqueItems: true
          items:
            type: string

    CustomSplit:
      type: object
      additionalProperties: false
      required: [mode, shares]
      properties:
        mode:
          type: string
          enum: [custom]
        shares:
          type: array
          minItems: 1
          maxItems: 100
          items:
            $ref: '#/components/schemas/ExpenseShareInput'

    SplitInput:
      oneOf:
        - $ref: '#/components/schemas/EqualSplit'
        - $ref: '#/components/schemas/CustomSplit'
      discriminator:
        propertyName: mode
        mapping:
          equal: '#/components/schemas/EqualSplit'
          custom: '#/components/schemas/CustomSplit'

    ExpenseInput:
      type: object
      additionalProperties: false
      required: [title, category, amountMmk, paidById, spentAt, split]
      properties:
        title:
          type: string
          minLength: 1
          maxLength: 160
        category:
          $ref: '#/components/schemas/ExpenseCategory'
        amountMmk:
          type: integer
          format: int64
          minimum: 1
        paidById:
          type: string
        spentAt:
          type: string
          format: date-time
        note:
          type: [string, 'null']
          maxLength: 500
        split:
          $ref: '#/components/schemas/SplitInput'

    ExpenseShare:
      type: object
      required: [userId, displayName, amountMmk]
      properties:
        userId:
          type: string
        displayName:
          type: string
        amountMmk:
          type: integer
          format: int64
          minimum: 1

    Expense:
      type: object
      required:
        [id, apartmentId, title, category, amountMmk, paidBy, shares, spentAt, createdAt, updatedAt]
      properties:
        id:
          type: string
        apartmentId:
          type: string
        title:
          type: string
        category:
          $ref: '#/components/schemas/ExpenseCategory'
        amountMmk:
          type: integer
          format: int64
        paidBy:
          $ref: '#/components/schemas/UserSummary'
        createdBy:
          $ref: '#/components/schemas/UserSummary'
        spentAt:
          type: string
          format: date-time
        note:
          type: [string, 'null']
        shares:
          type: array
          items:
            $ref: '#/components/schemas/ExpenseShare'
        createdAt:
          type: string
          format: date-time
        updatedAt:
          type: string
          format: date-time

    ExpensePage:
      type: object
      required: [items, nextCursor]
      properties:
        items:
          type: array
          items:
            $ref: '#/components/schemas/Expense'
        nextCursor:
          type: [string, 'null']

    Balance:
      type: object
      required: [userId, displayName, paidMmk, owedMmk, balanceMmk]
      properties:
        userId:
          type: string
        displayName:
          type: string
        paidMmk:
          type: integer
          format: int64
        owedMmk:
          type: integer
          format: int64
        balanceMmk:
          type: integer
          format: int64
          description: paidMmk - owedMmk; positive means the member is owed money.

    BalanceList:
      type: object
      required: [items]
      properties:
        items:
          type: array
          items:
            $ref: '#/components/schemas/Balance'

    ElectricityStatus:
      type: object
      required: [id, apartmentId, status, changedBy, changedAt]
      properties:
        id:
          type: string
        apartmentId:
          type: string
        status:
          type: string
          enum: [online, offline]
        note:
          type: [string, 'null']
        changedBy:
          $ref: '#/components/schemas/UserSummary'
        changedAt:
          type: string
          format: date-time

    ElectricityInput:
      type: object
      additionalProperties: false
      required: [status]
      properties:
        status:
          type: string
          enum: [online, offline]
        note:
          type: [string, 'null']
          maxLength: 500

    ElectricitySnapshot:
      type: object
      required: [current, items, nextCursor]
      properties:
        current:
          anyOf:
            - $ref: '#/components/schemas/ElectricityStatus'
            - type: 'null'
        items:
          type: array
          items:
            $ref: '#/components/schemas/ElectricityStatus'
        nextCursor:
          type: [string, 'null']
```
