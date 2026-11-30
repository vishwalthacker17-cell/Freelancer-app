# In-app notification centre

Scope: Prompt 20. Implemented and tested locally (database harness, Node tests, mock backend in the browser). Not run against a hosted Supabase project. **In-app only: no push or e-mail provider is configured or wired up, and the app says so.**

## 1. How notifications are created

Only trusted database code creates them: reviewed functions and triggers call the internal `notify()` helper (not executable by clients), the matching-job fan-out and the reminder function insert directly. **A client never supplies a recipient**: users cannot insert notifications, and every recipient is derived from the event (the applicant, the job's owning company, the project's other party, the assignee).

| Event | Recipient | Category |
|---|---|---|
| New job published in an Interested field | matching freelancers (capped at 500 per job) | New job matches |
| Application viewed / shortlisted / rejected / hired; job details revised | the applicant only | Application updates |
| New application on a company-owned job | the owning company only | New applications |
| Application deadline within 48 hours | the owning company only | Deadline reminders |
| Task assigned; task due date changed | the assignee (when someone else made the change) | Tasks |
| Task due today or tomorrow; task overdue | the assignee | Deadline reminders |
| Project message or task/deliverable comment | the other party; at most one alert per project per 10 minutes, no message text | Project messages |
| Deliverable submitted | the owning company | Deliverables |
| Changes requested; approved; agreed deliverable changed | the freelancer | Deliverables |
| Milestone status changed | the other party | Milestones |
| Project completed or cancelled | the freelancer | Project status |

**Idempotency.** Each notification has a dedupe key and `(recipient, dedupe key)` is unique; creating one again is silently absorbed. Examples: `app_status:<application>:<status>`, `new_application:<application>`, `deadline:<job>:<date>`, `task_overdue:<task>:<due date>`, `project_message:<project>:<recipient>:<10-minute window>`.

**Preferences.** Every category defaults to on. A trigger on the notifications table drops an insert when the recipient switched that category off, so **every** creation path honours it (including the direct fan-outs). Preferences are validated by the database (known categories, boolean values only). Users change them through `set_notification_preference`; the screen shows only the categories that can apply to the role.

## 2. Reading, read state and privacy

- Each notification has a recipient, type, title, short body, entity reference, route, creation time and read time. Titles and bodies are short and carry no PAN, CV content, phone number, e-mail address, file name or link (a database test scans every notification for URLs, e-mail addresses, long numbers and tokens). The 10-minute message alert has fixed text.
- **Own rows only.** The table policy restricts reads to the recipient **and** to things the recipient may still access (`notification_accessible`: project, task, milestone, deliverable, application or job). `list_my_notifications` returns an item about something the user can no longer open (for example a project they are not in) as a neutral **"Update no longer available"** placeholder with no route and no entity type; the original text never leaves the database. Another user's notifications cannot be read, listed or marked read.
- **Read state.** `mark_notification_read` (own rows, idempotent, keeps the first read time) and `mark_all_notifications_read` (returns how many changed, touches only the caller's rows). The unread count is returned with each page and by `unread_notification_count` for the top-bar badge.
- **Opening one** marks it read, then goes to the stored route only if it is an in-app path for the viewer's role (`/freelancer/...` or `/company/...` for the role, or `/projects/...`); other routes are shown but not opened. The destination screen enforces its own access, so a stale link ends at a not-found/permission screen, never at content.

## 3. Screens

`/freelancer/accounts/notifications` and `/company/notifications` (one shared component): All and Unread tabs, unread count, **Mark all as read**, per-item **Open** and **Mark as read**, a "New" marker that is text (not only colour), **Load older notifications**, empty, loading, error with retry and an offline banner, a 30-second refresh while open, and **Notification settings** with an on/off switch per category and the notice that notifications appear in the app only. A **Notifications (n)** button with the unread count sits in the top bar for both roles.

## 4. Reminders and scheduling (honest status)

`process_notification_reminders()` creates the three reminder kinds above. **Nothing runs it automatically.** It is not callable by app users; it needs a scheduler. Task reminders therefore exist only once the backend owner enables scheduling, for example with pg_cron on the hosted project (do not run this without the backend owner's approval):

```sql
select cron.schedule('notification-reminders', '15 * * * *', 'select public.process_notification_reminders()');
```

It is safe to run every hour: each reminder is created once per item and date, only for open projects and open jobs, and only for people who have not switched Deadline reminders off.

## 5. Push and e-mail

Not implemented. If added later, each channel needs a named provider, server-side credentials, an explicit per-user opt-in (and legal review where required), the same category switches, and previews that follow the same content rules. The screen states that nothing is sent outside the app.

## 6. Tests

| Where | What |
|---|---|
| pgTAP 20 (harness: 48 + 1016) | application status change notifies exactly one person (the applicant); a new application exactly one (the owning company); deadline reminders only to the owning companies of the two jobs closing within 48 hours, none to freelancers or for far-away jobs, idempotent on rerun; task due-soon and overdue reminders to the assignee only, once; users and anonymous callers cannot run the reminder function; every project/task/milestone/deliverable notification went to a participant; categories default on, switching off stops creation (tasks, reminders) and switching on resumes; invalid category and non-boolean values refused; read state persists, repeat is harmless, mark all counts and affects only the caller; another user's notifications cannot be queried, listed, marked or updated; an inaccessible notification is hidden directly and replaced by a placeholder in the list (no secret text); no URLs, e-mail addresses, long numbers or tokens in any notification; clients cannot create notifications or call `notify` |
| `npm run test:lib` (114) | page parsing, placeholders carry no route, route safety per role, merge order, preferences and role categories, no client-side creation or provider code |
| Browser (mock) | badge count, centre list, open marks read and lands in the project, preference switch suppresses new events while other categories still arrive, mark all as read (other users untouched), 375px layout; mock API: idempotent reminders, collapsed message alerts, outsider sees nothing and cannot mark another user's |

## 7. Not verified / open

- A real Supabase project; the mock mirrors the functions but is not the database.
- Scheduling of reminders (see section 4). Without it no deadline or task reminder is ever created.
- No push, e-mail or SMS. No realtime delivery: the centre and badge refresh every 30 seconds.
- Preferences are per category, not per project or per channel.
