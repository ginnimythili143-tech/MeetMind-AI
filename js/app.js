(function () {
  const { icon, hydrateIcons } = window.MeetMindIcons;
  const Storage = window.MeetMindStorage;
  const Analyzer = window.MeetMindAnalyzer;
  const Speech = window.MeetMindSpeech;
  const Samples = window.MeetMindSamples;

  const VIEW_META = {
    dashboard: {
      title: "Dashboard",
      subtitle: "Overview of your meetings, AI summaries, and action items.",
    },
    "new-meeting": {
      title: "New Meeting",
      subtitle: "Record live speech or paste meeting text to generate an AI summary.",
    },
    summary: {
      title: "AI Summary",
      subtitle: "Review, edit, or regenerate structured summaries and extracted tasks.",
    },
    tasks: {
      title: "Task Tracking",
      subtitle: "Manage extracted and custom tasks across Pending, In Progress, and Completed.",
    },
    history: {
      title: "Meeting History",
      subtitle: "Browse, search, and reopen previous meeting transcripts, summaries, and tasks.",
    },
    "history-detail": {
      title: "Meeting Record",
      subtitle: "Full transcript, generated AI summary, and extracted tasks.",
    },
  };

  const appState = {
    showLanding: true,
    view: "dashboard",
    selectedSummaryMeetingId: null,
    selectedHistoryMeetingId: null,
    isEditingSummary: false,
    isGenerating: false,
    taskFilter: "All",
    taskPriorityFilter: "All",
    historySearch: "",
    // New Meeting draft state (preserved while switching views unless cleared)
    draft: {
      title: "",
      date: new Date().toISOString().slice(0, 10),
      language: "en-IN",
      inputTab: "live", // "live" | "manual"
      transcript: "",
      interim: "",
      recordingStatus: "idle", // "idle" | "recording"
      elapsedSeconds: 0,
      speechError: "",
    },
  };

  let speechCtrl = null;
  let confirmCallback = null;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateDisplay(dateStr) {
    if (!dateStr) return "—";
    try {
      const parts = dateStr.split("-");
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      }
      return new Date(dateStr).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    } catch (_err) {
      return dateStr;
    }
  }

  function countWords(text) {
    const clean = (text || "").trim();
    if (!clean) return 0;
    return clean.split(/\s+/).length;
  }

  function showToast(message, type) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type || "info"}`;
    const iconName = type === "success" ? "checkCircle" : type === "error" ? "alertTriangle" : "info";
    toast.innerHTML = `${icon(iconName)}<span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3400);
  }

  function statusClass(status) {
    if (status === "Completed") return "status-completed";
    if (status === "In Progress") return "status-progress";
    return "status-pending";
  }

  function priorityClass(priority) {
    if (priority === "High") return "priority-high";
    if (priority === "Low") return "priority-low";
    return "priority-medium";
  }

  function updateGlobalIndicators() {
    const info = Storage.getBackendInfo();
    const stats = Storage.getStats();

    const sidebarAi = document.getElementById("sidebar-ai-status");
    const sidebarStorage = document.getElementById("sidebar-storage-status");
    const modePill = document.getElementById("mode-banner-pill");
    const modeText = document.getElementById("mode-banner-text");
    const pendingBadge = document.getElementById("sidebar-pending-badge");

    if (sidebarAi) {
      if (info.aiConfigured) {
        sidebarAi.textContent = info.aiProvider ? `${info.aiProvider} Connected` : "AI Connected";
        sidebarAi.className = "status-dot-label connected";
      } else {
        sidebarAi.textContent = "Demo Mode";
        sidebarAi.className = "status-dot-label demo";
      }
    }

    if (sidebarStorage) {
      if (info.storageMode === "supabase") {
        sidebarStorage.textContent = "Supabase";
        sidebarStorage.className = "status-dot-label connected";
      } else {
        sidebarStorage.textContent = "Local Storage";
        sidebarStorage.className = "status-dot-label local";
      }
    }

    if (modePill && modeText) {
      if (info.aiConfigured) {
        modePill.className = "mode-pill mode-live";
        modeText.textContent = info.aiProvider ? `AI Ready (${info.aiProvider})` : "AI Connected";
      } else {
        modePill.className = "mode-pill mode-demo";
        modeText.textContent = "Demo Mode";
      }
    }

    if (pendingBadge) {
      pendingBadge.textContent = String(stats.pendingTasks);
      pendingBadge.classList.toggle("hidden", stats.pendingTasks === 0);
    }
  }

  function openApp(viewName) {
    appState.showLanding = false;
    document.getElementById("landing-view").classList.add("hidden");
    document.getElementById("app-shell").classList.remove("hidden");
    navigate(viewName || "dashboard");
  }

  function showLandingPage() {
    if (speechCtrl && speechCtrl.isRecording()) {
      speechCtrl.stop();
    }
    appState.showLanding = true;
    document.getElementById("app-shell").classList.add("hidden");
    document.getElementById("landing-view").classList.remove("hidden");
    window.scrollTo(0, 0);
  }

  function toggleMobileSidebar(open) {
    document.getElementById("sidebar").classList.toggle("open", open);
    document.getElementById("sidebar-backdrop").classList.toggle("open", open);
  }

  function navigate(viewName) {
    if (appState.view === "new-meeting" && viewName !== "new-meeting" && speechCtrl && speechCtrl.isRecording()) {
      speechCtrl.stop();
      showToast("Recording paused because you switched pages.", "info");
    }

    appState.view = viewName;
    appState.isEditingSummary = false;
    toggleMobileSidebar(false);

    const meta = VIEW_META[viewName] || VIEW_META.dashboard;
    document.getElementById("topbar-title").textContent = meta.title;
    document.getElementById("topbar-subtitle").textContent = meta.subtitle;

    const activeNavKey = viewName === "history-detail" ? "history" : viewName;
    document.querySelectorAll(".sidebar-nav .nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-view") === activeNavKey);
    });

    updateGlobalIndicators();
    renderCurrentView();
    window.scrollTo(0, 0);
  }

  function renderCurrentView() {
    const container = document.getElementById("view-container");
    if (!container) return;

    switch (appState.view) {
      case "dashboard":
        renderDashboard(container);
        break;
      case "new-meeting":
        renderNewMeeting(container);
        break;
      case "summary":
        renderSummaryView(container);
        break;
      case "tasks":
        renderTasksView(container);
        break;
      case "history":
        renderHistoryView(container);
        break;
      case "history-detail":
        renderHistoryDetail(container);
        break;
      default:
        renderDashboard(container);
    }
  }

  /* =========================================
     1. DASHBOARD VIEW
     ========================================= */
  function renderDashboard(container) {
    const stats = Storage.getStats();
    const meetings = Storage.getMeetings().slice(0, 3);
    const activeTasks = Storage.getTasks()
      .filter((t) => t.status !== "Completed")
      .slice(0, 4);
    const info = Storage.getBackendInfo();

    const demoBanner = !info.aiConfigured
      ? `<div class="notice-banner notice-demo">
          ${icon("info")}
          <div>
            <strong>Demo Mode Active:</strong> No backend AI API key is configured yet. MeetMind AI uses smart local transcript analysis and sample data so you can test the entire workflow immediately. Connect <code>GEMINI_API_KEY</code> or <code>OPENAI_API_KEY</code> in the backend <code>.env</code> for live LLM summarization.
          </div>
        </div>`
      : "";

    container.innerHTML = `
      ${demoBanner}

      <section class="dashboard-hero">
        <div>
          <h2>Welcome to MeetMind AI</h2>
          <p>Start recording your meeting, convert speech into text automatically, generate clear AI summaries, and track every action item in one place.</p>
        </div>
        <div class="dashboard-hero-actions">
          <button id="dash-start-meeting" class="btn btn-white btn-lg" type="button">
            ${icon("mic")}
            <span>Start New Meeting</span>
          </button>
          <button id="dash-view-tasks" class="btn btn-glass" type="button">
            ${icon("checkSquare")}
            <span>View Tasks</span>
          </button>
        </div>
      </section>

      <section class="stats-grid" aria-label="Meeting and task metrics">
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Total Meetings</span>
            <span class="stat-icon blue">${icon("calendar")}</span>
          </div>
          <div class="stat-value">${stats.totalMeetings}</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Total Summaries</span>
            <span class="stat-icon purple">${icon("sparkles")}</span>
          </div>
          <div class="stat-value">${stats.totalSummaries}</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Total Tasks</span>
            <span class="stat-icon indigo">${icon("listChecks")}</span>
          </div>
          <div class="stat-value">${stats.totalTasks}</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Pending Tasks</span>
            <span class="stat-icon amber">${icon("clock")}</span>
          </div>
          <div class="stat-value">${stats.pendingTasks}</div>
        </div>
        <div class="stat-card">
          <div class="stat-top">
            <span class="stat-label">Completed Tasks</span>
            <span class="stat-icon green">${icon("checkCircle")}</span>
          </div>
          <div class="stat-value">${stats.completedTasks}</div>
        </div>
      </section>

      <section class="dashboard-grid">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${icon("history")} Recent Meetings</h3>
            <button id="dash-see-history" class="btn btn-outline btn-sm" type="button">View All</button>
          </div>
          ${
            meetings.length
              ? `<div class="list-stack">
                  ${meetings
                    .map((m) => {
                      const taskCount = Storage.getTasksForMeeting(m.id).length;
                      return `
                        <div class="mini-meeting-item">
                          <div>
                            <div class="mini-meeting-title">${escapeHtml(m.title)}</div>
                            <div class="mini-meeting-meta">
                              <span>${escapeHtml(formatDateDisplay(m.date))}</span>
                              <span>&bull;</span>
                              <span>${taskCount} task${taskCount === 1 ? "" : "s"}</span>
                              <span>&bull;</span>
                              <span>${m.source === "ai" ? "AI Summary" : "Demo Summary"}</span>
                            </div>
                          </div>
                          <button class="btn btn-secondary btn-sm js-open-meeting" data-id="${escapeHtml(m.id)}" type="button">Open</button>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<p class="empty-inline">No meetings recorded yet. Click "Start New Meeting" to begin.</p>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title purple">${icon("checkSquare")} Active Tasks</h3>
            <button id="dash-see-tasks" class="btn btn-outline btn-sm" type="button">Track Tasks</button>
          </div>
          ${
            activeTasks.length
              ? `<div class="list-stack">
                  ${activeTasks
                    .map(
                      (t) => `
                        <div class="mini-meeting-item">
                          <div>
                            <div class="mini-meeting-title">${escapeHtml(t.title)}</div>
                            <div class="mini-meeting-meta">
                              <span>${t.assignee ? escapeHtml(t.assignee) : "Unassigned"}</span>
                              ${t.deadline ? `<span>&bull; Due: ${escapeHtml(t.deadline)}</span>` : ""}
                            </div>
                          </div>
                          <div class="task-badges">
                            <span class="priority-pill ${priorityClass(t.priority)}">${escapeHtml(t.priority)}</span>
                            <span class="status-chip ${statusClass(t.status)}">${escapeHtml(t.status)}</span>
                          </div>
                        </div>
                      `
                    )
                    .join("")}
                </div>`
              : `<p class="empty-inline">All tasks are completed. Great job!</p>`
          }
        </div>
      </section>
    `;

    document.getElementById("dash-start-meeting").addEventListener("click", () => navigate("new-meeting"));
    document.getElementById("dash-view-tasks").addEventListener("click", () => navigate("tasks"));
    document.getElementById("dash-see-history").addEventListener("click", () => navigate("history"));
    document.getElementById("dash-see-tasks").addEventListener("click", () => navigate("tasks"));
    container.querySelectorAll(".js-open-meeting").forEach((btn) => {
      btn.addEventListener("click", () => {
        appState.selectedHistoryMeetingId = btn.getAttribute("data-id");
        navigate("history-detail");
      });
    });
  }

  /* =========================================
     2. NEW MEETING & SPEECH-TO-TEXT VIEW
     ========================================= */
  function ensureSpeechController() {
    if (speechCtrl) return speechCtrl;
    speechCtrl = Speech.createController({
      onTranscript: ({ finalText, interimText }) => {
        appState.draft.transcript = finalText;
        appState.draft.interim = interimText;
        updateLiveTranscriptDOM();
      },
      onStatusChange: (status) => {
        appState.draft.recordingStatus = status;
        updateRecorderControlsDOM();
      },
      onTimerTick: (seconds) => {
        appState.draft.elapsedSeconds = seconds;
        const timerEl = document.getElementById("recorder-timer");
        if (timerEl) timerEl.textContent = Speech.formatDuration(seconds);
      },
      onError: (msg) => {
        appState.draft.speechError = msg;
        const errEl = document.getElementById("speech-error-box");
        if (errEl) {
          errEl.classList.remove("hidden");
          errEl.querySelector("span").textContent = msg;
        }
        showToast(msg, "error");
      },
    });
    return speechCtrl;
  }

  function updateLiveTranscriptDOM() {
    const liveBox = document.getElementById("live-transcript-display");
    const manualBox = document.getElementById("manual-transcript-input");
    const wordCountEl = document.getElementById("transcript-word-count");
    const genBtn = document.getElementById("generate-summary-btn");

    const text = appState.draft.transcript || "";
    const interim = appState.draft.interim || "";

    if (liveBox) {
      if (!text && !interim) {
        liveBox.innerHTML = `<span class="live-transcript-placeholder">Spoken words will appear here automatically as you speak through your microphone...</span>`;
      } else {
        liveBox.innerHTML = `${escapeHtml(text)}${interim ? ` <span class="interim-text">${escapeHtml(interim)}</span>` : ""}`;
        liveBox.scrollTop = liveBox.scrollHeight;
      }
    }

    if (manualBox && document.activeElement !== manualBox) {
      manualBox.value = text;
    }

    const totalWords = countWords((text + " " + interim).trim());
    if (wordCountEl) {
      wordCountEl.textContent = `${totalWords} word${totalWords === 1 ? "" : "s"}`;
    }
    if (genBtn && !appState.isGenerating) {
      genBtn.disabled = !text.trim() && !interim.trim();
    }
  }

  function updateRecorderControlsDOM() {
    const isRec = appState.draft.recordingStatus === "recording";
    const micBtn = document.getElementById("mic-circle-btn");
    const startBtn = document.getElementById("start-recording-btn");
    const stopBtn = document.getElementById("stop-recording-btn");
    const badge = document.getElementById("recording-status-badge");
    const hint = document.getElementById("recorder-hint");

    if (micBtn) {
      micBtn.classList.toggle("recording", isRec);
      micBtn.innerHTML = icon(isRec ? "stopCircle" : "mic");
      micBtn.title = isRec ? "Stop Recording" : "Start Recording";
    }
    if (startBtn) startBtn.disabled = isRec || !Speech.isSupported();
    if (stopBtn) stopBtn.disabled = !isRec;
    if (badge) {
      if (isRec) {
        badge.className = "status-chip status-recording";
        badge.innerHTML = `<span class="pulse-dot"></span> Recording`;
      } else {
        badge.className = "status-chip status-idle";
        badge.textContent = "Ready to Record";
      }
    }
    if (hint) {
      hint.textContent = isRec
        ? "Listening via microphone. Speak clearly and click Stop when finished."
        : "Click Start Recording and speak through your microphone.";
    }
  }

  function renderNewMeeting(container) {
    ensureSpeechController();
    const supported = Speech.isSupported();
    const d = appState.draft;
    const isRec = d.recordingStatus === "recording";

    const supportBanner = !supported
      ? `<div class="notice-banner notice-warning">
          ${icon("alertTriangle")}
          <div>
            <strong>Speech Recognition Not Supported:</strong> This browser does not support the Web Speech API. Please open MeetMind AI in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> for live microphone transcription, or use the manual text input tab below.
          </div>
        </div>`
      : "";

    container.innerHTML = `
      ${supportBanner}

      <div id="speech-error-box" class="notice-banner notice-warning ${d.speechError ? "" : "hidden"}">
        ${icon("alertTriangle")}
        <span>${escapeHtml(d.speechError)}</span>
      </div>

      <section class="card">
        <div class="meeting-meta-grid">
          <div class="form-group">
            <label for="meeting-title-input">Meeting Title</label>
            <input
              id="meeting-title-input"
              type="text"
              class="form-control"
              placeholder="e.g., Weekly Project Sync"
              value="${escapeHtml(d.title)}"
              maxlength="140"
            />
          </div>
          <div class="form-group">
            <label for="meeting-date-input">Meeting Date</label>
            <input
              id="meeting-date-input"
              type="date"
              class="form-control"
              value="${escapeHtml(d.date)}"
            />
          </div>
          <div class="form-group">
            <label for="speech-lang-select">Speech Language</label>
            <select id="speech-lang-select" class="form-control">
              <option value="en-IN" ${d.language === "en-IN" ? "selected" : ""}>English (India)</option>
              <option value="en-US" ${d.language === "en-US" ? "selected" : ""}>English (US)</option>
              <option value="en-GB" ${d.language === "en-GB" ? "selected" : ""}>English (UK)</option>
            </select>
          </div>
        </div>

        <div class="recorder-panel">
          <div class="recorder-controls-card">
            <button
              id="mic-circle-btn"
              class="mic-button ${isRec ? "recording" : ""}"
              type="button"
              ${supported ? "" : "disabled"}
              title="${isRec ? "Stop Recording" : "Start Recording"}"
            >
              ${icon(isRec ? "stopCircle" : "mic")}
            </button>

            <span id="recording-status-badge" class="status-chip ${isRec ? "status-recording" : "status-idle"}">
              ${isRec ? `<span class="pulse-dot"></span> Recording` : "Ready to Record"}
            </span>

            <div id="recorder-timer" class="recorder-timer">${Speech.formatDuration(d.elapsedSeconds)}</div>
            <p id="recorder-hint" class="recorder-hint">
              ${isRec ? "Listening via microphone. Speak clearly and click Stop when finished." : "Click Start Recording and speak through your microphone."}
            </p>

            <div class="recorder-btn-group">
              <button id="start-recording-btn" class="btn btn-primary btn-sm" type="button" ${isRec || !supported ? "disabled" : ""}>
                ${icon("mic")}
                <span>Start Recording</span>
              </button>
              <button id="stop-recording-btn" class="btn btn-danger-outline btn-sm" type="button" ${isRec ? "" : "disabled"}>
                ${icon("stopCircle")}
                <span>Stop Recording</span>
              </button>
            </div>
          </div>

          <div class="transcript-card card">
            <div class="card-header">
              <h3 class="card-title">${icon("fileText")} Meeting Transcript</h3>
              <div class="transcript-tabs" role="tablist">
                <button id="tab-live-btn" class="tab-btn ${d.inputTab === "live" ? "active" : ""}" type="button">Live Speech-to-Text</button>
                <button id="tab-manual-btn" class="tab-btn ${d.inputTab === "manual" ? "active" : ""}" type="button">Paste / Type Text</button>
              </div>
            </div>

            <div id="live-tab-panel" class="${d.inputTab === "live" ? "" : "hidden"}">
              <div id="live-transcript-display" class="live-transcript-box"></div>
            </div>

            <div id="manual-tab-panel" class="${d.inputTab === "manual" ? "" : "hidden"}">
              <textarea
                id="manual-transcript-input"
                class="form-control"
                rows="10"
                placeholder="Paste or type your meeting conversation here...&#10;&#10;Example: We decided to use React for the frontend. Rahul will complete the UI mockup by Friday. Priya should review the API documentation with high priority."
              >${escapeHtml(d.transcript)}</textarea>
            </div>

            <div class="transcript-footer">
              <span id="transcript-word-count" class="transcript-meta">0 words</span>
              <div style="display:flex; gap:8px;">
                <button id="clear-transcript-btn" class="btn btn-outline btn-sm" type="button">Clear Text</button>
              </div>
            </div>
          </div>
        </div>

        <div class="sample-bar">
          <span class="sample-bar-label">Load Sample Meeting:</span>
          ${Samples.SAMPLE_TRANSCRIPTS.map(
            (s) =>
              `<button class="btn btn-purple btn-sm js-load-sample" data-sample-id="${escapeHtml(s.id)}" type="button">${escapeHtml(s.label)}</button>`
          ).join("")}
        </div>
      </section>

      <section class="generate-bar">
        <div class="generate-bar-text">
          <h3>Ready to analyze this conversation?</h3>
          <p>MeetMind AI will generate a structured summary and automatically extract actionable tasks into Task Tracking.</p>
        </div>
        <button id="generate-summary-btn" class="btn btn-primary btn-lg" type="button" ${d.transcript.trim() ? "" : "disabled"}>
          ${icon("sparkles")}
          <span>Generate AI Summary</span>
        </button>
      </section>
    `;

    updateLiveTranscriptDOM();

    const titleInput = document.getElementById("meeting-title-input");
    const dateInput = document.getElementById("meeting-date-input");
    const langSelect = document.getElementById("speech-lang-select");
    const manualInput = document.getElementById("manual-transcript-input");

    titleInput.addEventListener("input", () => {
      appState.draft.title = titleInput.value;
    });
    dateInput.addEventListener("change", () => {
      appState.draft.date = dateInput.value;
    });
    langSelect.addEventListener("change", () => {
      appState.draft.language = langSelect.value;
      speechCtrl.setLanguage(langSelect.value);
    });
    manualInput.addEventListener("input", () => {
      appState.draft.transcript = manualInput.value;
      appState.draft.interim = "";
      if (speechCtrl) speechCtrl.setFinalText(manualInput.value);
      updateLiveTranscriptDOM();
    });

    document.getElementById("tab-live-btn").addEventListener("click", () => {
      appState.draft.inputTab = "live";
      document.getElementById("tab-live-btn").classList.add("active");
      document.getElementById("tab-manual-btn").classList.remove("active");
      document.getElementById("live-tab-panel").classList.remove("hidden");
      document.getElementById("manual-tab-panel").classList.add("hidden");
      updateLiveTranscriptDOM();
    });

    document.getElementById("tab-manual-btn").addEventListener("click", () => {
      appState.draft.inputTab = "manual";
      document.getElementById("tab-manual-btn").classList.add("active");
      document.getElementById("tab-live-btn").classList.remove("active");
      document.getElementById("manual-tab-panel").classList.remove("hidden");
      document.getElementById("live-tab-panel").classList.add("hidden");
      manualInput.value = appState.draft.transcript;
      manualInput.focus();
    });

    const handleStart = () => {
      appState.draft.speechError = "";
      document.getElementById("speech-error-box").classList.add("hidden");
      speechCtrl.setLanguage(appState.draft.language);
      speechCtrl.start(appState.draft.transcript);
    };

    const handleStop = () => {
      speechCtrl.stop();
    };

    document.getElementById("start-recording-btn").addEventListener("click", handleStart);
    document.getElementById("stop-recording-btn").addEventListener("click", handleStop);
    document.getElementById("mic-circle-btn").addEventListener("click", () => {
      if (speechCtrl.isRecording()) handleStop();
      else handleStart();
    });

    document.getElementById("clear-transcript-btn").addEventListener("click", () => {
      speechCtrl.reset();
      appState.draft.transcript = "";
      appState.draft.interim = "";
      appState.draft.speechError = "";
      document.getElementById("speech-error-box").classList.add("hidden");
      manualInput.value = "";
      updateLiveTranscriptDOM();
    });

    container.querySelectorAll(".js-load-sample").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sid = btn.getAttribute("data-sample-id");
        const sample = Samples.SAMPLE_TRANSCRIPTS.find((s) => s.id === sid);
        if (!sample) return;
        if (speechCtrl.isRecording()) speechCtrl.stop();
        appState.draft.title = sample.title;
        appState.draft.transcript = sample.transcript;
        appState.draft.interim = "";
        titleInput.value = sample.title;
        manualInput.value = sample.transcript;
        speechCtrl.setFinalText(sample.transcript);
        updateLiveTranscriptDOM();
        showToast(`Loaded "${sample.label}" transcript.`, "info");
      });
    });

    document.getElementById("generate-summary-btn").addEventListener("click", handleGenerateSummary);
  }

  async function handleGenerateSummary() {
    if (speechCtrl && speechCtrl.isRecording()) {
      speechCtrl.stop();
    }

    const transcript = (appState.draft.transcript + " " + appState.draft.interim).trim();
    if (!transcript) {
      showToast("Please record or paste meeting text first.", "error");
      return;
    }

    const title = appState.draft.title.trim() || `Meeting ${formatDateDisplay(appState.draft.date)}`;
    const date = appState.draft.date || new Date().toISOString().slice(0, 10);

    const btn = document.getElementById("generate-summary-btn");
    appState.isGenerating = true;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span><span>Analyzing Transcript...</span>`;
    }

    try {
      const info = Storage.getBackendInfo();
      const result = await Analyzer.summarizeMeeting({
        title,
        transcript,
        canCallBackend: info.aiConfigured,
      });

      const saved = await Storage.createMeeting({
        title,
        date,
        transcript,
        summary: result.summary,
        source: result.source,
        provider: result.provider,
        extractedTasks: result.tasks,
      });

      // Reset draft after saving
      appState.draft.title = "";
      appState.draft.transcript = "";
      appState.draft.interim = "";
      appState.draft.elapsedSeconds = 0;
      appState.selectedSummaryMeetingId = saved.meeting.id;

      const taskCount = saved.tasks.length;
      showToast(
        `Summary generated! ${taskCount} task${taskCount === 1 ? "" : "s"} added to Task Tracking.`,
        "success"
      );
      navigate("summary");
    } catch (_err) {
      showToast("Failed to generate summary. Please try again.", "error");
    } finally {
      appState.isGenerating = false;
    }
  }

  /* =========================================
     3. AI SUMMARY VIEW
     ========================================= */
  function renderSummaryBlocks(summary) {
    const renderList = (items, listClass, emptyText) => {
      if (!items || !items.length) {
        return `<p class="empty-inline">${escapeHtml(emptyText)}</p>`;
      }
      return `<ul class="clean-list ${listClass || ""}">${items
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join("")}</ul>`;
    };

    return `
      <div class="summary-grid">
        <div class="card summary-span-2">
          <div class="card-header">
            <h3 class="card-title">${icon("fileText")} Meeting Overview</h3>
          </div>
          <p class="summary-body-text">${escapeHtml(summary.overview || "No overview provided.")}</p>
        </div>

        <div class="card summary-span-2">
          <div class="card-header">
            <h3 class="card-title purple">${icon("sparkles")} Short Summary</h3>
          </div>
          <p class="summary-body-text">${escapeHtml(summary.shortSummary || "No summary provided.")}</p>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${icon("listChecks")} Important Discussion Points</h3>
          </div>
          ${renderList(summary.discussionPoints, "", "No key discussion points extracted.")}
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title purple">${icon("target")} Key Decisions</h3>
          </div>
          ${renderList(summary.decisions, "purple", "No explicit decisions detected in this transcript.")}
        </div>

        <div class="card summary-span-2">
          <div class="card-header">
            <h3 class="card-title">${icon("lightbulb")} Important Conclusions</h3>
          </div>
          ${renderList(summary.conclusions, "green", "No closing conclusions detected.")}
        </div>
      </div>
    `;
  }

  function renderExtractedTasksSection(tasks, headingText) {
    return `
      <section class="card section-gap">
        <div class="card-header">
          <h3 class="card-title purple">${icon("checkSquare")} ${escapeHtml(headingText || "Extracted Tasks")} (${tasks.length})</h3>
          <button class="btn btn-secondary btn-sm js-go-tasks" type="button">
            <span>Open Task Tracking</span>
            ${icon("arrowRight")}
          </button>
        </div>
        ${
          tasks.length
            ? `<div class="task-grid">
                ${tasks
                  .map(
                    (t) => `
                      <div class="task-card ${t.status === "Completed" ? "is-completed" : ""}">
                        <div class="task-card-top">
                          <h4 class="task-card-title">${escapeHtml(t.title)}</h4>
                          <span class="priority-pill ${priorityClass(t.priority)}">${escapeHtml(t.priority)}</span>
                        </div>
                        ${t.description ? `<p class="task-card-desc">${escapeHtml(t.description)}</p>` : ""}
                        <div class="task-meta-list">
                          <div class="task-meta-item">
                            ${icon("user")}
                            <span>Assigned: ${
                              t.assignee
                                ? `<strong>${escapeHtml(t.assignee)}</strong>`
                                : `<span class="meta-missing">Not specified</span>`
                            }</span>
                          </div>
                          <div class="task-meta-item">
                            ${icon("calendar")}
                            <span>Deadline: ${
                              t.deadline
                                ? `<strong>${escapeHtml(t.deadline)}</strong>`
                                : `<span class="meta-missing">Not specified</span>`
                            }</span>
                          </div>
                        </div>
                        <div class="task-card-footer">
                          <span class="status-chip ${statusClass(t.status)}">${escapeHtml(t.status)}</span>
                        </div>
                      </div>
                    `
                  )
                  .join("")}
              </div>`
            : `<p class="empty-inline">No explicit actionable tasks were detected in this meeting.</p>`
        }
      </section>
    `;
  }

  function renderSummaryView(container) {
    const meetings = Storage.getMeetings().filter((m) => m.summary);
    if (!meetings.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${icon("sparkles")}</div>
          <h3>No AI Summaries Yet</h3>
          <p>Record or paste a meeting transcript and click "Generate AI Summary" to see structured insights and extracted tasks here.</p>
          <button id="summary-empty-new" class="btn btn-primary" type="button">
            ${icon("mic")}
            <span>Start New Meeting</span>
          </button>
        </div>
      `;
      document.getElementById("summary-empty-new").addEventListener("click", () => navigate("new-meeting"));
      return;
    }

    let meeting = meetings.find((m) => m.id === appState.selectedSummaryMeetingId) || meetings[0];
    appState.selectedSummaryMeetingId = meeting.id;
    const tasks = Storage.getTasksForMeeting(meeting.id);

    const demoNote =
      meeting.source !== "ai"
        ? `<div class="notice-banner notice-demo">
            ${icon("info")}
            <div><strong>Demo Mode Summary:</strong> Generated by local rule-based analysis because no backend AI API key is configured. Missing assignees and deadlines are intentionally left unspecified.</div>
          </div>`
        : "";

    const bodyHtml = appState.isEditingSummary
      ? `
        <form id="edit-summary-form" class="card">
          <div class="form-group">
            <label for="edit-overview">Meeting Overview</label>
            <textarea id="edit-overview" class="form-control" rows="2">${escapeHtml(meeting.summary.overview || "")}</textarea>
          </div>
          <div class="form-group">
            <label for="edit-short-summary">Short Summary</label>
            <textarea id="edit-short-summary" class="form-control" rows="3">${escapeHtml(meeting.summary.shortSummary || "")}</textarea>
          </div>
          <div class="form-group">
            <label for="edit-discussion">Important Discussion Points (one per line)</label>
            <textarea id="edit-discussion" class="form-control" rows="4">${escapeHtml((meeting.summary.discussionPoints || []).join("\n"))}</textarea>
          </div>
          <div class="form-group">
            <label for="edit-decisions">Key Decisions (one per line)</label>
            <textarea id="edit-decisions" class="form-control" rows="3">${escapeHtml((meeting.summary.decisions || []).join("\n"))}</textarea>
          </div>
          <div class="form-group">
            <label for="edit-conclusions">Important Conclusions (one per line)</label>
            <textarea id="edit-conclusions" class="form-control" rows="3">${escapeHtml((meeting.summary.conclusions || []).join("\n"))}</textarea>
          </div>
          <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:16px;">
            <button id="cancel-edit-summary" class="btn btn-outline" type="button">Cancel</button>
            <button class="btn btn-primary" type="submit">
              ${icon("save")}
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      `
      : renderSummaryBlocks(meeting.summary);

    container.innerHTML = `
      <div class="summary-toolbar">
        <div class="summary-select-group">
          <label for="summary-meeting-select">Meeting:</label>
          <select id="summary-meeting-select" class="form-control">
            ${meetings
              .map(
                (m) =>
                  `<option value="${escapeHtml(m.id)}" ${m.id === meeting.id ? "selected" : ""}>${escapeHtml(m.title)} (${escapeHtml(formatDateDisplay(m.date))})</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="summary-actions">
          <button id="edit-summary-btn" class="btn btn-outline btn-sm" type="button">
            ${icon("edit")}
            <span>${appState.isEditingSummary ? "Viewing Edit Mode" : "Edit Summary"}</span>
          </button>
          <button id="regen-summary-btn" class="btn btn-purple btn-sm" type="button">
            ${icon("refresh")}
            <span>Regenerate Summary</span>
          </button>
        </div>
      </div>

      ${demoNote}

      <section class="card summary-header-card">
        <div>
          <h2>${escapeHtml(meeting.title)}</h2>
          <div class="summary-meta-row">
            <span>${icon("calendar")} ${escapeHtml(formatDateDisplay(meeting.date))}</span>
            <span>&bull;</span>
            <span>${countWords(meeting.transcript)} words in transcript</span>
            <span>&bull;</span>
            <span class="status-chip ${meeting.source === "ai" ? "status-completed" : "status-pending"}">${meeting.source === "ai" ? "AI Generated" : "Demo Analysis"}</span>
          </div>
        </div>
        <button id="view-full-record-btn" class="btn btn-outline btn-sm" type="button">View Transcript</button>
      </section>

      ${bodyHtml}

      ${renderExtractedTasksSection(tasks, "Extracted Tasks")}
    `;

    document.getElementById("summary-meeting-select").addEventListener("change", (e) => {
      appState.selectedSummaryMeetingId = e.target.value;
      appState.isEditingSummary = false;
      renderSummaryView(container);
    });

    document.getElementById("view-full-record-btn").addEventListener("click", () => {
      appState.selectedHistoryMeetingId = meeting.id;
      navigate("history-detail");
    });

    document.getElementById("edit-summary-btn").addEventListener("click", () => {
      appState.isEditingSummary = !appState.isEditingSummary;
      renderSummaryView(container);
    });

    document.getElementById("regen-summary-btn").addEventListener("click", async () => {
      const btn = document.getElementById("regen-summary-btn");
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner" style="border-color:rgba(124,58,237,0.3);border-top-color:#7c3aed;"></span><span>Regenerating...</span>`;
      try {
        const info = Storage.getBackendInfo();
        const result = await Analyzer.summarizeMeeting({
          title: meeting.title,
          transcript: meeting.transcript,
          canCallBackend: info.aiConfigured,
        });
        await Storage.updateMeetingSummary(meeting.id, result.summary, {
          source: result.source,
          provider: result.provider,
        });
        await Storage.replaceMeetingTasks(meeting.id, result.tasks);
        appState.isEditingSummary = false;
        showToast("Summary regenerated successfully.", "success");
        updateGlobalIndicators();
        renderSummaryView(container);
      } catch (_err) {
        showToast("Could not regenerate summary.", "error");
        renderSummaryView(container);
      }
    });

    const editForm = document.getElementById("edit-summary-form");
    if (editForm) {
      document.getElementById("cancel-edit-summary").addEventListener("click", () => {
        appState.isEditingSummary = false;
        renderSummaryView(container);
      });
      editForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const lines = (id) =>
          document
            .getElementById(id)
            .value.split("\n")
            .map((l) => l.trim())
            .filter(Boolean);
        const updated = {
          overview: document.getElementById("edit-overview").value.trim(),
          shortSummary: document.getElementById("edit-short-summary").value.trim(),
          discussionPoints: lines("edit-discussion"),
          decisions: lines("edit-decisions"),
          conclusions: lines("edit-conclusions"),
        };
        await Storage.updateMeetingSummary(meeting.id, updated);
        appState.isEditingSummary = false;
        showToast("Summary changes saved.", "success");
        renderSummaryView(container);
      });
    }

    container.querySelectorAll(".js-go-tasks").forEach((btn) => {
      btn.addEventListener("click", () => navigate("tasks"));
    });
  }

  /* =========================================
     4. TASK TRACKING VIEW
     ========================================= */
  function renderTasksView(container) {
    const allTasks = Storage.getTasks();
    const meetings = Storage.getMeetings();
    const meetingTitleMap = {};
    meetings.forEach((m) => {
      meetingTitleMap[m.id] = m.title;
    });

    const counts = {
      All: allTasks.length,
      Pending: allTasks.filter((t) => t.status === "Pending").length,
      "In Progress": allTasks.filter((t) => t.status === "In Progress").length,
      Completed: allTasks.filter((t) => t.status === "Completed").length,
    };

    const filtered = allTasks.filter((t) => {
      const statusMatch = appState.taskFilter === "All" || t.status === appState.taskFilter;
      const priorityMatch = appState.taskPriorityFilter === "All" || t.priority === appState.taskPriorityFilter;
      return statusMatch && priorityMatch;
    });

    container.innerHTML = `
      <div class="task-toolbar">
        <div class="filter-pills" role="tablist" aria-label="Filter tasks by status">
          ${["All", "Pending", "In Progress", "Completed"]
            .map(
              (st) => `
                <button class="filter-pill ${appState.taskFilter === st ? "active" : ""} js-status-filter" data-status="${st}" type="button">
                  <span>${st}</span>
                  <span class="filter-count">${counts[st]}</span>
                </button>
              `
            )
            .join("")}
        </div>

        <div class="task-toolbar-right">
          <select id="priority-filter-select" class="form-control" style="width:auto; padding:8px 12px; font-size:0.84rem;">
            <option value="All" ${appState.taskPriorityFilter === "All" ? "selected" : ""}>All Priorities</option>
            <option value="High" ${appState.taskPriorityFilter === "High" ? "selected" : ""}>High Priority</option>
            <option value="Medium" ${appState.taskPriorityFilter === "Medium" ? "selected" : ""}>Medium Priority</option>
            <option value="Low" ${appState.taskPriorityFilter === "Low" ? "selected" : ""}>Low Priority</option>
          </select>

          <button id="add-task-btn" class="btn btn-primary btn-sm" type="button">
            ${icon("plus")}
            <span>Add New Task</span>
          </button>
        </div>
      </div>

      ${
        filtered.length
          ? `<div class="task-grid">
              ${filtered
                .map(
                  (t) => `
                    <article class="task-card ${t.status === "Completed" ? "is-completed" : ""}">
                      <div class="task-card-top">
                        <h3 class="task-card-title">${escapeHtml(t.title)}</h3>
                        <span class="priority-pill ${priorityClass(t.priority)}">${escapeHtml(t.priority)}</span>
                      </div>

                      ${t.description ? `<p class="task-card-desc">${escapeHtml(t.description)}</p>` : ""}

                      <div class="task-badges">
                        <span class="status-chip ${statusClass(t.status)}">${escapeHtml(t.status)}</span>
                      </div>

                      <div class="task-meta-list">
                        <div class="task-meta-item">
                          ${icon("user")}
                          <span>${
                            t.assignee
                              ? `Assigned: <strong>${escapeHtml(t.assignee)}</strong>`
                              : `<span class="meta-missing">Unassigned</span>`
                          }</span>
                        </div>
                        <div class="task-meta-item">
                          ${icon("calendar")}
                          <span>${
                            t.deadline
                              ? `Deadline: <strong>${escapeHtml(t.deadline)}</strong>`
                              : `<span class="meta-missing">No deadline specified</span>`
                          }</span>
                        </div>
                        ${
                          t.meetingId && meetingTitleMap[t.meetingId]
                            ? `<div class="task-meta-item">
                                ${icon("fileText")}
                                <span>${escapeHtml(meetingTitleMap[t.meetingId])}</span>
                              </div>`
                            : ""
                        }
                      </div>

                      <div class="task-card-footer">
                        <select class="status-select js-task-status" data-id="${escapeHtml(t.id)}" aria-label="Change task status">
                          <option value="Pending" ${t.status === "Pending" ? "selected" : ""}>Pending</option>
                          <option value="In Progress" ${t.status === "In Progress" ? "selected" : ""}>In Progress</option>
                          <option value="Completed" ${t.status === "Completed" ? "selected" : ""}>Completed</option>
                        </select>
                        <div class="task-card-actions">
                          <button class="icon-btn js-edit-task" data-id="${escapeHtml(t.id)}" type="button" title="Edit task" aria-label="Edit task">${icon("edit")}</button>
                          <button class="icon-btn js-delete-task" data-id="${escapeHtml(t.id)}" type="button" title="Delete task" aria-label="Delete task">${icon("trash")}</button>
                        </div>
                      </div>
                    </article>
                  `
                )
                .join("")}
            </div>`
          : `<div class="empty-state">
              <div class="empty-state-icon">${icon("checkSquare")}</div>
              <h3>No Tasks Match This Filter</h3>
              <p>${allTasks.length ? "Try selecting another status filter or priority level." : "Generate an AI summary from a meeting or add a task manually."}</p>
              <button id="empty-add-task-btn" class="btn btn-primary btn-sm" type="button">
                ${icon("plus")}
                <span>Add New Task</span>
              </button>
            </div>`
      }
    `;

    container.querySelectorAll(".js-status-filter").forEach((btn) => {
      btn.addEventListener("click", () => {
        appState.taskFilter = btn.getAttribute("data-status");
        renderTasksView(container);
      });
    });

    document.getElementById("priority-filter-select").addEventListener("change", (e) => {
      appState.taskPriorityFilter = e.target.value;
      renderTasksView(container);
    });

    document.getElementById("add-task-btn").addEventListener("click", () => openTaskModal(null));
    const emptyAdd = document.getElementById("empty-add-task-btn");
    if (emptyAdd) emptyAdd.addEventListener("click", () => openTaskModal(null));

    container.querySelectorAll(".js-task-status").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const id = sel.getAttribute("data-id");
        const nextStatus = sel.value;
        await Storage.updateTask(id, { status: nextStatus });
        updateGlobalIndicators();
        showToast(`Task marked as ${nextStatus}.`, "success");
        renderTasksView(container);
      });
    });

    container.querySelectorAll(".js-edit-task").forEach((btn) => {
      btn.addEventListener("click", () => {
        const task = Storage.getTasks().find((t) => t.id === btn.getAttribute("data-id"));
        if (task) openTaskModal(task);
      });
    });

    container.querySelectorAll(".js-delete-task").forEach((btn) => {
      btn.addEventListener("click", () => {
        const task = Storage.getTasks().find((t) => t.id === btn.getAttribute("data-id"));
        if (!task) return;
        openConfirmModal(
          "Delete Task",
          `Are you sure you want to delete "${task.title}"?`,
          async () => {
            await Storage.deleteTask(task.id);
            updateGlobalIndicators();
            showToast("Task deleted.", "info");
            renderTasksView(container);
          }
        );
      });
    });
  }

  /* =========================================
     5. MEETING HISTORY & DETAIL VIEW
     ========================================= */
  function renderHistoryView(container) {
    const allMeetings = Storage.getMeetings();
    const query = appState.historySearch.trim().toLowerCase();
    const filtered = allMeetings.filter((m) => {
      if (!query) return true;
      return (
        m.title.toLowerCase().includes(query) ||
        (m.transcript || "").toLowerCase().includes(query) ||
        (m.summary && (m.summary.shortSummary || "").toLowerCase().includes(query))
      );
    });

    container.innerHTML = `
      <div class="history-toolbar">
        <div class="search-box">
          ${icon("search")}
          <input
            id="history-search-input"
            type="search"
            class="form-control"
            placeholder="Search meetings by title or transcript..."
            value="${escapeHtml(appState.historySearch)}"
          />
        </div>
        <button id="history-new-meeting-btn" class="btn btn-primary btn-sm" type="button">
          ${icon("mic")}
          <span>Start New Meeting</span>
        </button>
      </div>

      ${
        filtered.length
          ? `<div class="history-list">
              ${filtered
                .map((m) => {
                  const taskCount = Storage.getTasksForMeeting(m.id).length;
                  return `
                    <article class="history-card">
                      <div class="history-card-body">
                        <h3 class="history-card-title">${escapeHtml(m.title)}</h3>
                        <div class="history-card-meta">
                          <span>${escapeHtml(formatDateDisplay(m.date))}</span>
                          <span>&bull;</span>
                          <span>${countWords(m.transcript)} words</span>
                          <span>&bull;</span>
                          <span>${taskCount} extracted task${taskCount === 1 ? "" : "s"}</span>
                          <span class="status-chip ${m.source === "ai" ? "status-completed" : "status-pending"}">${m.source === "ai" ? "AI Summary" : "Demo Summary"}</span>
                        </div>
                        <p class="history-snippet">${escapeHtml((m.summary && m.summary.shortSummary) || m.transcript)}</p>
                      </div>
                      <div class="history-card-actions">
                        <button class="btn btn-secondary btn-sm js-open-record" data-id="${escapeHtml(m.id)}" type="button">
                          ${icon("folderOpen")}
                          <span>Open Record</span>
                        </button>
                        <button class="icon-btn js-delete-meeting" data-id="${escapeHtml(m.id)}" type="button" title="Delete meeting" aria-label="Delete meeting">
                          ${icon("trash")}
                        </button>
                      </div>
                    </article>
                  `;
                })
                .join("")}
            </div>`
          : `<div class="empty-state">
              <div class="empty-state-icon">${icon("history")}</div>
              <h3>${allMeetings.length ? "No Matching Meetings" : "No Meeting Records Yet"}</h3>
              <p>${allMeetings.length ? "Try a different search keyword." : "Your recorded meetings, transcripts, summaries, and extracted tasks will appear here."}</p>
            </div>`
      }
    `;

    const searchInput = document.getElementById("history-search-input");
    searchInput.addEventListener("input", () => {
      appState.historySearch = searchInput.value;
      renderHistoryView(container);
      // Restore focus cleanly after re-render
      const nextInput = document.getElementById("history-search-input");
      if (nextInput) {
        nextInput.focus();
        const len = nextInput.value.length;
        nextInput.setSelectionRange(len, len);
      }
    });

    document.getElementById("history-new-meeting-btn").addEventListener("click", () => navigate("new-meeting"));

    container.querySelectorAll(".js-open-record").forEach((btn) => {
      btn.addEventListener("click", () => {
        appState.selectedHistoryMeetingId = btn.getAttribute("data-id");
        navigate("history-detail");
      });
    });

    container.querySelectorAll(".js-delete-meeting").forEach((btn) => {
      btn.addEventListener("click", () => {
        const meeting = Storage.getMeetingById(btn.getAttribute("data-id"));
        if (!meeting) return;
        openConfirmModal(
          "Delete Meeting Record",
          `Delete "${meeting.title}" along with its linked extracted tasks?`,
          async () => {
            await Storage.deleteMeeting(meeting.id);
            if (appState.selectedSummaryMeetingId === meeting.id) {
              appState.selectedSummaryMeetingId = null;
            }
            updateGlobalIndicators();
            showToast("Meeting deleted.", "info");
            renderHistoryView(container);
          }
        );
      });
    });
  }

  function renderHistoryDetail(container) {
    const meeting = Storage.getMeetingById(appState.selectedHistoryMeetingId);
    if (!meeting) {
      navigate("history");
      return;
    }
    const tasks = Storage.getTasksForMeeting(meeting.id);

    container.innerHTML = `
      <div class="summary-toolbar">
        <button id="back-to-history-btn" class="btn btn-outline btn-sm" type="button">
          ${icon("arrowLeft")}
          <span>Back to History</span>
        </button>
        <div class="summary-actions">
          <button id="detail-open-summary-btn" class="btn btn-purple btn-sm" type="button">
            ${icon("sparkles")}
            <span>Edit / Regenerate Summary</span>
          </button>
          <button id="detail-delete-btn" class="btn btn-danger-outline btn-sm" type="button">
            ${icon("trash")}
            <span>Delete Meeting</span>
          </button>
        </div>
      </div>

      <section class="card summary-header-card">
        <div>
          <h2>${escapeHtml(meeting.title)}</h2>
          <div class="summary-meta-row">
            <span>${icon("calendar")} ${escapeHtml(formatDateDisplay(meeting.date))}</span>
            <span>&bull;</span>
            <span>${countWords(meeting.transcript)} words</span>
            <span>&bull;</span>
            <span>${tasks.length} task${tasks.length === 1 ? "" : "s"}</span>
          </div>
        </div>
      </section>

      <section class="card" style="margin-bottom:20px;">
        <div class="card-header">
          <h3 class="card-title">${icon("fileText")} Full Transcript</h3>
        </div>
        <div class="detail-transcript-box">${escapeHtml(meeting.transcript || "No transcript saved.")}</div>
      </section>

      ${meeting.summary ? renderSummaryBlocks(meeting.summary) : ""}

      ${renderExtractedTasksSection(tasks, "Extracted Tasks from This Meeting")}
    `;

    document.getElementById("back-to-history-btn").addEventListener("click", () => navigate("history"));
    document.getElementById("detail-open-summary-btn").addEventListener("click", () => {
      appState.selectedSummaryMeetingId = meeting.id;
      navigate("summary");
    });
    document.getElementById("detail-delete-btn").addEventListener("click", () => {
      openConfirmModal(
        "Delete Meeting Record",
        `Delete "${meeting.title}" along with its linked extracted tasks?`,
        async () => {
          await Storage.deleteMeeting(meeting.id);
          updateGlobalIndicators();
          showToast("Meeting deleted.", "info");
          navigate("history");
        }
      );
    });

    container.querySelectorAll(".js-go-tasks").forEach((btn) => {
      btn.addEventListener("click", () => navigate("tasks"));
    });
  }

  /* =========================================
     Modals
     ========================================= */
  function openTaskModal(task) {
    const modal = document.getElementById("task-modal");
    const meetingSelect = document.getElementById("task-meeting-input");
    const meetings = Storage.getMeetings();

    meetingSelect.innerHTML =
      `<option value="">Standalone Task</option>` +
      meetings
        .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.title)}</option>`)
        .join("");

    if (task) {
      document.getElementById("task-modal-title").textContent = "Edit Task";
      document.getElementById("task-id-input").value = task.id;
      document.getElementById("task-name-input").value = task.title;
      document.getElementById("task-desc-input").value = task.description || "";
      document.getElementById("task-assignee-input").value = task.assignee || "";
      document.getElementById("task-deadline-input").value = task.deadline || "";
      document.getElementById("task-priority-input").value = task.priority || "Medium";
      document.getElementById("task-status-input").value = task.status || "Pending";
      meetingSelect.value = task.meetingId || "";
    } else {
      document.getElementById("task-modal-title").textContent = "Add New Task";
      document.getElementById("task-id-input").value = "";
      document.getElementById("task-name-input").value = "";
      document.getElementById("task-desc-input").value = "";
      document.getElementById("task-assignee-input").value = "";
      document.getElementById("task-deadline-input").value = "";
      document.getElementById("task-priority-input").value = "Medium";
      document.getElementById("task-status-input").value = "Pending";
      meetingSelect.value = "";
    }

    modal.classList.remove("hidden");
    setTimeout(() => document.getElementById("task-name-input").focus(), 40);
  }

  function closeTaskModal() {
    document.getElementById("task-modal").classList.add("hidden");
  }

  function openConfirmModal(title, message, onConfirm) {
    document.getElementById("confirm-modal-title").textContent = title;
    document.getElementById("confirm-modal-message").textContent = message;
    confirmCallback = onConfirm;
    document.getElementById("confirm-modal").classList.remove("hidden");
  }

  function closeConfirmModal() {
    confirmCallback = null;
    document.getElementById("confirm-modal").classList.add("hidden");
  }

  /* =========================================
     Bootstrap & Global Event Wiring
     ========================================= */
  function bindStaticEvents() {
    document.getElementById("get-started-btn").addEventListener("click", () => openApp("dashboard"));
    document.getElementById("landing-nav-start").addEventListener("click", () => openApp("dashboard"));
    document.getElementById("try-demo-btn").addEventListener("click", () => {
      const sample = Samples.SAMPLE_TRANSCRIPTS[0];
      appState.draft.title = sample.title;
      appState.draft.transcript = sample.transcript;
      appState.draft.interim = "";
      openApp("new-meeting");
      showToast("Sample meeting loaded! Click Generate AI Summary to test.", "info");
    });

    document.getElementById("brand-home-btn").addEventListener("click", showLandingPage);
    document.getElementById("sidebar-home-link").addEventListener("click", showLandingPage);
    document.getElementById("topbar-new-meeting-btn").addEventListener("click", () => navigate("new-meeting"));

    document.getElementById("sidebar-open-btn").addEventListener("click", () => toggleMobileSidebar(true));
    document.getElementById("sidebar-close-btn").addEventListener("click", () => toggleMobileSidebar(false));
    document.getElementById("sidebar-backdrop").addEventListener("click", () => toggleMobileSidebar(false));

    document.querySelectorAll(".sidebar-nav .nav-item").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.getAttribute("data-view")));
    });

    // Task modal events
    document.getElementById("task-modal-close").addEventListener("click", closeTaskModal);
    document.getElementById("task-modal-cancel").addEventListener("click", closeTaskModal);
    document.getElementById("task-modal").addEventListener("click", (e) => {
      if (e.target.id === "task-modal") closeTaskModal();
    });

    document.getElementById("task-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = document.getElementById("task-id-input").value;
      const payload = {
        title: document.getElementById("task-name-input").value.trim(),
        description: document.getElementById("task-desc-input").value.trim(),
        assignee: document.getElementById("task-assignee-input").value.trim() || null,
        deadline: document.getElementById("task-deadline-input").value.trim() || null,
        priority: document.getElementById("task-priority-input").value,
        status: document.getElementById("task-status-input").value,
        meetingId: document.getElementById("task-meeting-input").value || null,
      };
      if (!payload.title) return;

      if (id) {
        await Storage.updateTask(id, payload);
        showToast("Task updated.", "success");
      } else {
        await Storage.addTask(payload);
        showToast("Task added.", "success");
      }
      closeTaskModal();
      updateGlobalIndicators();
      renderCurrentView();
    });

    // Confirm modal events
    document.getElementById("confirm-modal-close").addEventListener("click", closeConfirmModal);
    document.getElementById("confirm-modal-cancel").addEventListener("click", closeConfirmModal);
    document.getElementById("confirm-modal").addEventListener("click", (e) => {
      if (e.target.id === "confirm-modal") closeConfirmModal();
    });
    document.getElementById("confirm-modal-ok").addEventListener("click", async () => {
      const fn = confirmCallback;
      closeConfirmModal();
      if (fn) await fn();
    });

    // Close modals with Escape key
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeTaskModal();
        closeConfirmModal();
      }
    });
  }

  async function boot() {
    hydrateIcons(document);
    bindStaticEvents();
    await Storage.init();
    updateGlobalIndicators();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
