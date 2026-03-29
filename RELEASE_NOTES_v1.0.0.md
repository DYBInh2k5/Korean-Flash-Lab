# Korean Flash Lab v1.0.0

## Highlights
- Flashcard deck/card management for Korean vocabulary.
- SRS review with SM-2 (rating 0-5).
- Quiz modes: multiple-choice and typing.
- Korean TTS playback in review/quiz/card list.
- Learning analytics: streak, due cards, quiz history by mode.
- Hardest vocabulary panel with quick review.
- CSV import with drag-drop support, alias-based column mapping, and row-level validation feedback.
- Weekly report export in CSV and JSON, with optional deck filter.
- Local settings for default deck, trend range, and quiz mode.

## Tech Stack
- Backend: Node.js + Express + SQLite (better-sqlite3)
- Frontend: HTML/CSS/Vanilla JS
- Auth: JWT

## Security and Ops Notes
- Use `.env` with strong `JWT_SECRET`.
- `.gitignore` excludes runtime DB files and secrets.
- GitHub Actions CI validates install, syntax, and startup smoke test.
