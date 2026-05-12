# Access Control Vulnerability Investigation & Fixes

## Overview

The Event Manager app implements authentication (login/signup) correctly but has NO authorization checks. Any logged-in user can:

- See all events, including private ones they weren't invited to
- View complete details of any event
- RSVP to events they weren't invited to
- Delete events created by other users

This document traces each vulnerability, explains the broken behavior, and documents the fixes applied.

---

## Checkpoint 1: Unauthorized Event Discovery

### Vulnerability Location

**File:** `server/routes/events.js`  
**Route:** `GET /api/events`

### Broken Behavior

```javascript
router.get("/", (req, res) => {
  res.json(events); // Returns ALL events unconditionally
});
```

**What happens:**

- Any authenticated user receives the complete list of all events in the system
- Private events created by other users and shared with specific people are visible to everyone
- User can enumerate all private gatherings

### Fix Applied

Filter events to only return those where:

- `event.creatorId === req.user.id` (user created it), OR
- `event.invitedEmails.includes(req.user.email)` (user was invited)

```javascript
router.get("/", (req, res) => {
  const filteredEvents = events.filter(
    (event) =>
      event.creatorId === req.user.id ||
      event.invitedEmails.includes(req.user.email),
  );
  res.json(filteredEvents);
});
```

### Test Case

- Create Account A (alice@example.com): Create "Private Dinner - Invite Nobody"
- Create Account B (bob@example.com)
- Log in as Bob, fetch `/api/events`
- **Before fix:** See Alice's dinner listed
- **After fix:** Empty list (Bob created nothing, invited to nothing)

---

## Checkpoint 2: Private Detail Disclosure

### Vulnerability Location

**File:** `server/routes/events.js`  
**Route:** `GET /api/events/:id`

### Broken Behavior

```javascript
router.get("/:id", (req, res) => {
  const event = events.find((e) => e.id === req.params.id);
  if (!event) return res.status(404).json({ message: "Event not found" });

  // NO ACCESS CHECK - data returned directly
  res.json({
    ...event,
    isCreator: event.creatorId === req.user.id,
    isInvited: event.invitedEmails.includes(req.user.email),
  });
});
```

**What happens:**

- Any authenticated user can request `/api/events/1`, `/api/events/2`, etc.
- Sequential IDs allow brute-force enumeration of all private events
- Full event details leak: title, description, date, location, complete guest list

### Fix Applied

**Step 1: Detect** - Check if user is creator OR invited  
**Step 2: Respond** - Return 403 Forbidden if check fails

```javascript
router.get("/:id", (req, res) => {
  const event = events.find((e) => e.id === req.params.id);
  if (!event) return res.status(404).json({ message: "Event not found" });

  // DETECT: Check authorization
  const isCreator = event.creatorId === req.user.id;
  const isInvited = event.invitedEmails.includes(req.user.email);

  // RESPOND: Deny access if unauthorized
  if (!isCreator && !isInvited) {
    return res.status(403).json({ message: "Forbidden" });
  }

  res.json({
    ...event,
    isCreator,
    isInvited,
  });
});
```

### Test Case

- Log in as Alice, create event ID=1 "Private Dinner", invite nobody
- Log in as Bob in incognito
- Attempt Bob: GET `/api/events/1`
- **Before fix:** 200 OK, full event details returned
- **After fix:** 403 Forbidden, no data leaked

---

## Checkpoint 3: RSVP Gatekeeping Bypass

### Vulnerability Location

**File:** `server/routes/events.js`  
**Route:** `POST /api/events/:id/rsvp`

### Broken Behavior

```javascript
router.post("/:id/rsvp", (req, res) => {
  const event = events.find((e) => e.id === req.params.id);
  if (!event) return res.status(404).json({ message: "Event not found" });

  // NO INVITATION CHECK
  // NO DUPLICATE PREVENTION
  event.rsvps.push(req.user.id);
  res.json({ message: "RSVP successful", event });
});
```

**What happens:**

- Any user, invited or not, can POST `/api/events/:id/rsvp`
- User can RSVP multiple times, creating duplicates
- Uninvited users appear on the guest list
- Event host has no control over actual attendees

### Fix Applied

**Step 1: Detect** - Check invitation status AND duplicate RSVP  
**Step 2: Respond** - Return 403 if not invited, 400 if already RSVPed

```javascript
router.post("/:id/rsvp", (req, res) => {
  const event = events.find((e) => e.id === req.params.id);
  if (!event) return res.status(404).json({ message: "Event not found" });

  // DETECT: Verify user is invited
  if (!event.invitedEmails.includes(req.user.email)) {
    return res
      .status(403)
      .json({ message: "You are not invited to this event" });
  }

  // DETECT: Check for duplicate RSVP
  if (event.rsvps.includes(req.user.id)) {
    return res.status(400).json({ message: "You have already RSVPed" });
  }

  event.rsvps.push(req.user.id);
  res.json({ message: "RSVP successful", event });
});
```

### Test Case

- Create Account A: Create event, invite nobody
- Create Account B
- Log in as Bob (not invited)
- Attempt: POST `/api/events/1/rsvp`
- **Before fix:** 200 OK, Bob added to rsvps array
- **After fix:** 403 Forbidden, "You are not invited to this event"

---

## Checkpoint 4: Unauthorized Data Deletion

### Vulnerability Location

**File:** `server/routes/events.js`  
**Route:** `DELETE /api/events/:id`

### Broken Behavior

```javascript
router.delete("/:id", (req, res) => {
  const index = events.findIndex((e) => e.id === req.params.id);
  if (index === -1) return res.status(404).json({ message: "Event not found" });

  // NO OWNERSHIP CHECK
  events.splice(index, 1);
  res.json({ message: "Event deleted" });
});
```

**What happens:**

- Any authenticated user can DELETE any event
- Event data is permanently destroyed
- Owner has no protection against malicious users
- Most dangerous vulnerability: data destruction, not just data leak

### Fix Applied

**Step 1: Detect** - Verify user is the event creator  
**Step 2: Respond** - Return 403 if not the owner

```javascript
router.delete("/:id", (req, res) => {
  const index = events.findIndex((e) => e.id === req.params.id);
  if (index === -1) return res.status(404).json({ message: "Event not found" });

  const event = events[index];

  // DETECT: Verify ownership
  if (event.creatorId !== req.user.id) {
    return res
      .status(403)
      .json({ message: "Only the event creator can delete this event" });
  }

  events.splice(index, 1);
  res.json({ message: "Event deleted" });
});
```

### Test Case

- Create Account A: Create event ID=1
- Create Account B
- Log in as Bob
- Attempt: DELETE `/api/events/1`
- **Before fix:** 200 OK, event deleted
- **After fix:** 403 Forbidden, event remains intact

---

## Checkpoint 5: Misleading UI

### Vulnerability Location

**File:** `client/src/pages/EventDetail.jsx`

### Broken Behavior

The RSVP and Delete buttons are rendered unconditionally to all authenticated users:

```jsx
<button onClick={handleRSVP} className="btn-primary ...">
    <CheckCircle size={24} /> RSVP for Event
</button>

<button onClick={handleDelete} className="btn-danger ...">
    <Trash2 size={24} />
</button>
```

**What happens:**

- Users see an RSVP button even if they weren't invited
- Users see a Delete button even if they didn't create the event
- UI invites action that should be blocked
- When user clicks button, backend check should block it, but confusing UX

**Problem:** Even though backend checks will block the action, users see buttons suggesting they can perform actions they cannot. This violates the principle "UI should reflect actual permissions."

### Fix Applied

**Step 3: Reflect** - Conditionally render buttons based on permission flags

The backend now sends `isCreator` and `isInvited` flags. Conditionally render:

```jsx
{
  /* RSVP Button - only if user is invited AND hasn't RSVPed yet */
}
{
  event.isInvited && !hasRSVPed && (
    <button
      onClick={handleRSVP}
      className="btn-primary w-full md:flex-1 py-4 text-lg font-bold shadow-xl shadow-blue-200"
    >
      <CheckCircle size={24} /> RSVP for Event
    </button>
  );
}

{
  /* Delete Button - only if user is the creator */
}
{
  event.isCreator && (
    <button
      onClick={handleDelete}
      className="btn-danger w-full md:w-auto h-14 md:px-6 shadow-xl shadow-red-200"
    >
      <Trash2 size={24} />
    </button>
  );
}
```

### Test Case

- Create Account A: Create event "Exclusive Dinner"
- Create Account B: Log in (not invited)
- Open event detail page
- **Before fix:** Both RSVP and Delete buttons visible
- **After fix:** No buttons visible, only event details shown

---

## Summary of Fixes Applied

| Vulnerability                | Check Type                  | Status Code | Condition                                         |
| ---------------------------- | --------------------------- | ----------- | ------------------------------------------------- |
| Unauthorized Event Discovery | Filter in GET /events       | N/A         | Only return events user created or was invited to |
| Private Detail Disclosure    | Authorization in GET /:id   | 403         | User must be creator OR invited                   |
| RSVP Gatekeeping Bypass      | Authorization in POST /rsvp | 403         | User must be invited; 400 if already RSVPed       |
| Unauthorized Deletion        | Ownership check in DELETE   | 403         | User must be event creator                        |
| Misleading UI                | Conditional rendering       | N/A         | Buttons hidden when user lacks permission         |

---

## Testing Summary

### Test Scenario: Two Accounts, Private Event

**Setup:**

```
Account A: alice@example.com
Account B: bob@example.com
Event: "Private Birthday Dinner" (created by Alice, invites nobody)
```

**Before Fixes:**

- ❌ Bob lists events → sees Alice's dinner
- ❌ Bob views event details → sees full data
- ❌ Bob RSVPs → succeeds, appears on guest list
- ❌ Bob deletes event → succeeds, event destroyed
- ❌ UI shows RSVP and Delete buttons to Bob

**After Fixes:**

- ✅ Bob lists events → empty list
- ✅ Bob views event by ID → 403 Forbidden
- ✅ Bob attempts RSVP → 403 Forbidden
- ✅ Bob attempts delete → 403 Forbidden
- ✅ UI shows no action buttons to Bob

---

## Protection Principle: Four-Step Framework

Every protected resource must follow:

1. **Detect** — After fetching resource, check authorization
2. **Respond** — Return 403 if unauthorized (server-side is the real gate)
3. **Reflect** — Hide buttons in UI when user lacks permission
4. **Handle** — The server check must work independently of UI

This app now implements all four steps correctly.
