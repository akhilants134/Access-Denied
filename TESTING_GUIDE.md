# Manual Testing Guide

## Before Starting Tests

1. Ensure the app is running: `npm run dev` in both `client/` and `server/`
2. Open two browser tabs (or use Incognito for Account B)
3. Stop any previous instances

## Test Case 1: Unauthorized Event Discovery

### Setup

- **Account A** (alice@example.com): Create event "Private Dinner - No Invites"
- **Account B** (bob@example.com): Log in

### Test in Account B

1. Navigate to Dashboard (event list)
2. **Expected:** Event list is EMPTY (no events shown)
3. **Before fix:** ❌ Would show "Private Dinner" in the list
4. **After fix:** ✅ No events visible

### API Test (DevTools → Network)

- Open DevTools → Network tab
- In Account B, navigate to Dashboard
- Find GET request to `/api/events`
- **Expected:** Response shows empty array `[]`
- **Before fix:** ❌ Would return Alice's event
- **After fix:** ✅ Empty response

---

## Test Case 2: Private Detail Disclosure

### Setup

- Account A event still exists with ID = `[note the ID from earlier test]`

### Test in Account B

1. **Manual API call:** Open DevTools Console, paste:

```javascript
const token = localStorage.getItem("token");
fetch("/api/events/1", {
  headers: { Authorization: "Bearer " + token },
})
  .then((r) => r.json())
  .then((d) => console.log(d));
```

2. **Expected:** Response shows `{ message: 'Forbidden' }` with status 403
3. **Before fix:** ❌ Would return full event details with 200 OK
4. **After fix:** ✅ 403 Forbidden, no data leaked

### UI Navigation Test

1. Try to directly navigate to the event URL: `/events/1`
2. **Expected:** Alert shows "Unauthorized access" and redirects to home
3. **Before fix:** ❌ Event detail page loads with all data
4. **After fix:** ✅ Access denied and redirect

---

## Test Case 3: RSVP Gatekeeping Bypass

### Setup

- Account A event still exists
- Account B is NOT invited

### Test in Account B

1. **Manual RSVP attempt:** Open DevTools Console:

```javascript
const token = localStorage.getItem("token");
fetch("/api/events/1/rsvp", {
  method: "POST",
  headers: { Authorization: "Bearer " + token },
})
  .then((r) => r.json())
  .then((d) => console.log(d));
```

2. **Expected:** Response shows error: "You are not invited to this event" with status 403
3. **Before fix:** ❌ Would return "RSVP successful" with 200 OK
4. **After fix:** ✅ 403 Forbidden

### Duplicate RSVP Test

1. Create a new event with Account A that **DOES invite** Account B
2. Log in as Account B and RSVP from the UI (should succeed)
3. Try to RSVP again using the Console command:

```javascript
const token = localStorage.getItem("token");
fetch("/api/events/[event-id]/rsvp", {
  method: "POST",
  headers: { Authorization: "Bearer " + token },
})
  .then((r) => r.json())
  .then((d) => console.log(d));
```

4. **Expected:** "You have already RSVPed to this event" with status 400
5. **Before fix:** ❌ Would create duplicate RSVP
6. **After fix:** ✅ 400 Bad Request

---

## Test Case 4: Unauthorized Data Deletion

### Setup

- Account A event still exists with ID
- Account B is NOT the creator

### Test in Account B

1. **Manual DELETE attempt:** DevTools Console:

```javascript
const token = localStorage.getItem("token");
fetch("/api/events/1", {
  method: "DELETE",
  headers: { Authorization: "Bearer " + token },
})
  .then((r) => r.json())
  .then((d) => console.log(d));
```

2. **Expected:** Response shows "Only the event creator can delete this event" with status 403
3. **Before fix:** ❌ Event would be deleted with 200 OK
4. **After fix:** ✅ 403 Forbidden, event remains intact

### Verify Event Still Exists

- Switch back to Account A
- List events - event should still be there
- **Expected:** Event visible in Account A's event list
- **Before fix:** ❌ Event would be gone
- **After fix:** ✅ Event still exists

---

## Test Case 5: Misleading UI

### Test 5a: Uninvited User UI

1. Account B visits Account A's event (that doesn't include Bob)
2. Navigate to the event detail page (if not already redirected)
3. **Expected UI:**
   - [ ] NO "RSVP for Event" button visible
   - [ ] NO "Delete" (trash icon) button visible
   - [ ] Only see event details, date, guest list
4. **Before fix:** ❌ Both buttons would be visible
5. **After fix:** ✅ No action buttons shown

### Test 5b: Invited User UI

1. Account A creates event and explicitly invites Account B's email
2. Log in as Account B and view the event
3. **Expected UI:**
   - [ ] "RSVP for Event" button IS visible
   - [ ] NO "Delete" button visible
4. **Before fix:** ❌ Delete button would be visible
5. **After fix:** ✅ Only RSVP button shown

### Test 5c: Creator UI

1. Log back in as Account A
2. View their own event
3. **Expected UI:**
   - [ ] "RSVP for Event" button is HIDDEN (they're not in invitees)
   - [ ] "Delete" button IS visible
4. **Before fix:** ❌ Both buttons visible
5. **After fix:** ✅ Only Delete button shown

---

## Status Code Reference

| Scenario                          | Status Code | Response                                 |
| --------------------------------- | ----------- | ---------------------------------------- |
| List events (not created/invited) | 200         | Empty array `[]`                         |
| View event (not authorized)       | 403         | `{ message: 'Forbidden' }`               |
| RSVP not invited                  | 403         | `{ message: 'You are not invited...' }`  |
| RSVP already RSVPed               | 400         | `{ message: 'Already RSVPed' }`          |
| Delete not owner                  | 403         | `{ message: 'Only creator can delete' }` |
| Create event                      | 201         | Event object with id, title, etc         |
| Successful RSVP                   | 200         | Event object with updated RSVPs          |
| Successful delete                 | 200         | `{ message: 'Event deleted' }`           |

---

## Network Tab Checklist

Open DevTools → Network tab and perform these actions:

### As Account B (Uninvited)

1. Load Dashboard
   - GET /api/events → Status 200, Body: `[]`
2. Try to access event detail
   - GET /api/events/[id] → Status 403, No event data
3. Try to RSVP (via API)
   - POST /api/events/[id]/rsvp → Status 403
4. Try to delete (via API)
   - DELETE /api/events/[id] → Status 403

### As Account A (Creator)

1. Load Dashboard
   - GET /api/events → Status 200, Body: `[{event1}, {event2}, ...]`
2. View their event
   - GET /api/events/[id] → Status 200 with `isCreator: true`, `isInvited: false`
3. RSVP to someone else's event they're invited to
   - POST /api/events/[other-id]/rsvp → Status 200 (if invited)
4. Delete their own event
   - DELETE /api/events/[id] → Status 200

---

## Success Criteria

✅ **All tests pass if:**

- Unauthorized users get 403 on detail/RSVP/delete
- Event list filters correctly by ownership/invitation
- Buttons hide when user lacks permission
- 401 never appears (auth is already verified)
- 404 only appears if event doesn't exist
- Backend checks prevent all attacks regardless of UI manipulation
