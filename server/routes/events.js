import express from "express";
import { events } from "../data/store.js";
import { authMiddleware } from "../middleware/auth.js";

const router = express.Router();

// Middleware to protect all routes
router.use(authMiddleware);

// FIXED: Filter events to only those created by user or user is invited to
router.get("/", (req, res) => {
  const filteredEvents = events.filter(
    (event) =>
      event.creatorId === req.user.id ||
      event.invitedEmails.includes(req.user.email),
  );
  res.json(filteredEvents);
});

router.post("/", (req, res) => {
  const { title, description, date, invitedEmails } = req.body;
  const newEvent = {
    id: Date.now().toString(),
    title,
    description,
    date,
    creatorId: req.user.id,
    invitedEmails: invitedEmails || [],
    rsvps: [],
  };
  events.push(newEvent);
  console.log(
    `Invitations sent for event "${title}" to: ${newEvent.invitedEmails.join(", ")}`,
  );
  res.status(201).json(newEvent);
});

// FIXED: Check authorization before returning event details
router.get("/:id", (req, res) => {
  const event = events.find((e) => e.id === req.params.id);
  if (!event) return res.status(404).json({ message: "Event not found" });

  // DETECT: Check if user is authorized (creator or invited)
  const isCreator = event.creatorId === req.user.id;
  const isInvited = event.invitedEmails.includes(req.user.email);

  // RESPOND: Return 403 if unauthorized
  if (!isCreator && !isInvited) {
    return res.status(403).json({ message: "Forbidden" });
  }

  // Return event with permission flags for frontend
  res.json({
    ...event,
    isCreator,
    isInvited,
  });
});

// FIXED: Check invitation and prevent duplicate RSVPs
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
    return res
      .status(400)
      .json({ message: "You have already RSVPed to this event" });
  }

  event.rsvps.push(req.user.id);
  res.json({ message: "RSVP successful", event });
});

// FIXED: Check ownership before deletion
router.delete("/:id", (req, res) => {
  const index = events.findIndex((e) => e.id === req.params.id);
  if (index === -1) return res.status(404).json({ message: "Event not found" });

  const event = events[index];

  // DETECT: Verify user is the event creator
  if (event.creatorId !== req.user.id) {
    return res
      .status(403)
      .json({ message: "Only the event creator can delete this event" });
  }

  events.splice(index, 1);
  res.json({ message: "Event deleted" });
});

export default router;
