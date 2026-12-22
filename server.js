/**
 * MeetMind AI — Zero-Dependency Secure Backend Server (Node.js 18+)
 *
 * Serves the static MeetMind AI frontend and provides secure server-side API
 * endpoints so AI and Supabase API keys are NEVER exposed to the browser.
 *
 * Usage:
 *   1. Copy .env.example to .env and add your keys (optional).
 *   2. Run: node server.js
 *   3. Open: http://localhost:3000
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT_DIR = path.resolve(__dirname);

// Minimal .env loader (no external dependencies required)
function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

const PORT = Number(process.env.PORT || 3000);
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const OPENAI_API_KEY = (process.env.OPENAI_API_KEY || "").trim();
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ""
).trim();

const aiProvider = GEMINI_API_KEY ? "Gemini" : OPENAI_API_KEY ? "OpenAI" : null;
const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

const ALLOWED_STATIC_PREFIXES = ["/css/", "/js/"];
const ALLOWED_STATIC_FILES = new Set(["/", "/index.html"]);

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

function readBody(req, maxBytes = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_err) {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function buildSystemPrompt() {
  return `You are MeetMind AI, an expert meeting summarization and task extraction assistant.
Analyze the provided meeting transcript and return ONLY valid JSON matching this exact schema:
{
  "summary": {
    "overview": "Concise 1-2 sentence overview of the meeting purpose and scope.",
    "shortSummary": "Clear 2-4 sentence executive summary of the conversation.",
    "discussionPoints": ["Point 1", "Point 2"],
    "decisions": ["Decision 1"],
    "conclusions": ["Conclusion 1"]
  },
  "tasks": [
    {
      "title": "Short actionable task title",
      "description": "Brief description from the transcript",
      "assignee": null,
      "priority": "High | Medium | Low",
      "deadline": null
    }
  ]
}
Strict rules:
- Extract every actionable task explicitly discussed.
- Do NOT invent missing deadlines. If no deadline is explicitly mentioned, set "deadline" to null.
- Do NOT invent missing assigned persons. If no person is explicitly mentioned, set "assignee" to null.
- Use priority "High", "Medium", or "Low" based on urgency/context (default "Medium").
- Return JSON only, with no markdown fences or extra commentary.`;
}

function extractJsonObject(text) {
  const cleaned = String(text || "").trim();
  try {
    return JSON.parse(cleaned);
  } catch (_err) {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("AI response did not contain valid JSON.");
  }
}

async function callGemini(title, transcript) {
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: buildSystemPrompt() }] },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Meeting Title: ${title || "Untitled Meeting"}\n\nTranscript:\n${transcript}`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API request failed with status ${res.status}`);
  }
  const data = await res.json();
  const text =
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text;
  return extractJsonObject(text);
}

async function callOpenAI(title, transcript) {
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildSystemPrompt() },
        {
          role: "user",
          content: `Meeting Title: ${title || "Untitled Meeting"}\n\nTranscript:\n${transcript}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI API request failed with status ${res.status}`);
  }
  const data = await res.json();
  const text =
    data &&
    data.choices &&
    data.choices[0] &&
    data.choices[0].message &&
    data.choices[0].message.content;
  return extractJsonObject(text);
}

// Supabase REST helper
async function supabaseFetch(endpoint, options = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase error ${res.status}: ${errText}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function mapMeetingToDb(m) {
  return {
    id: m.id,
    title: m.title,
    date: m.date,
    transcript: m.transcript,
    summary: m.summary,
    source: m.source || "demo",
    provider: m.provider || null,
    created_at: m.createdAt || new Date().toISOString(),
  };
}

function mapMeetingFromDb(row) {
  return {
    id: row.id,
    title: row.title,
    date: row.date,
    transcript: row.transcript,
    summary: row.summary,
    source: row.source || "demo",
    provider: row.provider || null,
    createdAt: row.created_at,
  };
}

function mapTaskToDb(t) {
  return {
    id: t.id,
    meeting_id: t.meetingId || null,
    title: t.title,
    description: t.description || "",
    assignee: t.assignee || null,
    priority: t.priority || "Medium",
    deadline: t.deadline || null,
    status: t.status || "Pending",
    created_at: t.createdAt || new Date().toISOString(),
  };
}

function mapTaskFromDb(row) {
  return {
    id: row.id,
    meetingId: row.meeting_id || null,
    title: row.title,
    description: row.description || "",
    assignee: row.assignee || null,
    priority: row.priority || "Medium",
    deadline: row.deadline || null,
    status: row.status || "Pending",
    createdAt: row.created_at,
  };
}

function serveStatic(reqPath, res) {
  const safePath = reqPath === "/" ? "/index.html" : reqPath;
  const isAllowed =
    ALLOWED_STATIC_FILES.has(safePath) ||
    ALLOWED_STATIC_PREFIXES.some((prefix) => safePath.startsWith(prefix));

  if (!isAllowed || safePath.includes("..")) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const fullPath = path.resolve(ROOT_DIR, "." + safePath);
  if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;

  try {
    // Health check (never returns secret values)
    if (req.method === "GET" && pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        aiConfigured: Boolean(aiProvider),
        aiProvider,
        storageMode: supabaseConfigured ? "supabase" : "local",
      });
    }

    // Secure AI summarization endpoint
    if (req.method === "POST" && pathname === "/api/summarize") {
      if (!aiProvider) {
        return sendJson(res, 503, {
          error: "No AI API key configured on the server. Running in Demo Mode.",
          configured: false,
        });
      }
      const body = await readBody(req);
      const transcript = String(body.transcript || "").trim();
      const title = String(body.title || "").trim();
      if (!transcript) {
        return sendJson(res, 400, { error: "Transcript text is required." });
      }
      const parsed =
        aiProvider === "Gemini"
          ? await callGemini(title, transcript)
          : await callOpenAI(title, transcript);

      return sendJson(res, 200, {
        source: "ai",
        provider: aiProvider,
        summary: parsed.summary || {},
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      });
    }

    // Optional Supabase persistence routes (no auth required for prototype)
    if (pathname === "/api/meetings" && req.method === "GET") {
      if (!supabaseConfigured) return sendJson(res, 503, { error: "Supabase not configured." });
      const rows = await supabaseFetch("meetings?select=*&order=created_at.desc");
      return sendJson(res, 200, (rows || []).map(mapMeetingFromDb));
    }

    if (pathname === "/api/meetings" && req.method === "POST") {
      if (!supabaseConfigured) return sendJson(res, 503, { error: "Supabase not configured." });
      const body = await readBody(req);
      const meeting = body.meeting;
      const tasks = Array.isArray(body.tasks) ? body.tasks : [];
      if (meeting) {
        await supabaseFetch("meetings", {
          method: "POST",
          body: JSON.stringify(mapMeetingToDb(meeting)),
        });
      }
      if (tasks.length) {
        await supabaseFetch("tasks", {
          method: "POST",
          body: JSON.stringify(tasks.map(mapTaskToDb)),
        });
      }
      return sendJson(res, 201, { ok: true });
    }

    if (pathname.startsWith("/api/meetings/") && req.method === "PATCH") {
      if (!supabaseConfigured) return sendJson(res, 503, { error: "Supabase not configured." });
      const id = decodeURIComponent(pathname.slice("/api/meetings/".length));
      const body = await readBody(req);
      await supabaseFetch(`meetings?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          summary: body.summary,
          source: body.source || "demo",
        }),
      });
      return sendJson(res, 200, { ok: true });
    }

    if (pathname.startsWith("/api/meetings/") && req.method === "DELETE") {
      if (!supabaseConfigured) return sendJson(res, 503, { error: "Supabase not configured." });
      const id = decodeURIComponent(pathname.slice("/api/meetings/".length));
      await supabaseFetch(`meetings?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === "/api/tasks" && req.method === "GET") {
      if (!supabaseConfigured) return sendJson(res, 503, { error: "Supabase not configured." });
      const rows = await supabaseFetch("tasks?select=*&order=created_at.desc");
      return sendJson(res, 200, (rows || []).map(mapTaskFromDb));
    }

    if (pathname === "/api/tasks" && req.method === "POST") {
      if (!supabaseConfigured) return sendJson(res, 503, { error: "Supabase not configured." });
      const body = await readBody(req);
      await supabaseFetch("tasks", {
        method: "POST",
        body: JSON.stringify(mapTaskToDb(body)),
      });
      return sendJson(res, 201, { ok: true });
    }

    if (pathname.startsWith("/api/tasks/") && req.method === "PATCH") {
      if (!supabaseConfigured) return sendJson(res, 503, { error: "Supabase not configured." });
      const id = decodeURIComponent(pathname.slice("/api/tasks/".length));
      const body = await readBody(req);
      await supabaseFetch(`tasks?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(mapTaskToDb({ ...body, id })),
      });
      return sendJson(res, 200, { ok: true });
    }

    if (pathname.startsWith("/api/tasks/") && req.method === "DELETE") {
      if (!supabaseConfigured) return sendJson(res, 503, { error: "Supabase not configured." });
      const id = decodeURIComponent(pathname.slice("/api/tasks/".length));
      await supabaseFetch(`tasks?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return sendJson(res, 200, { ok: true });
    }

    if (pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "API route not found" });
    }

    return serveStatic(pathname, res);
  } catch (err) {
    console.error("Server error:", err.message);
    return sendJson(res, 500, { error: "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`MeetMind AI server running at http://localhost:${PORT}`);
  console.log(`AI Engine: ${aiProvider ? aiProvider + " (configured)" : "Demo Mode (no API key set)"}`);
  console.log(`Storage:   ${supabaseConfigured ? "Supabase (configured)" : "Local Storage fallback"}`);
});
