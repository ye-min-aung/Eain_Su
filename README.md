# Eain_Su
This system helps apartment roommates manage their shared life by tracking bills, tasks, and utilities especially tailored for Myanmar lifestyle 


1.	Project Overview

This mobile app helps apartment roommates manage their shared life by tracking bills, tasks, and utilities
— especially tailored for Myanmar lifestyle (e.g., electricity status, bill shared, taks).
Team: Ye Min Aung (Frontend – React Native), Nway Pwint Phyu (Backend - Node.js/Express)

### Household admin web portal

With the API running locally, open [the admin portal](http://localhost:3000/admin/) and sign in with your Eain Su account. You can create a household or manage households where you are an admin. The dashboard shows electricity status, open chores, and outstanding net balances. Admins can search members, change roles, remove members, and replace invite codes.

On Render, open `/admin/` on the service origin after deploying the server commit. The portal uses the same API and database as the mobile app.

### Super-admin web portal

Platform administrators can open `/super-admin/` to search the user and household directories, review account status, and suspend or restore user access with a recorded reason. Access is granted to specific Eain Su user IDs through the server environment. See the [deployment runbook](docs/deployment.md#super-admin-portal) for the migration and setup.


2.	Functional Requirements
Phase 1 – MVP:
-	Apartment Group Creation: Create apartment and invite others.
-	Member Management: Add/remove members.
-	Manual Electricity Status: Set/view electricity status.
-	Task Assignment: Assign duties like cleaning or trash.
-	Bill Tracking: Track bills (electricity, water, internet).


Phase 2 – Smart Features:
-	Task Rotation: Weekly auto-assign.
-	Notifications: Push alerts for tasks, bills.
-	Expense Splitting: Calculate who owes whom.
-	Voting System: Vote on group decisions.
-	Notice Board: Apartment-wide announcements.


Phase 3 – Bonus Features:
-	IoT Electricity Check: Auto status via device.
-	Language Support: English ↔ Myanmar.
-	Roommate Trust Score: Review users.
-	Premium Features: Monetization with extra tools.
-	

3.	Non-Functional Requirements
-	Platform: Mobile (React Native + Expo)
-	Backend: Node.js + Express + TypeScript (REST API)
-	Database: MySQL-compatible TiDB Cloud Starter (Prisma ORM)
-	Hosting: Render (Express API), Cloudinary (images), Firebase (notifications)
-	Authentication: JWT (email + password)
-	Performance: Real-time or near real-time updates

Deployment (free tier, no card):
-	API: Render Free Web Service via `render.yaml` (sleeps after 15 minutes; ephemeral disk)
-	Database: TiDB Cloud Starter
-	Mobile: Android APK via Expo EAS Free
-	Images: Cloudinary Free
-	Push: Firebase Spark/FCM
-	Scheduled jobs: cron-job.org
-	Runbook: docs/deployment.md

Documentation:
-	docs/architecture.md — system design, auth flow, tenancy, and free-tier constraints
-	docs/api.md — Phase 1 REST contract with an OpenAPI 3.1 skeleton
-	docs/erd.md — tables, keys, indexes, and invariants
-	docs/deployment.md — Render, TiDB, EAS, Firebase, Cloudinary, and cron setup


4.	Entity Relationship Overview

Entities and relationships:

Apartment 1---* ApartmentMembers *---1 Users
Apartment 1---* Tasks (assigned_to -> Users)
Apartment 1---* Expenses 1---* ExpenseShares *---1 Users
Apartment 1---* ElectricityStatusHistory
Users 1---* Expenses (paid_by)



5.	Future Ideas / Improvements
-	Upload images of bills
-	Generate monthly PDF reports
-	Apartment chat feature
-	Guest member roles
-	Integration with Myanmar utility APIs (if available)


EainSu — Full Feature List
Core Features (MVP)
-	Create apartment group & manage members
-	Assign & track cleaning, trash, and other tasks
-	Track bills: electricity, water, internet, others
-	Manual toggle of electricity status (online/offline) with history
-	Expense splitting & payment tracking among members


Bonus Features
-	Push notifications & reminders for tasks and bills
-	Group chat or comment section on bills/tasks
-	Voting/poll system for apartment decisions
-	History logs for bills, tasks, electricity status changes
-	Upload images of bills or receipts
-	Generate monthly expense & task reports (PDF or in-app)
-	Role-based access control (admin, member, guest)
-	Language toggle: English / Myanmar
-	Emergency contact or help button
-	Integration with Myanmar payment platforms (KBZ Pay, Wave Money, etc.)


Future Smart Features
-	IoT integration for automatic electricity status
-	Roommate trust/reputation score
-	Premium features for monetization
