# Changelog

## 1.8.0
- Renamed to **Better Screen time** (app id `com.betterscreentime.tv`).
- PINs are stored as salted PBKDF2-SHA256 and compared in constant time. PINs saved by older versions still work and are upgraded the first time they're entered.
- New PINs default to 6 digits, with a "Use 4 digits instead" option.
- Long settings pages on the TV scroll with the remote.

## 1.7.0
- New **To unlock** setting: Quiz, Quiz or wait, or Wait only, with a 1–10 minute break timer and a full-screen countdown.

## 1.6.0
- Monitoring on/off and schedules (days plus start and end time, overnight ranges allowed), using the TV's own time zone.
- The phone page warns when the TV's service is still running an older version.

## 1.5.0
- Optional *Lose a star* on wrong answers, so random guessing can't unlock the TV.
- Menu snapshots from protected apps only teach profile recognition, not the cartoon model.
- Separate resets for the cartoon model, each app's profiles and self-learned examples.
- Optional self-learning from confident sessions that nobody corrects.

## 1.4.0
- Profile recognition for Netflix and Disney+ from their (unprotected) menus, faster snapshots when an app opens, "Who's watching?" question.

## 1.3.0
- Protected (black) video no longer counts as a decision; menus decide for the whole session. Works on Node 8.

## 1.2.0
- Phone and browser page on the home network, live logs, PIN checked as soon as it's complete.

## 1.0.0
- First version: kids' time tracking, quiz lock, PIN bypass, question library, boot service.
