(function () {
  const STORAGE_KEY = "meetmind_ai_v1";

  let state = {
    meetings: [],
    tasks: [],
  };

  let backendInfo = {
    checked: false,
    online: false,
    aiConfigured: false,
    aiProvider: null,
    storageMode: "local", // "local" | "supabase"
  };

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.meetings) && Array.isArray(parsed.tasks)) {
          state = parsed;
          return;
        }
      }
    } catch (_err) {
      // Fallback to initial seed data below
    }
    state = window.MeetMindSamples.createInitialSeedData();
    saveLocal();
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore storage quota errors in prototype mode
    }
  }

  async function init() {
    loadLocal();

    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          backendInfo = {
            checked: true,
            online: true,
            aiConfigured: Boolean(data.aiConfigured),
            aiProvider: data.aiProvider || null,
            storageMode: data.storageMode === "supabase" ? "supabase" : "local",
          };
          if (backendInfo.storageMode === "supabase") {
            await syncFromSupabase();
          }
          return backendInfo;
        }
      } catch (_err) {
        // Static server or offline; stay in local demo mode cleanly
      }
    }

    backendInfo.checked = true;
    return backendInfo;
  }

  async function syncFromSupabase() {
    try {
      const [mRes, tRes] = await Promise.all([
        fetch("/api/meetings", { cache: "no-store" }),
        fetch("/api/tasks", { cache: "no-store" }),
      ]);
      if (mRes.ok && tRes.ok) {
        const meetings = await mRes.json();
        const tasks = await tRes.json();
        if (Array.isArray(meetings) && Array.isArray(tasks)) {
          state = { meetings, tasks };
          saveLocal();
        }
      }
    } catch (_err) {
      // Fall back to local cache seamlessly
    }
  }

  async function apiRequest(url, method, body) {
    if (backendInfo.storageMode !== "supabase") return null;
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) return await res.json();
    } catch (_err) {
      // Keep local state working even if network drops
    }
    return null;
  }

  function getBackendInfo() {
    return { ...backendInfo };
  }

  function getMeetings() {
    return state.meetings
      .slice()
      .sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date));
  }

  function getMeetingById(id) {
    return state.meetings.find((m) => m.id === id) || null;
  }

  function getTasks() {
    return state.tasks
      .slice()
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }

  function getTasksForMeeting(meetingId) {
    return getTasks().filter((t) => t.meetingId === meetingId);
  }

  function getStats() {
    const meetings = state.meetings;
    const tasks = state.tasks;
    return {
      totalMeetings: meetings.length,
      totalSummaries: meetings.filter((m) => m.summary && (m.summary.overview || m.summary.shortSummary)).length,
      totalTasks: tasks.length,
      pendingTasks: tasks.filter((t) => t.status === "Pending").length,
      inProgressTasks: tasks.filter((t) => t.status === "In Progress").length,
      completedTasks: tasks.filter((t) => t.status === "Completed").length,
    };
  }

  async function createMeeting({ title, date, transcript, summary, source, provider, extractedTasks }) {
    const meeting = {
      id: uid("mtg"),
      title: (title || "Untitled Meeting").trim(),
      date: date || new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
      source: source || "demo",
      provider: provider || null,
      transcript: (transcript || "").trim(),
      summary: summary || null,
    };

    state.meetings.unshift(meeting);

    const newTasks = (extractedTasks || []).map((t) => ({
      id: uid("task"),
      meetingId: meeting.id,
      title: t.title,
      description: t.description || "",
      assignee: t.assignee || null,
      priority: t.priority || "Medium",
      deadline: t.deadline || null,
      status: t.status || "Pending",
      createdAt: new Date().toISOString(),
    }));

    if (newTasks.length) {
      state.tasks.unshift(...newTasks);
    }

    saveLocal();
    await apiRequest("/api/meetings", "POST", { meeting, tasks: newTasks });
    return { meeting, tasks: newTasks };
  }

  async function updateMeetingSummary(meetingId, summary, meta) {
    const idx = state.meetings.findIndex((m) => m.id === meetingId);
    if (idx === -1) return null;
    state.meetings[idx] = {
      ...state.meetings[idx],
      summary,
      source: (meta && meta.source) || state.meetings[idx].source,
      provider: (meta && meta.provider !== undefined) ? meta.provider : state.meetings[idx].provider,
      updatedAt: new Date().toISOString(),
    };
    saveLocal();
    await apiRequest(`/api/meetings/${encodeURIComponent(meetingId)}`, "PATCH", {
      summary: state.meetings[idx].summary,
      source: state.meetings[idx].source,
    });
    return state.meetings[idx];
  }

  async function replaceMeetingTasks(meetingId, extractedTasks) {
    // Keep any task already marked In Progress or Completed? Only add new non-duplicate tasks on regenerate
    const existing = state.tasks.filter((t) => t.meetingId === meetingId);
    const existingTitles = new Set(existing.map((t) => t.title.toLowerCase().trim()));
    const created = [];

    for (const t of extractedTasks || []) {
      const key = String(t.title || "").toLowerCase().trim();
      if (!key || existingTitles.has(key)) continue;
      existingTitles.add(key);
      const task = {
        id: uid("task"),
        meetingId,
        title: t.title,
        description: t.description || "",
        assignee: t.assignee || null,
        priority: t.priority || "Medium",
        deadline: t.deadline || null,
        status: "Pending",
        createdAt: new Date().toISOString(),
      };
      state.tasks.unshift(task);
      created.push(task);
      await apiRequest("/api/tasks", "POST", task);
    }

    saveLocal();
    return created;
  }

  async function deleteMeeting(meetingId) {
    state.meetings = state.meetings.filter((m) => m.id !== meetingId);
    state.tasks = state.tasks.filter((t) => t.meetingId !== meetingId);
    saveLocal();
    await apiRequest(`/api/meetings/${encodeURIComponent(meetingId)}`, "DELETE");
  }

  async function addTask(data) {
    const task = {
      id: uid("task"),
      meetingId: data.meetingId || null,
      title: (data.title || "").trim(),
      description: (data.description || "").trim(),
      assignee: data.assignee ? data.assignee.trim() : null,
      priority: data.priority || "Medium",
      deadline: data.deadline ? data.deadline.trim() : null,
      status: data.status || "Pending",
      createdAt: new Date().toISOString(),
    };
    state.tasks.unshift(task);
    saveLocal();
    await apiRequest("/api/tasks", "POST", task);
    return task;
  }

  async function updateTask(taskId, patch) {
    const idx = state.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return null;
    const next = { ...state.tasks[idx], ...patch };
    if ("assignee" in patch) next.assignee = patch.assignee ? String(patch.assignee).trim() : null;
    if ("deadline" in patch) next.deadline = patch.deadline ? String(patch.deadline).trim() : null;
    if ("title" in patch) next.title = String(patch.title || "").trim();
    if ("description" in patch) next.description = String(patch.description || "").trim();
    state.tasks[idx] = next;
    saveLocal();
    await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, "PATCH", next);
    return next;
  }

  async function deleteTask(taskId) {
    state.tasks = state.tasks.filter((t) => t.id !== taskId);
    saveLocal();
    await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, "DELETE");
  }

  window.MeetMindStorage = {
    init,
    getBackendInfo,
    getMeetings,
    getMeetingById,
    getTasks,
    getTasksForMeeting,
    getStats,
    createMeeting,
    updateMeetingSummary,
    replaceMeetingTasks,
    deleteMeeting,
    addTask,
    updateTask,
    deleteTask,
  };
})();
