# Access Control Fix Summary

## What Was Broken

The Event Manager app had **ZERO authorization checks** after login. Authentication worked (login verified identity), but every API endpoint trusted all authenticated users completely.

## Five Vulnerabilities Fixed

### 1. ✅ Unauthorized Event Discovery (GET /api/events)

**Before:** Returned ALL events to any logged-in user  
**After:** Returns only events the user created or was invited to

```javascript
// Filter by ownership or invitation
const filteredEvents = events.filter(
  (event) =>
    event.creatorId === req.user.id ||
    event.invitedEmails.includes(req.user.email),
);
```

---

### 2. ✅ Private Detail Disclosure (GET /api/events/:id)

**Before:** Any logged-in user could view any event's full details (IDOR vulnerability)  
**After:** Returns 403 Forbidden if user is not creator or invited

```javascript
if (!isCreator && !isInvited) {
  return res.status(403).json({ message: "Forbidden" });
}
```

---

### 3. ✅ RSVP Gatekeeping Bypass (POST /api/events/:id/rsvp)

**Before:** Any user could RSVP to any event, multiple times  
**After:** Checks invitation + prevents duplicate RSVPs

```javascript
// Check invitation
if (!event.invitedEmails.includes(req.user.email)) {
  return res.status(403).json({ message: "You are not invited" });
}
// Check duplicate
if (event.rsvps.includes(req.user.id)) {
  return res.status(400).json({ message: "Already RSVPed" });
}
```

---

### 4. ✅ Unauthorized Deletion (DELETE /api/events/:id)

**Before:** Any logged-in user could DELETE any event (data destruction!)  
**After:** Only event creator can delete

```javascript
if (event.creatorId !== req.user.id) {
  return res.status(403).json({ message: "Only creator can delete" });
}
```

---

### 5. ✅ Misleading UI (EventDetail.jsx)

**Before:** RSVP and Delete buttons visible to all users regardless of permission  
**After:** Buttons conditionally rendered based on actual permissions

```jsx
{
  /* RSVP - only if invited and not already RSVPed */
}
{
  event.isInvited && !hasRSVPed && <RSVPButton />;
}

{
  /* Delete - only if creator */
}
{
  event.isCreator && <DeleteButton />;
}

{
  /* Confirmation - if already RSVPed */
}
{
  event.isInvited && hasRSVPed && <ConfirmationMessage />;
}
```

---

## Files Modified

| File                               | Changes                                                 |
| ---------------------------------- | ------------------------------------------------------- |
| `server/routes/events.js`          | Fixed all 4 backend endpoints with authorization checks |
| `client/src/pages/EventDetail.jsx` | Fixed conditional rendering of action buttons           |

---

## Testing Checklist

Create two accounts and test these scenarios:

### Scenario: Account A creates private event, invites nobody

- [ ] **Account B lists events** → Should NOT see Account A's event
  - Before: ❌ Event visible
  - After: ✅ Empty list

- [ ] **Account B views event by ID** → Should get 403 Forbidden
  - Before: ❌ 200 OK with full data
  - After: ✅ 403 Forbidden

- [ ] **Account B RSVPs to event** → Should get 403 Forbidden
  - Before: ❌ 200 OK, added to guest list
  - After: ✅ 403 Forbidden

- [ ] **Account B deletes event** → Should get 403 Forbidden
  - Before: ❌ 200 OK, event deleted
  - After: ✅ 403 Forbidden

- [ ] **Account B opens UI** → Should see no RSVP or Delete buttons
  - Before: ❌ Both buttons visible
  - After: ✅ No buttons, clean display

### Scenario: Account A creates private event, invites Account B

- [ ] **Account B lists events** → Should see the event
  - ✅ Event appears in list

- [ ] **Account B views event** → Should see full details
  - ✅ 200 OK with event data and `isInvited: true`

- [ ] **Account B RSVPs** → Should succeed (invited + not already RSVPed)
  - ✅ 200 OK, added to guest list

- [ ] **Account B RSVPs again** → Should get 400 Already RSVPed
  - ✅ 400 Bad Request

- [ ] **Account B tries to delete** → Should get 403 Forbidden
  - ✅ 403 Forbidden (not the creator)

- [ ] **Account B sees UI** → Should see RSVP button, no Delete button
  - ✅ RSVP button visible
  - ✅ Delete button hidden

---

## Security Principle Applied: Four-Step Framework

Every protected resource now follows:

| Step        | Implementation                              |
| ----------- | ------------------------------------------- |
| **Detect**  | Check authorization after fetching resource |
| **Respond** | Return 403 if user lacks permission         |
| **Reflect** | Hide UI buttons when user has no permission |
| **Handle**  | Server check works independently of UI      |

---

## Why This Matters

**Authentication ≠ Authorization**

- Authentication: "Who are you?" (JWT proves identity)
- Authorization: "What can you do?" (checks permission per resource)

A valid JWT is proof of identity, NOT proof of permission. The Event Manager now properly implements both.

---

## Commits Applied

```bash
git commit -m "fix: filter event list by invitation/ownership"
git commit -m "fix: add authorization check to event detail endpoint"
git commit -m "fix: enforce invitation and duplicate checks on RSVP"
git commit -m "fix: add ownership verification to event deletion"
git commit -m "feat: conditionally render buttons based on permissions"
```
