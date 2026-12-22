(function () {
  const STOP_WORDS = new Set([
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of",
    "with", "by", "from", "as", "is", "was", "are", "were", "be", "been", "being",
    "have", "has", "had", "do", "does", "did", "will", "would", "shall", "should",
    "can", "could", "may", "might", "must", "that", "this", "these", "those", "it",
    "its", "we", "our", "us", "they", "them", "their", "you", "your", "i", "my",
    "me", "he", "his", "him", "she", "her", "hi", "hello", "good", "morning",
    "afternoon", "evening", "everyone", "today", "thanks", "thank", "welcome",
    "joining", "also", "very", "just", "now", "then", "there", "here", "so", "if",
    "about", "into", "over", "after", "before", "though", "done", "next", "first",
    "please", "need", "needs", "want", "let", "lets", "make", "sure", "well",
    "going", "get", "got", "all", "more", "some", "any", "not", "no", "too",
  ]);

  const NON_PERSON_WORDS = new Set([
    "we", "i", "they", "he", "she", "it", "you", "team", "everyone", "everybody",
    "today", "tomorrow", "overall", "finally", "first", "second", "next", "last",
    "please", "also", "however", "therefore", "overall", "meanwhile", "currently",
    "our", "their", "this", "that", "these", "those", "there", "here", "maybe",
    "meeting", "project", "system", "sprint", "module", "backend", "frontend",
    "workshop", "task", "tasks", "action", "note", "notes", "summary", "readme",
    "hi", "hello", "good", "thanks", "thank", "welcome", "to", "the", "a", "an",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    "january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december",
  ]);

  const DECISION_RE =
    /\b(decided|agreed|finalized|approved|confirmed|settled on|going with|chosen to|chose to|resolved to|switched to|switching to|we will use|we'll use|plan to hold|agreed to|decided to)\b/i;

  const CONCLUSION_RE =
    /\b(overall|to conclude|in conclusion|finally|in summary|wrapping up|bottom line|main goal|on track|ready for|moving forward|next step|takeaway)\b/i;

  const ACTION_RE =
    /\b(will|should|must|need to|needs to|have to|has to|please|assign|assigned|prepare|submit|complete|finalize|design|test|build|deploy|update|fix|send|schedule|create|finish|write|book|review|share|organize|run|check|nice to have)\b/i;

  const LOW_PRIORITY_RE =
    /\b(low priority|optional|nice to have|whenever|later|not urgent|minor|if time permits|can wait)\b/i;

  const HIGH_PRIORITY_RE =
    /\b(high priority|urgent|urgently|asap|critical|immediately|blocker|highest priority|top priority|right away)\b/i;

  const DEADLINE_PATTERNS = [
    /\b(?:by|before|on|due|until)\s+(?:next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
    /\b(?:by|before|due|until)\s+(tomorrow|today|tonight|end of (?:the )?(?:day|week|month)|eod|eow)\b/i,
    /\b(?:by|before|on|due|until)\s+((?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?)\b/i,
    /\b(?:by|before|on|due|until)\s+(\d{1,2}\s+(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+\d{4})?)\b/i,
    /\b(?:by|before|on|due|until)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/i,
    /\b(?:by|before|due)\s+(this week|next week|this month|next month)\b/i,
    /\b(within\s+(?:\d+|one|two|three|four|five|six|seven)\s+(?:hours?|days?|weeks?))\b/i,
  ];

  function splitSentences(text) {
    const cleaned = (text || "").replace(/\s+/g, " ").trim();
    if (!cleaned) return [];
    const parts = cleaned
      .replace(/([.!?])\s+(?=[A-Z0-9"'])/g, "$1\n")
      .split(/\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 8);
    return parts.length ? parts : [cleaned];
  }

  function tokenize(text) {
    return (text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  }

  function computeWordFrequency(sentences) {
    const freq = {};
    sentences.forEach((sentence) => {
      tokenize(sentence).forEach((word) => {
        freq[word] = (freq[word] || 0) + 1;
      });
    });
    return freq;
  }

  function scoreSentence(sentence, freq, idx, total) {
    const words = tokenize(sentence);
    if (!words.length) return 0;
    let score = words.reduce((acc, w) => acc + (freq[w] || 0), 0) / Math.sqrt(words.length);
    if (DECISION_RE.test(sentence)) score += 2.2;
    if (CONCLUSION_RE.test(sentence)) score += 1.6;
    if (ACTION_RE.test(sentence)) score += 1.0;
    if (idx === 0 || idx === total - 1) score += 0.6;
    return score;
  }

  function extractDeadline(sentence) {
    for (const pattern of DEADLINE_PATTERNS) {
      const match = sentence.match(pattern);
      if (match && match[1]) {
        const raw = match[1].trim().replace(/[.,;:]+$/, "");
        if (/^next\s+/i.test(match[0]) && !/^next\s+/i.test(raw)) {
          return "Next " + raw.charAt(0).toUpperCase() + raw.slice(1);
        }
        return raw.charAt(0).toUpperCase() + raw.slice(1);
      }
    }
    return null;
  }

  function isLikelyPerson(name) {
    if (!name) return false;
    const clean = name.trim();
    if (!/^[A-Z][a-z]{2,20}$/.test(clean)) return false;
    return !NON_PERSON_WORDS.has(clean.toLowerCase());
  }

  function extractAssignee(sentence) {
    // Pattern 1: "Rahul will ..." / "Priya should ..." / "Karthik needs to ..." / "Vikram has to ..."
    let m = sentence.match(/\b([A-Z][a-z]{2,20})\s+(?:will|should|must|shall|needs to|need to|has to|is going to|to handle|is responsible for)\b/);
    if (m && isLikelyPerson(m[1])) return m[1];

    // Pattern 2: "Priya, please ..." / "Charan, can you ..."
    m = sentence.match(/(?:^|[.!?;]\s*)([A-Z][a-z]{2,20}),\s*(?:please|can you|could you|kindly|make sure|update|prepare|create|fix|design|test|review|submit|finalize)\b/i);
    if (m && isLikelyPerson(m[1])) return m[1];

    // Pattern 3: "assign Priya to ..." / "assigned to Rahul" / "owner: Ananya" / "responsible: Sneha"
    m = sentence.match(/\b(?:assign(?:ed)?(?:\s+to)?|owner\s*:|assignee\s*:|responsible\s*:)\s+([A-Z][a-z]{2,20})\b/i);
    if (m && isLikelyPerson(m[1])) return m[1];

    return null;
  }

  function extractPriority(sentence) {
    if (HIGH_PRIORITY_RE.test(sentence)) return "High";
    if (LOW_PRIORITY_RE.test(sentence)) return "Low";
    return "Medium";
  }

  function cleanTaskTitle(sentence, assignee) {
    let text = sentence.trim().replace(/[.!?]+$/, "");

    // Strip leading greeting/filler clauses
    text = text.replace(/^(?:also,?\s+|and\s+|then\s+|next,?\s+|meanwhile,?\s+)/i, "");

    // Strip leading assignee phrases
    if (assignee) {
      const esc = assignee.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      text = text.replace(new RegExp(`^${esc},?\\s*(?:please|will|should|must|shall|needs? to|has to|can you|could you|is going to|is responsible for)?\\s*`, "i"), "");
    }

    // Strip generic leading action wrappers
    text = text.replace(
      /^(?:we also need to|we need to|we should|we must|we have to|please|let's|lets|it would be nice to have|it would be nice to|make sure to|don't forget to|action item\s*:|todo\s*:|task\s*:)\s*/i,
      ""
    );

    // Trim trailing priority/deadline metadata so task title stays punchy
    text = text
      .replace(/,?\s*(?:though|which is|that is|as a)\s+(?:low|high|medium|critical|optional)\b.*$/i, "")
      .replace(/\s+(?:urgently|immediately|asap)\b/i, "")
      .replace(/\s+(?:with\s+)?(?:high|medium|low)\s+priority\b/i, "")
      .replace(/\s+(?:by|before|until)\s+(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|tonight|this week|next week|end of (?:the )?(?:day|week|month)|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2})\b.*$/i, "")
      .trim();

    if (!text) text = sentence.trim().replace(/[.!?]+$/, "");

    // Capitalize first character and cap length cleanly
    text = text.charAt(0).toUpperCase() + text.slice(1);
    if (text.length > 78) {
      const words = text.split(/\s+/);
      let short = "";
      for (const w of words) {
        if ((short + " " + w).trim().length > 74) break;
        short = (short + " " + w).trim();
      }
      text = short ? short + "..." : text.slice(0, 75) + "...";
    }
    return text;
  }

  function isDecisionOnlySentence(sentence, assignee) {
    if (assignee) return false;
    const isDecision = DECISION_RE.test(sentence);
    const hasExplicitTask = /\b(need to|needs to|should|must|please|will\s+(?:prepare|create|fix|update|design|test|build|book|write|share|send|submit|finalize)|nice to have)\b/i.test(sentence);
    return isDecision && !hasExplicitTask;
  }

  function isGreetingOrConclusionOnly(sentence) {
    if (/^(?:hi|hello|good morning|good afternoon|good evening|thanks for joining|thank you for joining|welcome to)\b/i.test(sentence)) {
      if (!ACTION_RE.test(sentence) && !DECISION_RE.test(sentence)) return true;
    }
    if (CONCLUSION_RE.test(sentence) && !/\b(need to|please|will\s+(?:prepare|create|fix|update|design|test|build|book|write|share|send|submit|finalize))\b/i.test(sentence)) {
      return true;
    }
    return false;
  }

  function uniqueStrings(list) {
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const key = (item || "").trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(item.trim());
    }
    return out;
  }

  function analyzeTranscriptLocally(transcript, title) {
    const sentences = splitSentences(transcript);
    const freq = computeWordFrequency(sentences);

    const scored = sentences.map((s, idx) => ({
      sentence: s,
      idx,
      score: scoreSentence(s, freq, idx, sentences.length),
    }));

    // Decisions
    const decisions = uniqueStrings(
      sentences.filter((s) => DECISION_RE.test(s))
    ).slice(0, 5);

    // Conclusions
    let conclusions = uniqueStrings(
      sentences.filter((s) => CONCLUSION_RE.test(s))
    ).slice(0, 4);
    if (!conclusions.length && sentences.length >= 2) {
      conclusions = [sentences[sentences.length - 1]];
    }

    // Discussion points (top non-greeting statements)
    const discussionCandidates = scored
      .filter((item) => !/^(?:hi|hello|good morning|good afternoon|good evening)\b/i.test(item.sentence))
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.min(5, Math.max(2, sentences.length)))
      .sort((a, b) => a.idx - b.idx)
      .map((item) => item.sentence);
    const discussionPoints = uniqueStrings(discussionCandidates);

    // Short summary (2-3 highest scoring sentences in original order)
    const shortSummaryParts = scored
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.min(3, sentences.length))
      .sort((a, b) => a.idx - b.idx)
      .map((item) => item.sentence);
    const shortSummary = shortSummaryParts.join(" ");

    // Extracted tasks (strictly avoid inventing missing assignees or deadlines)
    const extractedTasks = [];
    const seenTitles = new Set();

    for (const sentence of sentences) {
      if (!ACTION_RE.test(sentence)) continue;
      if (isGreetingOrConclusionOnly(sentence)) continue;
      const assignee = extractAssignee(sentence);
      if (isDecisionOnlySentence(sentence, assignee)) continue;

      // Skip pure past/status reporting without actionable verbs
      if (/\b(is working|are working|was working|noticed that|reviewed user feedback|now has|currently has)\b/i.test(sentence) && !/\b(will|should|must|please|need to)\b/i.test(sentence)) {
        continue;
      }

      // Skip "we will hold/run a rehearsal" if already captured solely as a future decision
      if (/\bwe\s+will\s+run\s+a\s+full\b/i.test(sentence) && DECISION_RE.test(sentence) && !assignee) {
        continue;
      }

      const taskTitle = cleanTaskTitle(sentence, assignee);
      const titleKey = taskTitle.toLowerCase();
      if (!taskTitle || seenTitles.has(titleKey)) continue;
      seenTitles.add(titleKey);

      const deadline = extractDeadline(sentence);
      const priority = extractPriority(sentence);

      extractedTasks.push({
        title: taskTitle,
        description: sentence,
        assignee: assignee || null,
        priority,
        deadline: deadline || null,
        status: "Pending",
      });
    }

    // Meeting overview
    const topTerms = Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([w]) => w);
    const topicLabel = topTerms.length ? topTerms.join(", ") : "general discussion";
    const taskCountNote = extractedTasks.length
      ? `${extractedTasks.length} action item${extractedTasks.length === 1 ? "" : "s"}`
      : "no explicit action items";
    const decisionCountNote = decisions.length
      ? `${decisions.length} key decision${decisions.length === 1 ? "" : "s"}`
      : "no finalized decisions";
    const meetingLabel = title && title.trim() ? `"${title.trim()}"` : "this meeting";

    const overview = `Analysis of ${meetingLabel} (${sentences.length} statements) covering ${topicLabel}. Identified ${decisionCountNote} and ${taskCountNote} directly from the transcript.`;

    return {
      source: "demo",
      summary: {
        overview,
        shortSummary: shortSummary || sentences[0] || "",
        discussionPoints: discussionPoints.length ? discussionPoints : sentences.slice(0, 3),
        decisions,
        conclusions,
      },
      tasks: extractedTasks,
    };
  }

  function normalizeResult(raw, fallbackSource) {
    const s = raw && raw.summary ? raw.summary : {};
    const toList = (val) =>
      Array.isArray(val)
        ? val.map((x) => String(x || "").trim()).filter(Boolean)
        : [];
    const validPriority = (p) => {
      const lower = String(p || "").toLowerCase();
      if (lower === "high") return "High";
      if (lower === "low") return "Low";
      return "Medium";
    };
    const cleanNullable = (val) => {
      if (val === null || val === undefined) return null;
      const str = String(val).trim();
      if (!str || /^(none|null|n\/a|not specified|not mentioned|unassigned|unknown)$/i.test(str)) {
        return null;
      }
      return str;
    };

    const tasks = Array.isArray(raw && raw.tasks)
      ? raw.tasks
          .map((t) => ({
            title: String((t && (t.title || t.name)) || "").trim(),
            description: String((t && t.description) || "").trim(),
            assignee: cleanNullable(t && (t.assignee || t.assignedPerson)),
            priority: validPriority(t && t.priority),
            deadline: cleanNullable(t && t.deadline),
            status: "Pending",
          }))
          .filter((t) => t.title)
      : [];

    return {
      source: (raw && raw.source) || fallbackSource || "demo",
      provider: (raw && raw.provider) || null,
      summary: {
        overview: String(s.overview || "").trim(),
        shortSummary: String(s.shortSummary || "").trim(),
        discussionPoints: toList(s.discussionPoints),
        decisions: toList(s.decisions),
        conclusions: toList(s.conclusions),
      },
      tasks,
    };
  }

  async function summarizeMeeting({ title, transcript, canCallBackend }) {
    if (canCallBackend) {
      try {
        const res = await fetch("/api/summarize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, transcript }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.summary) {
            return normalizeResult(data, data.source || "ai");
          }
        }
      } catch (_err) {
        // Backend unavailable; fall back transparently to Demo Mode
      }
    }

    // Small intentional delay for clear UX feedback when generating summary
    await new Promise((resolve) => setTimeout(resolve, 450));
    return normalizeResult(analyzeTranscriptLocally(transcript, title), "demo");
  }

  window.MeetMindAnalyzer = {
    analyzeTranscriptLocally,
    summarizeMeeting,
    normalizeResult,
  };
})();
