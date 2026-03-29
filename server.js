const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "change-this-secret-in-production";

const db = new Database(path.join(__dirname, "data", "app.db"));

db.pragma("journal_mode = WAL");

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      streak INTEGER NOT NULL DEFAULT 0,
      last_study_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS decks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deck_id INTEGER NOT NULL,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      example TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      ease_factor REAL NOT NULL DEFAULT 2.5,
      interval_days INTEGER NOT NULL DEFAULT 0,
      repetitions INTEGER NOT NULL DEFAULT 0,
      due_at TEXT NOT NULL,
      review_count INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      last_reviewed_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS review_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      card_id INTEGER NOT NULL,
      rating INTEGER NOT NULL,
      is_correct INTEGER NOT NULL,
      mode TEXT NOT NULL,
      reviewed_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quiz_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      deck_id INTEGER,
      mode TEXT NOT NULL DEFAULT 'mcq',
      score INTEGER NOT NULL,
      total INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE SET NULL
    );
  `);

  try {
    db.exec("ALTER TABLE quiz_results ADD COLUMN mode TEXT NOT NULL DEFAULT 'mcq'");
  } catch (err) {
    // Column already exists in initialized databases.
  }
}

function nowIso() {
  return new Date().toISOString();
}

function addDays(dateIso, days) {
  const dt = new Date(dateIso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString();
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayKey() {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function dayKeyOffset(offset) {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

function csvEscape(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function parseCsvText(csvText) {
  const rows = [];
  let row = [];
  let cell = "";
  let i = 0;
  let inQuotes = false;

  while (i < csvText.length) {
    const ch = csvText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }

    if (ch === ",") {
      row.push(cell.trim());
      cell = "";
      i += 1;
      continue;
    }

    if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      cell = "";
      if (row.some((value) => value.length > 0)) {
        rows.push(row);
      }
      row = [];

      if (ch === "\r" && csvText[i + 1] === "\n") {
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    cell += ch;
    i += 1;
  }

  row.push(cell.trim());
  if (row.some((value) => value.length > 0)) {
    rows.push(row);
  }

  return rows;
}

function normalizeHeader(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function findHeaderIndex(headers, aliases) {
  const set = new Set(aliases.map((a) => normalizeHeader(a)));
  return headers.findIndex((h) => set.has(normalizeHeader(h)));
}

function getWeeklyReportData(userId, days, deckId = null) {
  const startDay = dayKeyOffset(-(days - 1));

  const quizParams = [userId, startDay];
  let quizDeckFilter = "";
  if (deckId) {
    quizDeckFilter = " AND deck_id = ?";
    quizParams.push(deckId);
  }

  const quizRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day,
              mode,
              COUNT(*) AS attempts,
              SUM(score) AS score_sum,
              SUM(total) AS total_sum
       FROM quiz_results
       WHERE user_id = ? AND substr(created_at, 1, 10) >= ?${quizDeckFilter}
       GROUP BY day, mode
       ORDER BY day ASC, mode ASC`
    )
    .all(...quizParams)
    .map((row) => {
      const totalSum = Number(row.total_sum || 0);
      const scoreSum = Number(row.score_sum || 0);
      return {
        day: row.day,
        mode: row.mode,
        attempts: Number(row.attempts || 0),
        scoreSum,
        totalSum,
        accuracy: totalSum > 0 ? Number(((scoreSum / totalSum) * 100).toFixed(1)) : 0
      };
    });

  const hardestParams = [userId];
  let hardestDeckFilter = "";
  if (deckId) {
    hardestDeckFilter = " AND d.id = ?";
    hardestParams.push(deckId);
  }

  const hardestRows = db
    .prepare(
      `SELECT c.front,
              c.back,
              c.example,
              c.review_count,
              c.correct_count,
              c.last_reviewed_at,
              (c.review_count - c.correct_count) AS wrong_count,
              ROUND(
                CASE
                  WHEN c.review_count = 0 THEN 0
                  ELSE (c.correct_count * 100.0 / c.review_count)
                END,
                1
              ) AS accuracy,
              d.name AS deck_name
       FROM cards c
       JOIN decks d ON c.deck_id = d.id
       WHERE d.user_id = ? AND c.review_count > 0${hardestDeckFilter}
       ORDER BY accuracy ASC, wrong_count DESC, c.review_count DESC
       LIMIT 20`
    )
    .all(...hardestParams)
    .map((row) => ({
      front: row.front,
      back: row.back,
      example: row.example,
      deckName: row.deck_name,
      reviewCount: Number(row.review_count || 0),
      correctCount: Number(row.correct_count || 0),
      wrongCount: Number(row.wrong_count || 0),
      accuracy: Number(row.accuracy || 0),
      lastReviewedAt: row.last_reviewed_at
    }));

  return {
    rangeStart: startDay,
    rangeEnd: dayKeyOffset(0),
    quizRows,
    hardestRows
  };
}

function authRequired(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Missing auth token" });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function createToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, {
    expiresIn: "30d"
  });
}

function updateStreak(userId) {
  const user = db
    .prepare("SELECT id, streak, last_study_date FROM users WHERE id = ?")
    .get(userId);

  if (!user) return 0;

  const today = todayKey();
  const yesterday = yesterdayKey();

  if (user.last_study_date === today) {
    return user.streak;
  }

  const nextStreak = user.last_study_date === yesterday ? user.streak + 1 : 1;

  db.prepare("UPDATE users SET streak = ?, last_study_date = ? WHERE id = ?").run(
    nextStreak,
    today,
    userId
  );

  return nextStreak;
}

function applySm2(card, rating) {
  const oldEase = card.ease_factor || 2.5;
  const oldInterval = card.interval_days || 0;
  const oldRepetitions = card.repetitions || 0;

  let repetitions;
  let interval;

  if (rating < 3) {
    repetitions = 0;
    interval = 1;
  } else {
    repetitions = oldRepetitions + 1;
    if (repetitions === 1) interval = 1;
    else if (repetitions === 2) interval = 6;
    else interval = Math.max(1, Math.round(oldInterval * oldEase));
  }

  const quality = Math.max(0, Math.min(5, rating));
  const updatedEase = Math.max(
    1.3,
    oldEase + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
  );

  return {
    repetitions,
    interval,
    ease: Number(updatedEase.toFixed(2)),
    dueAt: addDays(nowIso(), interval)
  };
}

function seedStarterDeck(userId) {
  const createdAt = nowIso();
  const deck = db
    .prepare(
      "INSERT INTO decks (user_id, name, description, created_at) VALUES (?, ?, ?, ?)"
    )
    .run(
      userId,
      "Tieng Han co ban",
      "Bo tu vung khoi dong cho nguoi moi bat dau",
      createdAt
    );

  const starterCards = [
    ["annyeonghaseyo", "xin chao", "안녕하세요"],
    ["gamsahamnida", "cam on", "감사합니다"],
    ["mianhamnida", "xin loi", "미안합니다"],
    ["saranghaeyo", "toi yeu ban", "사랑해요"],
    ["jal jinaesseoyo?", "ban co khoe khong?", "잘 지냈어요?"],
    ["neo ireumeun mwoeyo?", "ban ten gi?", "너 이름은 뭐예요?"],
    ["bap", "com", "밥"],
    ["mul", "nuoc", "물"],
    ["hakgyo", "truong hoc", "학교"],
    ["chingu", "ban be", "친구"],
    ["jigeum", "bay gio", "지금"],
    ["naeil", "ngay mai", "내일"]
  ];

  const insertCard = db.prepare(
    `INSERT INTO cards
      (deck_id, front, back, example, notes, due_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  for (const [romanized, viMeaning, hangul] of starterCards) {
    insertCard.run(
      deck.lastInsertRowid,
      romanized,
      viMeaning,
      hangul,
      "",
      nowIso(),
      nowIso()
    );
  }
}

function getOwnedDeck(userId, deckId) {
  return db
    .prepare("SELECT id, user_id, name FROM decks WHERE id = ? AND user_id = ?")
    .get(deckId, userId);
}

function getOwnedCard(userId, cardId) {
  return db
    .prepare(
      `SELECT c.*, d.user_id
       FROM cards c
       JOIN decks d ON c.deck_id = d.id
       WHERE c.id = ? AND d.user_id = ?`
    )
    .get(cardId, userId);
}

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/auth/register", (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password || password.length < 6) {
    return res.status(400).json({ error: "Username va password (>=6) la bat buoc" });
  }

  const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
  if (existing) {
    return res.status(409).json({ error: "Tai khoan da ton tai" });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const result = db
    .prepare(
      "INSERT INTO users (username, password_hash, streak, created_at) VALUES (?, ?, 0, ?)"
    )
    .run(username, passwordHash, nowIso());

  seedStarterDeck(result.lastInsertRowid);

  const user = { id: result.lastInsertRowid, username };
  const token = createToken(user);
  return res.status(201).json({ token, user });
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: "Username va password la bat buoc" });
  }

  const user = db
    .prepare("SELECT id, username, password_hash, streak FROM users WHERE username = ?")
    .get(username);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Sai thong tin dang nhap" });
  }

  const token = createToken(user);
  return res.json({ token, user: { id: user.id, username: user.username, streak: user.streak } });
});

app.get("/api/me", authRequired, (req, res) => {
  const user = db
    .prepare("SELECT id, username, streak, last_study_date FROM users WHERE id = ?")
    .get(req.user.id);

  return res.json({ user });
});

app.get("/api/decks", authRequired, (req, res) => {
  const decks = db
    .prepare(
      `SELECT d.id, d.name, d.description, d.created_at,
              COUNT(c.id) AS card_count,
              SUM(CASE WHEN c.due_at <= ? THEN 1 ELSE 0 END) AS due_count
       FROM decks d
       LEFT JOIN cards c ON c.deck_id = d.id
       WHERE d.user_id = ?
       GROUP BY d.id
       ORDER BY d.created_at DESC`
    )
    .all(nowIso(), req.user.id);

  return res.json({ decks });
});

app.post("/api/decks", authRequired, (req, res) => {
  const { name, description = "" } = req.body || {};
  if (!name || !name.trim()) {
    return res.status(400).json({ error: "Ten bo the la bat buoc" });
  }

  const result = db
    .prepare(
      "INSERT INTO decks (user_id, name, description, created_at) VALUES (?, ?, ?, ?)"
    )
    .run(req.user.id, name.trim(), description.trim(), nowIso());

  const deck = db.prepare("SELECT * FROM decks WHERE id = ?").get(result.lastInsertRowid);
  return res.status(201).json({ deck });
});

app.get("/api/decks/:deckId/cards", authRequired, (req, res) => {
  const deckId = Number(req.params.deckId);
  const deck = getOwnedDeck(req.user.id, deckId);
  if (!deck) return res.status(404).json({ error: "Khong tim thay bo the" });

  const cards = db
    .prepare(
      `SELECT id, deck_id, front, back, example, notes, ease_factor, interval_days,
              repetitions, due_at, review_count, correct_count, last_reviewed_at, created_at
       FROM cards
       WHERE deck_id = ?
       ORDER BY created_at DESC`
    )
    .all(deckId);

  return res.json({ cards });
});

app.post("/api/decks/:deckId/cards", authRequired, (req, res) => {
  const deckId = Number(req.params.deckId);
  const deck = getOwnedDeck(req.user.id, deckId);
  if (!deck) return res.status(404).json({ error: "Khong tim thay bo the" });

  const { front, back, example = "", notes = "" } = req.body || {};
  if (!front || !back) {
    return res.status(400).json({ error: "Can nhap mat truoc va mat sau" });
  }

  const result = db
    .prepare(
      `INSERT INTO cards
      (deck_id, front, back, example, notes, due_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(deckId, front.trim(), back.trim(), example.trim(), notes.trim(), nowIso(), nowIso());

  const card = db.prepare("SELECT * FROM cards WHERE id = ?").get(result.lastInsertRowid);
  return res.status(201).json({ card });
});

app.post("/api/decks/:deckId/import-csv", authRequired, (req, res) => {
  const MAX_IMPORT_BYTES = 1024 * 1024;
  const MAX_IMPORT_ROWS = 2000;

  const deckId = Number(req.params.deckId);
  const deck = getOwnedDeck(req.user.id, deckId);
  if (!deck) return res.status(404).json({ error: "Khong tim thay bo the" });

  const { csvText } = req.body || {};
  if (!csvText || !String(csvText).trim()) {
    return res.status(400).json({ error: "csvText la bat buoc" });
  }

  const csvRaw = String(csvText);
  if (Buffer.byteLength(csvRaw, "utf8") > MAX_IMPORT_BYTES) {
    return res.status(400).json({
      error: "File CSV qua lon (toi da 1MB). Hay chia nho file de import."
    });
  }

  const rows = parseCsvText(csvRaw);
  if (rows.length < 2) {
    return res.status(400).json({ error: "CSV can it nhat 1 dong du lieu va 1 dong header" });
  }

  if (rows.length - 1 > MAX_IMPORT_ROWS) {
    return res.status(400).json({
      error: `Qua gioi han so dong import. Toi da ${MAX_IMPORT_ROWS} dong du lieu moi lan.`
    });
  }

  const headers = rows[0].map((h) => String(h || ""));
  const frontIdx = findHeaderIndex(headers, ["front", "term", "word", "romanization", "tu", "tuvung"]);
  const backIdx = findHeaderIndex(headers, ["back", "meaning", "translation", "nghia", "vietnamese"]);
  const exampleIdx = findHeaderIndex(headers, ["example", "hangul", "vi du", "vidu", "sentence"]);
  const notesIdx = findHeaderIndex(headers, ["notes", "note", "ghi chu", "ghichu"]);

  if (frontIdx === -1 || backIdx === -1) {
    return res.status(400).json({
      error: "Khong tim thay cot bat buoc. Ho tro aliases: front/term/word/tu và back/meaning/translation/nghia"
    });
  }

  const insertCard = db.prepare(
    `INSERT INTO cards
      (deck_id, front, back, example, notes, due_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  const tx = db.transaction((dataRows) => {
    let inserted = 0;
    const rejectedRows = [];

    for (let idx = 0; idx < dataRows.length; idx += 1) {
      const r = dataRows[idx];
      const front = (r[frontIdx] || "").trim();
      const back = (r[backIdx] || "").trim();
      const lineNumber = idx + 2;

      if (!front || !back) {
        rejectedRows.push({
          line: lineNumber,
          reason: "Thieu du lieu front/back"
        });
        continue;
      }

      if (front.length > 150 || back.length > 250) {
        rejectedRows.push({
          line: lineNumber,
          reason: "Do dai front/back vuot gioi han"
        });
        continue;
      }

      const example = exampleIdx >= 0 ? (r[exampleIdx] || "").trim() : "";
      const notes = notesIdx >= 0 ? (r[notesIdx] || "").trim() : "";

      insertCard.run(deckId, front, back, example, notes, nowIso(), nowIso());
      inserted += 1;
    }

    return {
      inserted,
      totalRows: dataRows.length,
      skipped: rejectedRows.length,
      rejectedRows: rejectedRows.slice(0, 50)
    };
  });

  const result = tx(rows.slice(1));
  return res.json({ ok: true, ...result });
});

app.get("/api/cards/:cardId", authRequired, (req, res) => {
  const cardId = Number(req.params.cardId);
  const card = getOwnedCard(req.user.id, cardId);
  if (!card) return res.status(404).json({ error: "Khong tim thay the" });

  return res.json({ card });
});

app.put("/api/cards/:cardId", authRequired, (req, res) => {
  const cardId = Number(req.params.cardId);
  const card = getOwnedCard(req.user.id, cardId);
  if (!card) return res.status(404).json({ error: "Khong tim thay the" });

  const { front, back, example = "", notes = "" } = req.body || {};
  if (!front || !back) {
    return res.status(400).json({ error: "Can nhap mat truoc va mat sau" });
  }

  db.prepare("UPDATE cards SET front = ?, back = ?, example = ?, notes = ? WHERE id = ?").run(
    front.trim(),
    back.trim(),
    example.trim(),
    notes.trim(),
    cardId
  );

  const updated = db.prepare("SELECT * FROM cards WHERE id = ?").get(cardId);
  return res.json({ card: updated });
});

app.delete("/api/cards/:cardId", authRequired, (req, res) => {
  const cardId = Number(req.params.cardId);
  const card = getOwnedCard(req.user.id, cardId);
  if (!card) return res.status(404).json({ error: "Khong tim thay the" });

  db.prepare("DELETE FROM cards WHERE id = ?").run(cardId);
  return res.json({ ok: true });
});

app.get("/api/review/next", authRequired, (req, res) => {
  const deckId = req.query.deckId ? Number(req.query.deckId) : null;

  let card;
  if (deckId) {
    const deck = getOwnedDeck(req.user.id, deckId);
    if (!deck) return res.status(404).json({ error: "Khong tim thay bo the" });

    card = db
      .prepare(
        `SELECT c.*
         FROM cards c
         WHERE c.deck_id = ? AND c.due_at <= ?
         ORDER BY c.due_at ASC
         LIMIT 1`
      )
      .get(deckId, nowIso());
  } else {
    card = db
      .prepare(
        `SELECT c.*
         FROM cards c
         JOIN decks d ON c.deck_id = d.id
         WHERE d.user_id = ? AND c.due_at <= ?
         ORDER BY c.due_at ASC
         LIMIT 1`
      )
      .get(req.user.id, nowIso());
  }

  if (!card) {
    return res.json({ card: null, message: "Khong co the den han. Hay quay lai sau." });
  }

  return res.json({ card });
});

app.post("/api/review/:cardId", authRequired, (req, res) => {
  const cardId = Number(req.params.cardId);
  const card = getOwnedCard(req.user.id, cardId);
  if (!card) return res.status(404).json({ error: "Khong tim thay the" });

  const { rating } = req.body || {};
  if (typeof rating !== "number" || rating < 0 || rating > 5) {
    return res.status(400).json({ error: "rating phai tu 0 den 5" });
  }

  const srs = applySm2(card, rating);
  const isCorrect = rating >= 3 ? 1 : 0;

  db.prepare(
    `UPDATE cards
     SET ease_factor = ?, interval_days = ?, repetitions = ?, due_at = ?,
         review_count = review_count + 1,
         correct_count = correct_count + ?,
         last_reviewed_at = ?
     WHERE id = ?`
  ).run(
    srs.ease,
    srs.interval,
    srs.repetitions,
    srs.dueAt,
    isCorrect,
    nowIso(),
    cardId
  );

  db.prepare(
    "INSERT INTO review_logs (user_id, card_id, rating, is_correct, mode, reviewed_at) VALUES (?, ?, ?, ?, 'review', ?)"
  ).run(req.user.id, cardId, rating, isCorrect, nowIso());

  const streak = updateStreak(req.user.id);
  const updated = db.prepare("SELECT * FROM cards WHERE id = ?").get(cardId);

  return res.json({ card: updated, streak });
});

app.get("/api/quiz/questions", authRequired, (req, res) => {
  const deckId = req.query.deckId ? Number(req.query.deckId) : null;
  const mode = req.query.mode === "typing" ? "typing" : "mcq";
  const limit = Math.min(Math.max(Number(req.query.limit || 10), 1), 20);

  let cards;
  if (deckId) {
    const deck = getOwnedDeck(req.user.id, deckId);
    if (!deck) return res.status(404).json({ error: "Khong tim thay bo the" });
    cards = db
      .prepare(
        `SELECT id, front, back, example
         FROM cards
         WHERE deck_id = ?
         ORDER BY RANDOM()
         LIMIT ?`
      )
      .all(deckId, limit);
  } else {
    cards = db
      .prepare(
        `SELECT c.id, c.front, c.back, c.example
         FROM cards c
         JOIN decks d ON c.deck_id = d.id
         WHERE d.user_id = ?
         ORDER BY RANDOM()
         LIMIT ?`
      )
      .all(req.user.id, limit);
  }

  if (cards.length < 2) {
    return res.status(400).json({ error: "Can it nhat 2 the de quiz" });
  }

  if (mode === "typing") {
    const questions = cards.map((card) => ({
      id: card.id,
      prompt: card.back,
      answer: card.front,
      hint: card.example || "",
      speakText: card.example || card.front
    }));

    return res.json({ questions, mode });
  }

  const pool = db
    .prepare(
      `SELECT c.back
       FROM cards c
       JOIN decks d ON c.deck_id = d.id
       WHERE d.user_id = ?
       ORDER BY RANDOM()
       LIMIT 100`
    )
    .all(req.user.id)
    .map((r) => r.back);

  const questions = cards.map((card) => {
    const options = new Set([card.back]);
    while (options.size < 4 && pool.length > options.size) {
      options.add(pool[Math.floor(Math.random() * pool.length)]);
    }

    const shuffled = Array.from(options).sort(() => Math.random() - 0.5);
    return {
      id: card.id,
      front: card.front,
      options: shuffled,
      answer: card.back,
      speakText: card.example || card.front
    };
  });

  return res.json({ questions, mode });
});

app.post("/api/quiz/submit", authRequired, (req, res) => {
  const { deckId = null, score, total, mode = "mcq" } = req.body || {};
  const normalizedMode = mode === "typing" ? "typing" : "mcq";
  if (typeof score !== "number" || typeof total !== "number" || total < 1 || score < 0) {
    return res.status(400).json({ error: "score va total khong hop le" });
  }

  if (deckId) {
    const deck = getOwnedDeck(req.user.id, Number(deckId));
    if (!deck) return res.status(404).json({ error: "Khong tim thay bo the" });
  }

  db.prepare(
    "INSERT INTO quiz_results (user_id, deck_id, mode, score, total, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(req.user.id, deckId ? Number(deckId) : null, normalizedMode, score, total, nowIso());

  return res.json({ ok: true });
});

app.get("/api/stats/overview", authRequired, (req, res) => {
  const totalCards = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM cards c
       JOIN decks d ON c.deck_id = d.id
       WHERE d.user_id = ?`
    )
    .get(req.user.id).count;

  const dueCards = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM cards c
       JOIN decks d ON c.deck_id = d.id
       WHERE d.user_id = ? AND c.due_at <= ?`
    )
    .get(req.user.id, nowIso()).count;

  const masteredCards = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM cards c
       JOIN decks d ON c.deck_id = d.id
       WHERE d.user_id = ? AND c.repetitions >= 5`
    )
    .get(req.user.id).count;

  const accuracyRaw = db
    .prepare(
      `SELECT SUM(correct_count) AS correct, SUM(review_count) AS reviewed
       FROM cards c
       JOIN decks d ON c.deck_id = d.id
       WHERE d.user_id = ?`
    )
    .get(req.user.id);

  const accuracy =
    accuracyRaw && accuracyRaw.reviewed
      ? Number(((accuracyRaw.correct / accuracyRaw.reviewed) * 100).toFixed(1))
      : 0;

  const reviewsToday = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM review_logs
       WHERE user_id = ? AND substr(reviewed_at, 1, 10) = ?`
    )
    .get(req.user.id, todayKey()).count;

  const quizToday = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM quiz_results
       WHERE user_id = ? AND substr(created_at, 1, 10) = ?`
    )
    .get(req.user.id, todayKey()).count;

  const user = db
    .prepare("SELECT streak, last_study_date FROM users WHERE id = ?")
    .get(req.user.id);

  return res.json({
    stats: {
      totalCards,
      dueCards,
      masteredCards,
      accuracy,
      reviewsToday,
      quizToday,
      streak: user?.streak || 0
    }
  });
});

app.get("/api/stats/quiz-history", authRequired, (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days || 14), 7), 60);
  const startDay = dayKeyOffset(-(days - 1));

  const rows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day,
              mode,
              COUNT(*) AS attempts,
              SUM(score) AS score_sum,
              SUM(total) AS total_sum
       FROM quiz_results
       WHERE user_id = ? AND substr(created_at, 1, 10) >= ?
       GROUP BY day, mode
       ORDER BY day ASC`
    )
    .all(req.user.id, startDay);

  const byDay = new Map();
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = dayKeyOffset(-i);
    byDay.set(day, {
      date: day,
      mcqAttempts: 0,
      mcqAccuracy: 0,
      typingAttempts: 0,
      typingAccuracy: 0,
      totalAttempts: 0,
      totalAccuracy: 0,
      _scoreSum: 0,
      _totalSum: 0
    });
  }

  for (const row of rows) {
    const bucket = byDay.get(row.day);
    if (!bucket) continue;

    const attempts = Number(row.attempts || 0);
    const scoreSum = Number(row.score_sum || 0);
    const totalSum = Number(row.total_sum || 0);
    const accuracy = totalSum > 0 ? Number(((scoreSum / totalSum) * 100).toFixed(1)) : 0;

    if (row.mode === "typing") {
      bucket.typingAttempts = attempts;
      bucket.typingAccuracy = accuracy;
    } else {
      bucket.mcqAttempts = attempts;
      bucket.mcqAccuracy = accuracy;
    }

    bucket.totalAttempts = bucket.mcqAttempts + bucket.typingAttempts;
    bucket._scoreSum += scoreSum;
    bucket._totalSum += totalSum;
    bucket.totalAccuracy =
      bucket._totalSum > 0 ? Number(((bucket._scoreSum / bucket._totalSum) * 100).toFixed(1)) : 0;
  }

  const history = Array.from(byDay.values()).map(({ _scoreSum, _totalSum, ...rest }) => rest);
  return res.json({ history });
});

app.get("/api/stats/hardest-cards", authRequired, (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit || 8), 3), 20);

  const rows = db
    .prepare(
      `SELECT c.id,
              c.front,
              c.back,
              c.example,
              c.review_count,
              c.correct_count,
              c.last_reviewed_at,
              (c.review_count - c.correct_count) AS wrong_count,
              ROUND(
                CASE
                  WHEN c.review_count = 0 THEN 0
                  ELSE (c.correct_count * 100.0 / c.review_count)
                END,
                1
              ) AS accuracy,
              d.name AS deck_name
       FROM cards c
       JOIN decks d ON c.deck_id = d.id
       WHERE d.user_id = ? AND c.review_count > 0
       ORDER BY accuracy ASC, wrong_count DESC, c.review_count DESC
       LIMIT ?`
    )
    .all(req.user.id, limit);

  return res.json({ cards: rows });
});

app.get("/api/stats/weekly-report.csv", authRequired, (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days || 7), 7), 30);
  const deckId = req.query.deckId ? Number(req.query.deckId) : null;

  if (deckId) {
    const deck = getOwnedDeck(req.user.id, deckId);
    if (!deck) return res.status(404).send("Khong tim thay bo the");
  }
  const report = getWeeklyReportData(req.user.id, days, deckId);

  const lines = [];
  lines.push("Korean Flash Lab Weekly Report");
  lines.push("range_start,range_end");
  lines.push(`${csvEscape(report.rangeStart)},${csvEscape(report.rangeEnd)}`);
  lines.push("");

  lines.push("Quiz History");
  lines.push("day,mode,attempts,score_sum,total_sum,accuracy");
  for (const row of report.quizRows) {
    lines.push(
      [
        csvEscape(row.day),
        csvEscape(row.mode),
        row.attempts,
        row.scoreSum,
        row.totalSum,
        row.accuracy.toFixed(1)
      ].join(",")
    );
  }

  lines.push("");
  lines.push("Hardest Vocabulary");
  lines.push("front,back,example,deck,review_count,correct_count,wrong_count,accuracy,last_reviewed_at");
  for (const row of report.hardestRows) {
    lines.push(
      [
        csvEscape(row.front),
        csvEscape(row.back),
        csvEscape(row.example),
        csvEscape(row.deckName),
        row.reviewCount,
        row.correctCount,
        row.wrongCount,
        row.accuracy,
        csvEscape(row.lastReviewedAt || "")
      ].join(",")
    );
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename=weekly-report-${dayKeyOffset(0)}.csv`);
  return res.send(lines.join("\n"));
});

app.get("/api/stats/weekly-report.json", authRequired, (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days || 7), 7), 30);
  const deckId = req.query.deckId ? Number(req.query.deckId) : null;

  if (deckId) {
    const deck = getOwnedDeck(req.user.id, deckId);
    if (!deck) return res.status(404).json({ error: "Khong tim thay bo the" });
  }

  const report = getWeeklyReportData(req.user.id, days, deckId);
  return res.json({
    rangeStart: report.rangeStart,
    rangeEnd: report.rangeEnd,
    days,
    deckId,
    quizHistory: report.quizRows,
    hardestVocabulary: report.hardestRows
  });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

initDb();
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
