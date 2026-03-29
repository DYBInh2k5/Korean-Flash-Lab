const state = {
  token: localStorage.getItem("korean_app_token") || "",
  user: null,
  decks: [],
  cards: [],
  selectedDeckId: null,
  currentReviewCard: null,
  quiz: null,
  trendDays: 14,
  reportDeckId: ""
};

const defaultSettings = {
  defaultDeckId: "",
  defaultTrendDays: 14,
  defaultQuizMode: "mcq"
};

let settings = { ...defaultSettings };

const refs = {
  authSection: document.getElementById("authSection"),
  appSection: document.getElementById("appSection"),
  userBadge: document.getElementById("userBadge"),
  username: document.getElementById("username"),
  password: document.getElementById("password"),
  loginBtn: document.getElementById("loginBtn"),
  registerBtn: document.getElementById("registerBtn"),
  deckForm: document.getElementById("deckForm"),
  deckName: document.getElementById("deckName"),
  deckDesc: document.getElementById("deckDesc"),
  deckList: document.getElementById("deckList"),
  cardForm: document.getElementById("cardForm"),
  cardDeck: document.getElementById("cardDeck"),
  cardFront: document.getElementById("cardFront"),
  cardBack: document.getElementById("cardBack"),
  cardExample: document.getElementById("cardExample"),
  cardNotes: document.getElementById("cardNotes"),
  importCsvFile: document.getElementById("importCsvFile"),
  csvDropZone: document.getElementById("csvDropZone"),
  importCsvBtn: document.getElementById("importCsvBtn"),
  cardList: document.getElementById("cardList"),
  reviewDeck: document.getElementById("reviewDeck"),
  loadReviewBtn: document.getElementById("loadReviewBtn"),
  reviewCard: document.getElementById("reviewCard"),
  rateBtns: Array.from(document.querySelectorAll(".rate-btn")),
  quizDeck: document.getElementById("quizDeck"),
  quizMode: document.getElementById("quizMode"),
  startQuizBtn: document.getElementById("startQuizBtn"),
  quizBox: document.getElementById("quizBox"),
  statsGrid: document.getElementById("statsGrid"),
  trendDays: document.getElementById("trendDays"),
  reportDeck: document.getElementById("reportDeck"),
  defaultDeckSetting: document.getElementById("defaultDeckSetting"),
  defaultTrendDaysSetting: document.getElementById("defaultTrendDaysSetting"),
  defaultQuizModeSetting: document.getElementById("defaultQuizModeSetting"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  resetSettingsBtn: document.getElementById("resetSettingsBtn"),
  quizTrendSummary: document.getElementById("quizTrendSummary"),
  quizTrend: document.getElementById("quizTrend"),
  hardestList: document.getElementById("hardestList"),
  exportWeeklyBtn: document.getElementById("exportWeeklyBtn"),
  exportWeeklyJsonBtn: document.getElementById("exportWeeklyJsonBtn"),
  refreshStatsBtn: document.getElementById("refreshStatsBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  toast: document.getElementById("toast")
};

function toast(message) {
  refs.toast.textContent = message;
  refs.toast.classList.remove("hidden");
  clearTimeout(toast.tid);
  toast.tid = setTimeout(() => refs.toast.classList.add("hidden"), 2400);
}

function loadSettings() {
  try {
    const raw = localStorage.getItem("korean_app_settings");
    if (!raw) return;
    const parsed = JSON.parse(raw);
    settings = {
      ...defaultSettings,
      ...parsed
    };
  } catch (err) {
    settings = { ...defaultSettings };
  }
}

function saveSettingsToStorage() {
  localStorage.setItem("korean_app_settings", JSON.stringify(settings));
}

function applySettingsToControls() {
  state.trendDays = Number(settings.defaultTrendDays || 14);
  refs.trendDays.value = String(state.trendDays);
  refs.quizMode.value = settings.defaultQuizMode === "typing" ? "typing" : "mcq";
  refs.defaultTrendDaysSetting.value = String(state.trendDays);
  refs.defaultQuizModeSetting.value = refs.quizMode.value;
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  return dp[m][n];
}

function isTypingAnswerCorrect(chosen, answer) {
  const normalizedChosen = normalizeText(chosen);
  const normalizedAnswer = normalizeText(answer);

  if (!normalizedChosen || !normalizedAnswer) return false;
  if (normalizedChosen === normalizedAnswer) return true;

  const compactChosen = normalizedChosen.replace(/\s+/g, "");
  const compactAnswer = normalizedAnswer.replace(/\s+/g, "");
  if (compactChosen === compactAnswer) return true;

  const maxLen = Math.max(compactChosen.length, compactAnswer.length);
  const maxAllowed = maxLen >= 8 ? 1 : 0;
  return levenshteinDistance(compactChosen, compactAnswer) <= maxAllowed;
}

function speakKorean(text) {
  if (!text || !window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    toast("Trinh duyet khong ho tro TTS");
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ko-KR";
  utterance.rate = 0.95;
  window.speechSynthesis.speak(utterance);
}

async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(path, { ...options, headers });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }

  return payload;
}

async function apiRaw(path, options = {}) {
  const headers = {
    ...(options.headers || {})
  };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(path, { ...options, headers });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Request failed");
  }

  return response;
}

function setAuth(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem("korean_app_token", token);
}

function clearAuth() {
  state.token = "";
  state.user = null;
  state.decks = [];
  state.cards = [];
  state.currentReviewCard = null;
  state.quiz = null;
  localStorage.removeItem("korean_app_token");
}

function showAuthedUI() {
  refs.authSection.classList.add("hidden");
  refs.appSection.classList.remove("hidden");
  refs.userBadge.classList.remove("hidden");
  refs.userBadge.textContent = `Tai khoan: ${state.user.username}`;
}

function showLoggedOutUI() {
  refs.authSection.classList.remove("hidden");
  refs.appSection.classList.add("hidden");
  refs.userBadge.classList.add("hidden");
}

function renderDeckOptions() {
  const options = state.decks
    .map((deck) => `<option value="${deck.id}">${deck.name}</option>`)
    .join("");

  refs.cardDeck.innerHTML = options;
  refs.quizDeck.innerHTML = `<option value="">Tat ca</option>${options}`;
  refs.reviewDeck.innerHTML = `<option value="">Tat ca</option>${options}`;
  refs.reportDeck.innerHTML = `<option value="">Tat ca</option>${options}`;

  if (!state.selectedDeckId && state.decks[0]) {
    const preferredDeckId = Number(settings.defaultDeckId || 0);
    const preferredExists = state.decks.some((deck) => deck.id === preferredDeckId);
    state.selectedDeckId = preferredExists ? preferredDeckId : state.decks[0].id;
  }

  if (state.selectedDeckId) {
    refs.cardDeck.value = String(state.selectedDeckId);
  }

  if (state.reportDeckId) {
    refs.reportDeck.value = state.reportDeckId;
  }

  refs.defaultDeckSetting.innerHTML = `<option value="">Khong co</option>${options}`;
  if (settings.defaultDeckId) {
    refs.defaultDeckSetting.value = settings.defaultDeckId;
  }
}

function renderDecks() {
  if (!state.decks.length) {
    refs.deckList.innerHTML = '<div class="item">Chua co bo the nao.</div>';
    return;
  }

  refs.deckList.innerHTML = state.decks
    .map(
      (deck) => `
      <div class="item">
        <div class="item-top">
          <strong>${deck.name}</strong>
          <button data-view-deck="${deck.id}">Xem the</button>
        </div>
        <small>${deck.description || "Khong co mo ta"}</small>
        <small>${deck.card_count || 0} the | ${deck.due_count || 0} den han</small>
      </div>
    `
    )
    .join("");
}

function renderCards() {
  if (!state.cards.length) {
    refs.cardList.innerHTML = '<div class="item">Deck nay chua co the.</div>';
    return;
  }

  refs.cardList.innerHTML = state.cards
    .map(
      (card) => `
      <div class="item">
        <div class="item-top">
          <strong>${card.front} -> ${card.back}</strong>
          <div>
            <button data-speak-card="${card.id}" class="secondary">Nghe</button>
            <button data-delete-card="${card.id}" class="danger">Xoa</button>
          </div>
        </div>
        <small>Vi du: ${card.example || "-"}</small>
        <small>Rep: ${card.repetitions} | Ease: ${card.ease_factor} | Due: ${new Date(card.due_at).toLocaleString()}</small>
      </div>
    `
    )
    .join("");
}

function renderReviewCard() {
  const card = state.currentReviewCard;
  if (!card) {
    refs.reviewCard.textContent = "Khong co the den han. Hay hoc quiz hoac them the moi.";
    return;
  }

  refs.reviewCard.innerHTML = `
    <strong>${card.front}</strong>
    <p>Nghia: <span id="reviewBack" class="hidden">${card.back}</span></p>
    <p>Vi du: ${card.example || "-"}</p>
    <div class="quiz-actions">
      <button id="toggleAnswerBtn">Hien dap an</button>
      <button id="speakReviewBtn" class="secondary">Nghe phat am</button>
    </div>
  `;

  const answer = document.getElementById("reviewBack");
  const toggleBtn = document.getElementById("toggleAnswerBtn");
  const speakBtn = document.getElementById("speakReviewBtn");
  toggleBtn.addEventListener("click", () => {
    answer.classList.toggle("hidden");
    toggleBtn.textContent = answer.classList.contains("hidden") ? "Hien dap an" : "An dap an";
  });
  speakBtn.addEventListener("click", () => {
    speakKorean(card.example || card.front);
  });
}

function renderStats(stats) {
  const entries = [
    ["Tong so the", stats.totalCards],
    ["The den han", stats.dueCards],
    ["The da vung", stats.masteredCards],
    ["Do chinh xac", `${stats.accuracy}%`],
    ["Review hom nay", stats.reviewsToday],
    ["Quiz hom nay", stats.quizToday],
    ["Streak", `${stats.streak} ngay`]
  ];

  refs.statsGrid.innerHTML = entries
    .map(
      ([label, value]) => `
      <div class="stat">
        <h3>${label}</h3>
        <strong>${value}</strong>
      </div>
    `
    )
    .join("");
}

function renderQuizTrend(history) {
  if (!history || !history.length) {
    refs.quizTrendSummary.innerHTML = '<p class="muted">Chua co du lieu tong hop.</p>';
    refs.quizTrend.innerHTML = '<p class="muted">Chua co du lieu quiz.</p>';
    return;
  }

  const totalMcqAttempts = history.reduce((sum, day) => sum + day.mcqAttempts, 0);
  const totalTypingAttempts = history.reduce((sum, day) => sum + day.typingAttempts, 0);
  const avgMcqAccuracy =
    totalMcqAttempts > 0
      ? Number(
          (
            history.reduce((sum, day) => sum + day.mcqAccuracy * day.mcqAttempts, 0) /
            totalMcqAttempts
          ).toFixed(1)
        )
      : 0;
  const avgTypingAccuracy =
    totalTypingAttempts > 0
      ? Number(
          (
            history.reduce((sum, day) => sum + day.typingAccuracy * day.typingAttempts, 0) /
            totalTypingAttempts
          ).toFixed(1)
        )
      : 0;

  refs.quizTrendSummary.innerHTML = `
    <div class="trend-pill">
      MCQ trung binh
      <strong>${avgMcqAccuracy}%</strong>
      <span class="muted">${totalMcqAttempts} lan</span>
    </div>
    <div class="trend-pill">
      Typing trung binh
      <strong>${avgTypingAccuracy}%</strong>
      <span class="muted">${totalTypingAttempts} lan</span>
    </div>
    <div class="trend-pill">
      Khoang theo doi
      <strong>${history.length} ngay</strong>
      <span class="muted">Loc theo bo dieu khien</span>
    </div>
  `;

  const maxAttempts = Math.max(1, ...history.map((day) => day.totalAttempts));
  const bars = history
    .map((day) => {
      const mcqHeight = day.mcqAttempts === 0 ? 0 : Math.max(4, Math.round((day.mcqAttempts / maxAttempts) * 90));
      const typingHeight =
        day.typingAttempts === 0 ? 0 : Math.max(4, Math.round((day.typingAttempts / maxAttempts) * 90));
      const label = day.date.slice(5);
      const title = `MCQ: ${day.mcqAttempts} lan (${day.mcqAccuracy}%) | Typing: ${day.typingAttempts} lan (${day.typingAccuracy}%)`;

      return `
        <div class="trend-day" title="${title}">
          <div class="trend-bars">
            <div class="trend-bar mcq" style="height:${mcqHeight}px"></div>
            <div class="trend-bar typing" style="height:${typingHeight}px"></div>
          </div>
          <span class="trend-label">${label}</span>
        </div>
      `;
    })
    .join("");

  refs.quizTrend.innerHTML = `
    <div class="trend-grid" style="grid-template-columns:repeat(${history.length}, minmax(0, 1fr));">${bars}</div>
    <div class="trend-legend">
      <span>Cam: MCQ</span>
      <span>Xanh: Typing</span>
      <span>Cao hon = nhieu lan quiz hon</span>
    </div>
  `;
}

function renderHardestCards(cards) {
  if (!cards || !cards.length) {
    refs.hardestList.innerHTML = '<div class="item">Chua du du lieu review de xep hang do kho.</div>';
    return;
  }

  const getLevel = (card) => {
    if (Number(card.accuracy) < 50 || Number(card.wrong_count) >= 5) {
      return { label: "Kho", className: "hard-high" };
    }
    if (Number(card.accuracy) < 75 || Number(card.wrong_count) >= 3) {
      return { label: "Can on", className: "hard-mid" };
    }
    return { label: "Tam on", className: "hard-low" };
  };

  refs.hardestList.innerHTML = cards
    .map((card) => {
      const level = getLevel(card);
      return `
        <div class="item">
          <div class="item-top">
            <strong>${card.front} -> ${card.back}</strong>
            <div>
              <span class="difficulty-badge ${level.className}">${level.label}</span>
              <button data-review-hardest="${card.id}">On ngay</button>
              <button data-speak-hardest="${card.id}" data-speak-text="${card.example || card.front}" class="secondary">Nghe</button>
            </div>
          </div>
          <small>Deck: ${card.deck_name}</small>
          <small>Do chinh xac: ${card.accuracy}% | Sai: ${card.wrong_count} | Lan on: ${card.review_count}</small>
          <small>Lan on gan nhat: ${card.last_reviewed_at ? new Date(card.last_reviewed_at).toLocaleString() : "-"}</small>
        </div>
      `;
    })
    .join("");
}

async function reviewCardById(cardId) {
  const payload = await api(`/api/cards/${cardId}`);
  state.currentReviewCard = payload.card;
  renderReviewCard();
  const reviewSection = refs.reviewCard;
  if (reviewSection) {
    reviewSection.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

async function exportWeeklyCsv() {
  const params = new URLSearchParams();
  params.set("days", String(state.trendDays));
  if (state.reportDeckId) {
    params.set("deckId", state.reportDeckId);
  }

  const response = await apiRaw(`/api/stats/weekly-report.csv?${params.toString()}`);
  const text = await response.text();
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const fileName = `weekly-report-${new Date().toISOString().slice(0, 10)}.csv`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function exportWeeklyJson() {
  const params = new URLSearchParams();
  params.set("days", String(state.trendDays));
  if (state.reportDeckId) {
    params.set("deckId", state.reportDeckId);
  }

  const response = await apiRaw(`/api/stats/weekly-report.json?${params.toString()}`);
  const text = await response.text();
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  const fileName = `weekly-report-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function importCsvIntoDeck(file, deckId) {
  if (!file) {
    toast("Chon file CSV de import");
    return;
  }

  const csvText = await file.text();
  const payload = await api(`/api/decks/${deckId}/import-csv`, {
    method: "POST",
    body: JSON.stringify({ csvText })
  });

  await Promise.all([loadCards(deckId), loadDecks(), loadStats()]);
  refs.importCsvFile.value = "";

  if (payload.skipped > 0) {
    const sample = payload.rejectedRows && payload.rejectedRows[0]
      ? ` | Dong ${payload.rejectedRows[0].line}: ${payload.rejectedRows[0].reason}`
      : "";
    toast(`Import xong: ${payload.inserted}/${payload.totalRows} | Bo qua ${payload.skipped}${sample}`);
  } else {
    toast(`Import thanh cong: ${payload.inserted} the`);
  }
}

function renderQuiz() {
  const quiz = state.quiz;

  if (!quiz) {
    refs.quizBox.textContent = "Chua co cau hoi.";
    return;
  }

  if (quiz.index >= quiz.questions.length) {
    const score = quiz.answers.filter((a) => a.correct).length;
    refs.quizBox.innerHTML = `
      <h3>Hoan thanh quiz</h3>
      <p class="muted">Che do: ${quiz.mode === "typing" ? "Go dap an" : "Trac nghiem"}</p>
      <p>Ban dung ${score}/${quiz.questions.length} cau.</p>
      <button id="submitQuizBtn">Luu ket qua</button>
    `;

    document.getElementById("submitQuizBtn").addEventListener("click", async () => {
      try {
        await api("/api/quiz/submit", {
          method: "POST",
          body: JSON.stringify({
            deckId: quiz.deckId || null,
            mode: quiz.mode,
            score,
            total: quiz.questions.length
          })
        });
        toast("Da luu ket qua quiz");
        state.quiz = null;
        renderQuiz();
        loadStats();
      } catch (err) {
        toast(err.message);
      }
    });

    return;
  }

  const q = quiz.questions[quiz.index];
  if (quiz.mode === "typing") {
    refs.quizBox.innerHTML = `
      <p><strong>Cau ${quiz.index + 1}/${quiz.questions.length}:</strong> Nhap tu tieng Han tu nghia: ${q.prompt}</p>
      <p class="muted">Goi y Hangul: ${q.hint || "(khong co)"}</p>
      <div class="form-grid">
        <input id="typingAnswer" type="text" placeholder="Nhap dap an" />
      </div>
      <div class="quiz-actions">
        <button id="submitTypingBtn">Xac nhan</button>
        <button id="speakQuizBtn" class="secondary">Nghe goi y</button>
      </div>
    `;

    const input = document.getElementById("typingAnswer");
    const submitBtn = document.getElementById("submitTypingBtn");
    const speakBtn = document.getElementById("speakQuizBtn");

    const submitTyping = () => {
      const chosen = input.value.trim();
      if (!chosen) {
        toast("Nhap dap an truoc khi nop");
        return;
      }

      const isCorrect = isTypingAnswerCorrect(chosen, q.answer);
      quiz.answers.push({
        cardId: q.id,
        chosen,
        correct: isCorrect
      });
      if (!isCorrect) {
        toast(`Sai roi. Dap an: ${q.answer}`);
      }
      quiz.index += 1;
      renderQuiz();
    };

    submitBtn.addEventListener("click", submitTyping);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        submitTyping();
      }
    });
    speakBtn.addEventListener("click", () => {
      speakKorean(q.speakText || q.answer);
    });
    input.focus();
    return;
  }

  refs.quizBox.innerHTML = `
    <p><strong>Cau ${quiz.index + 1}/${quiz.questions.length}:</strong> ${q.front}</p>
    <p class="muted">Chon nghia dung nhat</p>
    <div class="quiz-actions">
      <button id="speakQuizBtn" class="secondary">Nghe phat am</button>
    </div>
    <div class="form-grid">
      ${q.options
        .map(
          (opt, idx) =>
            `<button data-quiz-opt="${idx}">${opt}</button>`
        )
        .join("")}
    </div>
  `;

  document.getElementById("speakQuizBtn").addEventListener("click", () => {
    speakKorean(q.speakText || q.front);
  });

  refs.quizBox.querySelectorAll("[data-quiz-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-quiz-opt"));
      const chosen = q.options[idx];
      quiz.answers.push({
        cardId: q.id,
        chosen,
        correct: chosen === q.answer
      });
      quiz.index += 1;
      renderQuiz();
    });
  });
}

async function loadMe() {
  const payload = await api("/api/me");
  state.user = payload.user;
}

async function loadDecks() {
  const payload = await api("/api/decks");
  state.decks = payload.decks;
  renderDecks();
  renderDeckOptions();

  if (state.selectedDeckId) {
    await loadCards(state.selectedDeckId);
  } else {
    state.cards = [];
    renderCards();
  }
}

async function loadCards(deckId) {
  state.selectedDeckId = Number(deckId);
  const payload = await api(`/api/decks/${deckId}/cards`);
  state.cards = payload.cards;
  refs.cardDeck.value = String(deckId);
  renderCards();
}

async function loadReviewCard() {
  const deckId = refs.reviewDeck.value;
  const query = deckId ? `?deckId=${deckId}` : "";
  const payload = await api(`/api/review/next${query}`);
  state.currentReviewCard = payload.card;
  renderReviewCard();
}

async function submitReview(rating) {
  if (!state.currentReviewCard) return;
  await api(`/api/review/${state.currentReviewCard.id}`, {
    method: "POST",
    body: JSON.stringify({ rating })
  });
  toast("Da cap nhat SRS");
  await Promise.all([loadReviewCard(), loadStats(), loadDecks()]);
}

async function startQuiz() {
  const deckId = refs.quizDeck.value;
  const mode = refs.quizMode.value === "typing" ? "typing" : "mcq";
  const search = new URLSearchParams();
  if (deckId) search.set("deckId", deckId);
  search.set("mode", mode);
  const query = `?${search.toString()}`;
  const payload = await api(`/api/quiz/questions${query}`);

  state.quiz = {
    deckId: deckId ? Number(deckId) : null,
    mode,
    questions: payload.questions,
    index: 0,
    answers: []
  };

  renderQuiz();
}

async function loadStats() {
  const [overview, trend, hardest] = await Promise.all([
    api("/api/stats/overview"),
    api(`/api/stats/quiz-history?days=${state.trendDays}`),
    api("/api/stats/hardest-cards?limit=8")
  ]);
  renderStats(overview.stats);
  renderQuizTrend(trend.history);
  renderHardestCards(hardest.cards);
}

async function handleLogin(registerMode) {
  const username = refs.username.value.trim();
  const password = refs.password.value.trim();

  if (!username || !password) {
    toast("Nhap username va password");
    return;
  }

  try {
    const endpoint = registerMode ? "/api/auth/register" : "/api/auth/login";
    const payload = await api(endpoint, {
      method: "POST",
      body: JSON.stringify({ username, password })
    });

    setAuth(payload.token, payload.user);
    showAuthedUI();
    await bootstrapData();
    toast(registerMode ? "Dang ky thanh cong" : "Dang nhap thanh cong");
  } catch (err) {
    toast(err.message);
  }
}

async function bootstrapData() {
  await loadDecks();
  await Promise.all([loadReviewCard(), loadStats()]);
}

refs.loginBtn.addEventListener("click", () => handleLogin(false));
refs.registerBtn.addEventListener("click", () => handleLogin(true));

refs.deckForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/decks", {
      method: "POST",
      body: JSON.stringify({
        name: refs.deckName.value.trim(),
        description: refs.deckDesc.value.trim()
      })
    });
    refs.deckForm.reset();
    await loadDecks();
    toast("Da tao bo the");
  } catch (err) {
    toast(err.message);
  }
});

refs.cardForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const deckId = refs.cardDeck.value;
    await api(`/api/decks/${deckId}/cards`, {
      method: "POST",
      body: JSON.stringify({
        front: refs.cardFront.value.trim(),
        back: refs.cardBack.value.trim(),
        example: refs.cardExample.value.trim(),
        notes: refs.cardNotes.value.trim()
      })
    });
    refs.cardForm.reset();
    refs.cardDeck.value = deckId;
    await Promise.all([loadCards(deckId), loadDecks(), loadStats()]);
    toast("Da them the");
  } catch (err) {
    toast(err.message);
  }
});

refs.deckList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-view-deck]");
  if (!button) return;

  const deckId = button.getAttribute("data-view-deck");
  await loadCards(deckId);
});

refs.cardList.addEventListener("click", async (event) => {
  const speakButton = event.target.closest("button[data-speak-card]");
  if (speakButton) {
    const cardId = Number(speakButton.getAttribute("data-speak-card"));
    const card = state.cards.find((item) => item.id === cardId);
    if (card) {
      speakKorean(card.example || card.front);
    }
    return;
  }

  const button = event.target.closest("button[data-delete-card]");
  if (!button) return;

  const cardId = button.getAttribute("data-delete-card");
  try {
    await api(`/api/cards/${cardId}`, { method: "DELETE" });
    toast("Da xoa the");
    await Promise.all([loadCards(state.selectedDeckId), loadDecks(), loadStats()]);
  } catch (err) {
    toast(err.message);
  }
});

refs.loadReviewBtn.addEventListener("click", async () => {
  try {
    await loadReviewCard();
  } catch (err) {
    toast(err.message);
  }
});

refs.rateBtns.forEach((btn) => {
  btn.addEventListener("click", async () => {
    const rating = Number(btn.getAttribute("data-rate"));
    try {
      await submitReview(rating);
    } catch (err) {
      toast(err.message);
    }
  });
});

refs.startQuizBtn.addEventListener("click", async () => {
  try {
    await startQuiz();
  } catch (err) {
    toast(err.message);
  }
});

refs.refreshStatsBtn.addEventListener("click", () => {
  loadStats().catch((err) => toast(err.message));
});

refs.trendDays.addEventListener("change", () => {
  state.trendDays = Number(refs.trendDays.value || 14);
  loadStats().catch((err) => toast(err.message));
});

refs.reportDeck.addEventListener("change", () => {
  state.reportDeckId = refs.reportDeck.value || "";
});

refs.importCsvBtn.addEventListener("click", async () => {
  const deckId = refs.cardDeck.value;
  const file = refs.importCsvFile.files && refs.importCsvFile.files[0];
  if (!deckId) {
    toast("Chon deck truoc khi import");
    return;
  }
  if (!file) {
    toast("Chon file CSV de import");
    return;
  }

  try {
    await importCsvIntoDeck(file, deckId);
  } catch (err) {
    toast(err.message);
  }
});

refs.csvDropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  refs.csvDropZone.classList.add("dragover");
});

refs.csvDropZone.addEventListener("dragleave", () => {
  refs.csvDropZone.classList.remove("dragover");
});

refs.csvDropZone.addEventListener("drop", async (event) => {
  event.preventDefault();
  refs.csvDropZone.classList.remove("dragover");

  const deckId = refs.cardDeck.value;
  if (!deckId) {
    toast("Chon deck truoc khi import");
    return;
  }

  const file = event.dataTransfer?.files?.[0];
  if (!file) {
    toast("Khong tim thay file");
    return;
  }

  if (!file.name.toLowerCase().endsWith(".csv")) {
    toast("Chi ho tro file .csv");
    return;
  }

  try {
    await importCsvIntoDeck(file, deckId);
  } catch (err) {
    toast(err.message);
  }
});

refs.csvDropZone.addEventListener("click", () => {
  refs.importCsvFile.click();
});

refs.hardestList.addEventListener("click", (event) => {
  const reviewButton = event.target.closest("button[data-review-hardest]");
  if (reviewButton) {
    const cardId = Number(reviewButton.getAttribute("data-review-hardest"));
    reviewCardById(cardId)
      .then(() => toast("Da dua the kho len man on tap"))
      .catch((err) => toast(err.message));
    return;
  }

  const button = event.target.closest("button[data-speak-hardest]");
  if (!button) return;
  const text = button.getAttribute("data-speak-text");
  speakKorean(text);
});

refs.exportWeeklyBtn.addEventListener("click", () => {
  exportWeeklyCsv()
    .then(() => toast("Da tai bao cao CSV"))
    .catch((err) => toast(err.message));
});

refs.exportWeeklyJsonBtn.addEventListener("click", () => {
  exportWeeklyJson()
    .then(() => toast("Da tai bao cao JSON"))
    .catch((err) => toast(err.message));
});

refs.saveSettingsBtn.addEventListener("click", () => {
  settings.defaultDeckId = refs.defaultDeckSetting.value || "";
  settings.defaultTrendDays = Number(refs.defaultTrendDaysSetting.value || 14);
  settings.defaultQuizMode = refs.defaultQuizModeSetting.value === "typing" ? "typing" : "mcq";
  saveSettingsToStorage();
  applySettingsToControls();
  toast("Da luu settings");
});

refs.resetSettingsBtn.addEventListener("click", () => {
  settings = { ...defaultSettings };
  saveSettingsToStorage();
  applySettingsToControls();
  refs.defaultDeckSetting.value = "";
  toast("Da reset settings");
});

refs.logoutBtn.addEventListener("click", () => {
  clearAuth();
  showLoggedOutUI();
  renderQuiz();
  refs.deckList.innerHTML = "";
  refs.cardList.innerHTML = "";
  refs.statsGrid.innerHTML = "";
  refs.quizTrendSummary.innerHTML = "";
  refs.quizTrend.innerHTML = "";
  refs.hardestList.innerHTML = "";
  toast("Da dang xuat");
});

(async function init() {
  loadSettings();
  applySettingsToControls();

  if (!state.token) {
    showLoggedOutUI();
    return;
  }

  try {
    await loadMe();
    showAuthedUI();
    await bootstrapData();
  } catch (err) {
    clearAuth();
    showLoggedOutUI();
    toast("Phien dang nhap het han, vui long dang nhap lai");
  }
})();
