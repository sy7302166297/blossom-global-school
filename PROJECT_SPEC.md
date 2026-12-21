# The Blossoms Global School — Management Application Specification

> **Document Version:** 1.0  
> **Status:** Active (Phase 1 — Foundation & UI Shell)  
> **Scope:** Full 23-Point Product, Architecture, Security, and Delivery Specification

---

## 1. Project Overview & Vision

**The Blossoms Global School Management App** is a modern, responsive, bilingual (English / Hindi), Progressive Web Application (PWA) designed to unify academic, administrative, financial, and communication workflows for a K–12 global school.

### Primary Goals
- Provide a single, clean, reliable portal for administrators, teachers, and students.
- Ensure strict tenant/role data isolation through PostgreSQL Row-Level Security (RLS).
- Deliver fast mobile-first usability with installable PWA support for daily attendance, homework, notices, and fee tracking.
- Maintain a scalable, modular React + TypeScript codebase structured for phased incremental delivery.

---

## 2. Core Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | React + TypeScript | Component-based UI with strict static typing |
| **Build Tool** | Vite | Fast dev server, HMR, and optimized production builds |
| **Styling & Design** | Tailwind CSS | Utility-first design system with custom school tokens |
| **Icons** | Lucide React (`lucide-react`) | Consistent, crisp vector iconography |
| **Data Visualization** | Recharts (`recharts`) | Responsive charts for attendance, fees, and academics |
| **Routing** | React Router (`react-router-dom`) | Client-side routing and role-protected route shells |
| **Forms & Validation** | React Hook Form + Zod (`react-hook-form`, `zod`, `@hookform/resolvers`) | Type-safe form state and schema validation |
| **Backend & Database** | Supabase (`@supabase/supabase-js`) + PostgreSQL | Auth, relational database, storage, and real-time updates |
| **Access Control** | PostgreSQL Row-Level Security (RLS) | Database-enforced per-role and per-record security |
| **PWA** | `vite-plugin-pwa` | Web App Manifest, service worker, installability, caching |
| **Internationalization** | Built-in i18n context (`src/i18n`) | English (`en`) and Hindi (`hi`) language switcher |

---

## 3. User Roles & RBAC Matrix (4 Roles)

The system supports **four distinct roles** with least-privilege permissions enforced in both the UI and database RLS policies (no separate Parent login or Parent Portal; parent/guardian contact details are stored inside student profiles for school records):

1. **Super Admin (`super_admin`)**
   - Full platform control across all modules, campuses/settings, system configs, role assignments, backups, and security audit logs.
2. **School Admin (`school_admin`)**
   - Day-to-day school operations: admissions, student/staff records, classes/sections, timetables, fees, exams, announcements, and reports.
3. **Teacher (`teacher`)**
   - Assigned classes and subjects only: daily attendance marking, homework/assignments, marks entry, lesson resources, class notices, and personal leave/schedule.
4. **Student (`student`)**
   - Personal academic profile, timetable, attendance history, assignments (with submission capability), exam results, fee summary, notices, and library status.

| Module | Super Admin | School Admin | Teacher | Student |
| :--- | :---: | :---: | :---: | :---: |
| System Settings & Audit Logs | Full | View | — | — |
| User & Role Management | Full | Staff / Students | — | — |
| Academic Structure | Full | Full | View | View |
| Student Records (SIS) | Full | Full | Assigned Classes | Self |
| Staff & HR | Full | Full | Self | — |
| Attendance | Full | Full | Mark Assigned | Self (View) |
| Timetable | Full | Full | Own + Class | Class |
| Assignments & Materials | Full | View/Moderate | Manage Assigned | Submit/View |
| Exams & Grades | Full | Full | Enter Assigned | Self (View) |
| Fees & Billing | Full | Full | — | View Summary |
| Announcements & Calendar | Full | Full | Post to Class | View |

---

## 4. Authentication, Session Management & Security

- **Authentication:** Supabase Auth (Email/Password, with optional Magic Link / OTP readiness in later phases).
- **Session Handling:** Persistent, auto-refreshing sessions with clean logout and timeout handling.
- **Role Resolution:** User role stored securely in PostgreSQL (`user_profiles` / `user_roles`) and verified server-side by RLS functions — never trusted solely from client state.
- **Input Validation:** Zod schemas validate all forms client-side before submission; PostgreSQL constraints validate server-side.
- **Security Hygiene:**
  - Environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) stored in `.env.local` (never committed).
  - Never expose Supabase `service_role` key in client code.
  - Sanitize rendered text and enforce secure file type/size limits for uploads.
  - Audit sensitive mutations (role changes, fee edits, marks updates, deletions).

---

## 5. Multi-Language Support (English / Hindi)

- Supported locales:
  - **English (`en`)** — Default locale
  - **Hindi (`hi`)** — Full Devanagari UI translation across navigation, forms, statuses, labels, and core messages
- **Language Switcher:** Accessible from the top navbar and Login page.
- **Persistence:** Selected locale stored in `localStorage` and synced to user profile once authenticated.
- **Typography:** Load clean Latin (`Inter` / system sans) and Devanagari (`Noto Sans Devanagari` fallback) rendering support so Hindi text remains sharp and aligned.

---

## 6. Design System & UI/UX Guidelines

- **Color Palette:**
  - **Background:** Crisp White (`#FFFFFF`) and subtle cool surface tint (`#F8FAFC` / `#F1F5F9`) for app canvas separation.
  - **Primary:** Deep Navy Blue (`#0F2942` / `#133457` / `#1E3A5F`) representing trust, academic excellence, and authority.
  - **Accent:** Light Blue (`#38BDF8` / `#0EA5E9` / `#E0F2FE` / `#DBEAFE`) for active states, highlights, focus rings, badges, and interactive cues.
  - **Semantic Status Colors:** Emerald (Present / Paid), Amber (Late / Pending), Rose (Absent / Overdue), Slate (Neutral / Inactive).
- **Shape & Elevation:** Rounded cards (`rounded-2xl` for primary panels, `rounded-xl` for controls), crisp 1px subtle borders (`border-slate-200`), and soft ambient shadows.
- **Accessibility:** WCAG AA contrast ratios, visible keyboard focus rings, semantic HTML landmarks, `aria-label` attributes on icon-only controls, and generous mobile tap targets (min `44px`).
- **States:** Every data screen will include purposeful loading skeletons, empty states, and clear error feedback.

---

## 7. Application Layout & Navigation Architecture

- **Desktop Shell:**
  - Fixed/collapsible left **Sidebar** with school branding, role-filtered navigation items, and active highlight indicator.
  - Sticky **Top Navbar** featuring page title/breadcrumb, quick search trigger, English/Hindi language toggle, notification bell indicator, and user **Profile Menu** (account, settings, sign out).
- **Mobile & Tablet Shell:**
  - Responsive **Slide-over Navigation Drawer** toggled from the top navbar.
  - Fixed **Bottom Navigation Bar** providing quick thumb access to the 4–5 highest-frequency sections.
- **Public Shell:**
  - Dedicated split-panel **Login Page** showcasing The Blossoms Global School identity, role-ready email/password sign-in form, remember-me toggle, password visibility switch, forgot-password placeholder, and language switcher.

---

## 8. Dashboard & Analytics Module

Role-tailored overview dashboards powered by **Recharts**:
- **KPI Stat Cards:** Total students, active teachers, daily attendance %, fee collection status, upcoming exams/events.
- **Charts:**
  - Monthly/weekly attendance trend (Area/Line chart).
  - Fee collection vs. pending dues (Bar chart).
  - Class-wise enrollment & gender/section distribution (Bar/Pie chart).
  - Academic performance trend across terms (Line/Radar chart).
- **Quick Actions & Feeds:** Recent announcements, upcoming holidays/events, and pending tasks.

---

## 9. Academic Structure & Session Management

- Academic Years / Sessions (e.g., `2026–2027`) with single active session flag.
- Terms / Semesters (Term 1, Mid-Term, Term 2, Final).
- Classes / Grades (Nursery through Grade 12) and Sections (`A`, `B`, `C`, etc.).
- Subjects (Core, Elective, Co-curricular) mapped to classes and teachers.
- Classrooms / Labs metadata and Grading Scale definitions (marks ranges, letter grades, grade points).

---

## 10. Student Information System (SIS)

- New admission workflow and unique Admission / Roll Number generation.
- Comprehensive student profiles (demographics, contact, medical/emergency notes, blood group, address, previous school).
- Parent/guardian contact details (father/mother/guardian names, phone numbers, email, emergency contact) stored directly inside the Student profile for school records — no separate parent login or mapping table required.
- Document vault (birth certificate, transfer certificate, photo, ID proofs) via Supabase Storage.
- Annual promotion, section transfer, alumni/withdrawal status, and printable Student ID card templates.

---

## 11. Staff & HR Management

- Teacher and non-teaching staff directory with departments, designations, qualifications, and joining dates.
- Class teacher and subject-teacher mapping matrix.
- Staff attendance tracking and leave management workflow (apply, approve/reject, balance).
- Basic salary/payroll structure overview and payslip metadata (future phase).

---

## 12. Attendance Management

- Fast daily class-section attendance marking grid with statuses: `Present`, `Absent`, `Late`, `Excused`, `Half-Day`.
- One-click bulk "Mark All Present" and exception toggling.
- Optional subject-wise attendance for senior grades.
- Staff daily attendance register.
- Automated low-attendance threshold flags and monthly attendance percentage summaries for students and admins.

---

## 13. Timetable & Scheduling

- Period/bell schedule definitions (start/end time, breaks, assemblies).
- Weekly class-section timetable builder and teacher timetable view.
- Room assignment and automatic conflict detection (preventing double-booking a teacher or room).
- Substitution management when a teacher is on leave.

---

## 14. Homework, Assignments & Study Materials

- Teachers post assignments with title, subject, instructions, due date, max marks, and file attachments.
- Students view pending/submitted/graded assignments and submit responses or files.
- Teachers grade submissions and provide feedback notes.
- Shared Study Materials repository (PDFs, slides, reference links) organized by class, subject, and chapter.

---

## 15. Examinations, Grading & Report Cards

- Exam schedules and room/invigilator allocation.
- Secure marks entry grid with validation against maximum marks and absent flags.
- Automatic total, percentage, grade, rank/percentile, and remark calculation.
- Printable, branded Report Cards (English/Hindi ready) with attendance summary and teacher/principal signatures.
- Subject-wise and student-wise progress analytics.

---

## 16. Fees, Billing & Payments

- Fee categories (Tuition, Transport, Lab, Library, Annual, Sports) and class-wise fee structures.
- Scheduled invoice generation (monthly/quarterly/annual) with due dates and late fee rules.
- Scholarships, sibling discounts, and concession approvals.
- Payment recording (Cash, Bank Transfer, UPI, Cheque, Card) with auto-numbered downloadable receipts.
- Pending dues dashboard, defaulter reports, and future online payment gateway webhook readiness (e.g., Razorpay/Stripe).

---

## 17. Communication, Announcements & Notifications

- School-wide, role-targeted, or class-specific announcements and circulars with attachments.
- In-app notification center with unread counts and mark-as-read actions.
- Structured student remark / feedback log for teachers and admins.
- Integration-ready event hooks for SMS, Email, and WhatsApp notifications.

---

## 18. Events, Calendar & Holidays

- Interactive school calendar listing academic terms, holidays, exams, PTMs, sports days, and cultural events.
- Color-coded event categories and role-based visibility.
- Upcoming events widget on dashboards and optional reminder notifications.

---

## 19. Transport, Hostel & Library Modules (Modular)

- **Transport:** Vehicles, drivers, conductors, bus routes, stops, timings, and student route assignments.
- **Library:** Book catalog (ISBN, title, author, category, copies), issue/return tracking, due dates, and overdue fine calculation.
- **Hostel (Optional):** Buildings, rooms, beds, wardens, student allocations, and mess notes.

---

## 20. Reports, Exports & Audit Logs

- Filterable reports for Admissions, Student Strength, Attendance Registers, Exam Results, Fee Collection, and Pending Dues.
- Clean **CSV export** and **Print / PDF-ready** report layouts.
- System **Audit Logs** recording actor, role, action, target table/record, timestamp, and metadata for critical changes.

---

## 21. Progressive Web App (PWA) & Offline Capabilities

- Configured via `vite-plugin-pwa` with Web App Manifest (`name`, `short_name`, `theme_color`, `background_color`, `display: standalone`, icons).
- Service worker precaches core shell assets for instant repeat loads and offline fallback rendering.
- Mobile-friendly install prompt readiness ("Add to Home Screen").
- Runtime caching strategy carefully scoped to static assets only (never blindly caching private authenticated API responses).

---

## 22. Database Architecture & Supabase RLS Strategy

- **Core Tables (to be created starting Phase 2):**
  - `schools`, `academic_years`, `terms`
  - `profiles` (linked to `auth.users`), `roles`
  - `classes`, `sections`, `subjects`, `class_subjects`
  - `students` (includes parent/guardian name & contact columns), `staff`
  - `attendance_records`, `staff_attendance`, `leave_requests`
  - `timetables`, `assignments`, `assignment_submissions`, `study_materials`
  - `exams`, `exam_subjects`, `exam_results`, `grading_scales`
  - `fee_categories`, `fee_structures`, `fee_invoices`, `fee_payments`
  - `announcements`, `notifications`, `events`, `audit_logs`
  - Optional: `transport_routes`, `transport_assignments`, `library_books`, `library_loans`
- **RLS Principles:**
  - Every table has `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` enabled by default.
  - Reusable PostgreSQL helper functions (e.g., `get_my_role()`, `is_admin()`, `is_teacher_of_class()`, `is_own_student_record()`).
  - Deny-by-default posture: no broad anonymous read/write access on school records.
  - Explicit Supabase Storage bucket policies matching table RLS rules.

---

## 23. 12-Phase Development Workflow & Quality Standards

Development proceeds strictly one phase at a time with explicit review and approval after each phase:

| Phase | Title | Core Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | **Foundation, Design System & UI Shell** | `PROJECT_SPEC.md`, Vite + React + TS + Tailwind scaffold, dependencies installed, folder structure, design tokens, responsive layout shell (sidebar, top navbar, mobile drawer/bottom nav, profile menu, EN/HI toggle placeholder), Login UI, PWA manifest config, clean `npm run build`. |
| **Phase 2** | **Supabase Setup, Database Schema & RLS** | Supabase client config, core SQL migrations, enums/indexes, RLS helper functions, strict RLS policies, seed script (test-only), and typed DB interfaces. |
| **Phase 3** | **Authentication, RBAC & Protected Routes** | Login/logout integration with Supabase Auth, role resolution, `ProtectedRoute` guards, forgot/reset password flow, profile loading, session persistence. |
| **Phase 4** | **Full i18n (English / Hindi) & Role Dashboards** | Complete EN/HI dictionary, persisted switcher, role-specific KPI cards and Recharts analytics dashboards (live/aggregated data). |
| **Phase 5** | **Academic Structure & School Settings** | Academic years, terms, classes, sections, subjects, classrooms, grading scales, and school profile settings CRUD. |
| **Phase 6** | **Student Information System (SIS)** | Admissions, student directory, profiles (including parent/guardian contact fields), document uploads, bulk promotion, ID card print view. |
| **Phase 7** | **Staff, HR & Class Assignments** | Staff directory, departments, class-teacher/subject mappings, staff attendance, leave request & approval flow. |
| **Phase 8** | **Attendance & Timetable Modules** | Daily student attendance grid (bulk mark + history), low-attendance alerts, timetable builder, conflict checks, teacher/student schedule views. |
| **Phase 9** | **Homework, Assignments & Study Materials** | Assignment creation/attachments, student submissions, grading feedback, study material library by class/subject. |
| **Phase 10** | **Examinations, Grading & Report Cards** | Exam schedules, marks entry with validation, automatic grading, printable bilingual report cards, performance charts. |
| **Phase 11** | **Fees, Billing, Notices & Calendar** | Fee structures, invoices, discounts, payment recording, downloadable receipts, announcements, in-app notifications, school calendar/events. |
| **Phase 12** | **Optional Modules, Reports, Audit & Launch Polish** | Transport/Library basics, CSV/PDF report exports, audit log viewer, full PWA offline polish, accessibility/performance audit, deployment checklist. |

### Phase Exit Gate
Before moving to the next phase:
1. All phase deliverables are implemented cleanly with TypeScript strictness.
2. `npm run build` succeeds with zero errors.
3. Summary of changes and file list are reviewed and explicitly approved by the project owner.
