(function () {
  const SAMPLE_TRANSCRIPTS = [
    {
      id: "sample-capstone",
      label: "BTech Capstone Sync",
      title: "BTech AI-ML Capstone Weekly Sync",
      transcript:
        "Good morning everyone. Today let's review progress on our MeetMind AI capstone project. The speech recognition module is working cleanly in Chrome and Edge, and our evaluation dataset now has 45 sample meetings. We decided to use FastAPI for the backend API and store meeting records in Supabase without authentication for the prototype demo. Rahul will finalize the dataset preprocessing notebook by Friday. Priya, please design the evaluation metrics chart and test summary accuracy with high priority by next Monday. Charan will prepare the mid-semester presentation slides by December 28. We also need to update the README installation guide, though that is low priority and can be done later. Overall, everyone agreed that the core workflow is on track and ready for the faculty review next week.",
    },
    {
      id: "sample-sprint",
      label: "Product Sprint Planning",
      title: "Mobile App Sprint Planning Meeting",
      transcript:
        "Hi team, welcome to the Sprint 4 planning meeting. First, we reviewed user feedback from beta testing and noticed that onboarding takes too many steps. We agreed to simplify the landing screen and remove unnecessary signup popups. Ananya will update the onboarding UI wireframes urgently by tomorrow. Karthik should fix the audio pause bug on Safari before Friday. We also finalized switching our notification alerts to lightweight toast messages instead of browser popups. Sneha will write automated test cases for task status filtering. We must also review the API response timeout settings, which is critical before deployment. To conclude, our main goal this sprint is reliability and faster speech-to-summary turnaround.",
    },
    {
      id: "sample-club",
      label: "AI Club Workshop Prep",
      title: "College AI Club Workshop Planning",
      transcript:
        "Thanks for joining the AI Club planning call. We are organizing a one-day hands-on workshop on Prompt Engineering and Speech AI for second-year students. We decided to hold the event in Seminar Hall B with a target of 80 participants. Vikram will book the seminar hall and projector by Wednesday. Meera, please create the registration Google Form and share the poster draft by Thursday. We should also prepare three live demo notebooks showing speech-to-text summarization. It would be nice to have printed feedback sheets as a low priority task. Finally, everyone confirmed that we will run a full technical rehearsal one day before the workshop to avoid any audio issues.",
    },
  ];

  function createInitialSeedData() {
    const meeting1Id = "mtg-seed-1";
    const meeting2Id = "mtg-seed-2";

    const meetings = [
      {
        id: meeting1Id,
        title: "BTech AI-ML Capstone Weekly Sync",
        date: "2026-12-20",
        createdAt: "2026-12-20T10:30:00.000Z",
        source: "demo",
        transcript: SAMPLE_TRANSCRIPTS[0].transcript,
        summary: {
          overview:
            "Weekly progress review for the MeetMind AI BTech capstone covering speech recognition readiness, backend architecture choices, dataset preparation, and upcoming faculty review deliverables.",
          shortSummary:
            "The team confirmed that live speech recognition is working in Chrome and Edge with 45 sample meetings ready. They decided on FastAPI and Supabase for the no-auth prototype backend and assigned dataset, evaluation, and presentation tasks ahead of next week's faculty review.",
          discussionPoints: [
            "Speech recognition module is working cleanly in Chrome and Edge browsers.",
            "The evaluation dataset currently contains 45 sample meeting transcripts.",
            "Backend stack and no-authentication prototype storage options were reviewed.",
            "README documentation updates were flagged as low priority for later completion.",
          ],
          decisions: [
            "Use FastAPI for the backend API layer.",
            "Store meeting records in Supabase without user authentication for the prototype demo.",
            "Proceed with the current core workflow for next week's faculty review.",
          ],
          conclusions: [
            "The core MeetMind AI workflow is on track for the faculty review next week.",
            "High-priority focus remains on evaluation metrics and dataset finalization before the presentation.",
          ],
        },
      },
      {
        id: meeting2Id,
        title: "AI Club Workshop Planning",
        date: "2026-12-18",
        createdAt: "2026-12-18T14:15:00.000Z",
        source: "demo",
        transcript: SAMPLE_TRANSCRIPTS[2].transcript,
        summary: {
          overview:
            "Planning session for a one-day college AI Club hands-on workshop focused on Prompt Engineering and Speech AI for second-year students.",
          shortSummary:
            "The team finalized Seminar Hall B for an 80-student workshop and assigned logistics, registration form creation, and demo preparation. A full technical rehearsal will be conducted the day before the event.",
          discussionPoints: [
            "Workshop topic focuses on Prompt Engineering and Speech AI for second-year students.",
            "Expected capacity is 80 participants in Seminar Hall B.",
            "Three live demo notebooks will showcase speech-to-text summarization.",
            "Printed feedback sheets are optional and low priority.",
          ],
          decisions: [
            "Host the workshop in Seminar Hall B with a target of 80 participants.",
            "Run a full technical rehearsal one day before the workshop to prevent audio issues.",
          ],
          conclusions: [
            "Logistics and preparation tasks are assigned with clear mid-week deadlines.",
            "The technical rehearsal will verify microphone and audio setup before the live session.",
          ],
        },
      },
    ];

    const tasks = [
      {
        id: "task-seed-1",
        meetingId: meeting1Id,
        title: "Finalize dataset preprocessing notebook",
        description: "Complete cleaning and preparation of the 45-meeting evaluation dataset notebook.",
        assignee: "Rahul",
        priority: "Medium",
        deadline: "Friday",
        status: "In Progress",
        createdAt: "2026-12-20T10:35:00.000Z",
      },
      {
        id: "task-seed-2",
        meetingId: meeting1Id,
        title: "Design evaluation metrics chart & test accuracy",
        description: "Build metrics visualizations and evaluate summarization accuracy on sample transcripts.",
        assignee: "Priya",
        priority: "High",
        deadline: "Next Monday",
        status: "Pending",
        createdAt: "2026-12-20T10:36:00.000Z",
      },
      {
        id: "task-seed-3",
        meetingId: meeting1Id,
        title: "Prepare mid-semester presentation slides",
        description: "Create the project demo slides covering architecture, speech-to-text, and AI workflow.",
        assignee: "Charan",
        priority: "Medium",
        deadline: "December 28",
        status: "Pending",
        createdAt: "2026-12-20T10:37:00.000Z",
      },
      {
        id: "task-seed-4",
        meetingId: meeting1Id,
        title: "Update README installation guide",
        description: "Refresh setup steps and backend configuration notes in the project README.",
        assignee: null,
        priority: "Low",
        deadline: null,
        status: "Pending",
        createdAt: "2026-12-20T10:38:00.000Z",
      },
      {
        id: "task-seed-5",
        meetingId: meeting2Id,
        title: "Book Seminar Hall B and projector",
        description: "Reserve the venue and audio-visual projector setup for the 80-student workshop.",
        assignee: "Vikram",
        priority: "Medium",
        deadline: "Wednesday",
        status: "Completed",
        createdAt: "2026-12-18T14:20:00.000Z",
      },
      {
        id: "task-seed-6",
        meetingId: meeting2Id,
        title: "Create registration form & poster draft",
        description: "Set up the Google Form for signups and prepare the initial promotional poster.",
        assignee: "Meera",
        priority: "Medium",
        deadline: "Thursday",
        status: "In Progress",
        createdAt: "2026-12-18T14:21:00.000Z",
      },
      {
        id: "task-seed-7",
        meetingId: meeting2Id,
        title: "Prepare three live demo notebooks",
        description: "Create hands-on notebooks demonstrating speech-to-text summarization live.",
        assignee: null,
        priority: "Medium",
        deadline: null,
        status: "Pending",
        createdAt: "2026-12-18T14:22:00.000Z",
      },
    ];

    return { meetings, tasks };
  }

  window.MeetMindSamples = {
    SAMPLE_TRANSCRIPTS,
    createInitialSeedData,
  };
})();
