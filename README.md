# Recallify — AI-Powered Exam Revision Engine

> *"Don't make me study more. Help me remember what I already studied."*

Recallify is an AI-powered, voice-driven revision app that uses active recall — the most effective study technique — to help students remember what they've already learned and perform better in exams.

Upload your textbook PDFs or paste a URL. The AI extracts content, generates exam-style questions, and runs voice-guided revision sessions that feel like studying with a warm, encouraging tutor.

**Current version**: Built for ICSE Class 10 students, with plans to expand to other curricula and exam boards.

![Tech Stack](https://img.shields.io/badge/React-18-blue) ![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue) ![Gemini](https://img.shields.io/badge/Gemini_2.5-Flash-orange) ![Firebase](https://img.shields.io/badge/Firebase-Firestore-yellow) ![Tests](https://img.shields.io/badge/Tests-170%2B-green) ![License](https://img.shields.io/badge/License-MIT-green)

---

## What It Does

**Admin Panel** — Upload study material and manage content:
- Upload scanned textbook PDFs → AI extracts concepts, definitions, keywords, formulas
- Paste URLs from educational sites → auto-scrapes and imports content
- Smart hierarchy auto-detection: Subject → Module → Chapter
- Auto-generates exam-style questions from extracted content
- Review and manage the question bank

**Student Interface** — Voice-guided revision sessions:
- Tap "Start Revision" → AI picks your weakest topics automatically
- Questions read aloud via text-to-speech
- Answer by speaking → AI evaluates meaning, not exact words
- Warm, conversational feedback like a tutor at home
- Hints after silence, concept explanations for wrong answers
- Spaced repetition scheduling based on your forgetting curve
- Listen Mode for exam-night passive revision
- Dashboard with per-chapter confidence scores and weak area tracking

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                  RECALLIFY (React + Vite)            │
├────────────────────────┬────────────────────────────┤
│     ADMIN PANEL        │    STUDENT INTERFACE       │
│  • PDF Upload          │  • Voice Revision Session  │
│  • URL Import          │  • Listen Mode             │
│  • Hierarchy Manager   │  • Confidence Dashboard    │
│  • Question Bank       │  • Score Tracking          │
├────────────────────────┴────────────────────────────┤
│              INTELLIGENT REVISION ENGINE             │
│  ┌──────────────┐ ┌──────────────┐ ┌─────────────┐ │
│  │ Knowledge    │ │ Question     │ │ Revision    │ │
│  │ Model        │ │ Generator    │ │ Scheduler   │ │
│  ├──────────────┤ ├──────────────┤ ├─────────────┤ │
│  │ Answer       │ │ Content      │ │ Confidence  │ │
│  │ Evaluator    │ │ Processor    │ │ Tracker     │ │
│  └──────────────┘ └──────────────┘ └─────────────┘ │
├─────────────────────────────────────────────────────┤
│  Gemini 2.5 Flash  │  Firebase Firestore + Storage  │
└─────────────────────────────────────────────────────┘
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript 5.8, Tailwind CSS 4 |
| Build | Vite 6 |
| AI | Google Gemini 2.5 Flash (extraction, generation, evaluation) |
| Database | Firebase Firestore (all data persisted in cloud) |
| Storage | Firebase Storage (PDF uploads) |
| Voice | Web Speech API (SpeechRecognition + SpeechSynthesis) |
| Testing | Vitest, fast-check (property-based testing) |
| PWA | Service worker, installable on mobile home screen |

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 18+ 
- A [Firebase](https://console.firebase.google.com) project with Firestore and Storage enabled
- A [Google Gemini API key](https://aistudio.google.com/apikey) (free tier works)

### 1. Clone and install

```bash
git clone https://github.com/YOUR_USERNAME/recallify.git
cd recallify
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and fill in your Firebase config and Gemini API key:

```env
VITE_FIREBASE_API_KEY=your-firebase-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
VITE_FIREBASE_APP_ID=your-app-id
VITE_GEMINI_API_KEY=your-gemini-api-key
```

### 3. Set up Firebase

In the [Firebase Console](https://console.firebase.google.com):

1. Create a new project (or use an existing one)
2. Enable **Cloud Firestore** (start in test mode for development)
3. Enable **Firebase Storage**
4. Go to Project Settings → General → Your apps → Add a web app
5. Copy the config values into your `.env`

Also store your Gemini API key in Firestore so the app can access it at runtime:
- Collection: `config`
- Document ID: `gemini-api-key`
- Field: `value` → your Gemini API key

### 4. Deploy Firestore rules

The included `firestore.rules` file uses open rules for development. For production, add proper authentication rules.

### 5. Run the app

```bash
npm run dev
```

Open http://localhost:5173 in Chrome (best Web Speech API support).

### 6. Run tests

```bash
npm test
```

170+ tests across 17 test files, including property-based tests.

---

## Project Structure

```
src/
├── App.tsx                          # Root router (admin + student routes)
├── main.tsx                         # Entry point
├── index.css                        # Tailwind CSS + custom theme
├── types/index.ts                   # All TypeScript interfaces
│
├── services/                        # Core business logic
│   ├── knowledgeModel.ts            # Student knowledge model (mastery tracking)
│   ├── revisionScheduler.ts         # Spaced repetition question selection
│   ├── questionGenerator.ts         # ICSE-aware question generation via Gemini
│   ├── answerEvaluator.ts           # Meaning-based answer evaluation via Gemini
│   ├── confidenceTracker.ts         # Per-concept/chapter readiness scoring
│   ├── contentProcessor.ts          # PDF upload + content extraction pipeline
│   ├── geminiExtractor.ts           # Gemini API for structured content extraction
│   ├── webScraper.ts                # URL content scraping (3-tier fallback)
│   ├── hierarchyDetector.ts         # Auto-detect subject/module/chapter from content
│   ├── sessionManager.ts            # Revision session orchestration
│   ├── geminiLive.ts                # Gemini Live WebSocket (optional voice)
│   ├── rateLimiter.ts               # Token-bucket rate limiter for API calls
│   ├── offlineCache.ts              # Offline data caching
│   ├── speechSynthesis.ts           # TTS service wrapper
│   └── firestore/                   # Firestore CRUD operations
│       ├── subjects.ts, modules.ts, chapters.ts
│       ├── questions.ts, sessions.ts, answers.ts
│       ├── students.ts, conceptMastery.ts
│       ├── extractedContent.ts, config.ts
│       ├── retry.ts                 # Retry with exponential backoff
│       └── index.ts                 # Barrel export
│
├── pages/                           # Route-level page components
│   ├── AdminPanel.tsx               # Admin layout with sidebar nav
│   ├── StudentInterface.tsx         # Student layout with bottom tabs
│   ├── admin/
│   │   ├── ContentUploadPage.tsx    # PDF upload + URL import
│   │   ├── HierarchyManagementPage.tsx
│   │   └── QuestionBankPage.tsx
│   └── student/
│       ├── RevisionSessionPage.tsx  # Voice-guided Q&A session
│       ├── ListenModePage.tsx       # Passive audio revision
│       └── DashboardPage.tsx        # Scores + confidence
│
├── components/                      # Reusable UI components
│   ├── admin/
│   │   ├── ContentUpload/           # PDFUploader, URLInput, ExtractionPreview
│   │   ├── HierarchyManager/       # SubjectTree, editors, ConfirmDialog
│   │   └── QuestionBank/           # QuestionList, QuestionEditor, QuestionStats
│   ├── student/
│   │   ├── RevisionSession/        # QuestionDisplay, FeedbackDisplay, etc.
│   │   ├── ListenMode/             # ContentPlayer, PlaybackControls
│   │   └── Dashboard/              # ScoreSheet, WeakTopics, ImprovementChart
│   └── shared/                      # ApiKeySetup, ErrorBoundary, etc.
│
└── lib/
    ├── firebase.ts                  # Firebase initialization
    └── registerSW.ts               # Service worker registration
```

---

## How It Works

### Content Ingestion (Admin)

1. Upload scanned textbook PDFs or paste a URL from an educational site
2. Gemini 2.5 Flash extracts structured content: concepts, definitions, keywords, formulas
3. The hierarchy detector auto-organizes content into Subject → Module → Chapter
4. The question generator creates exam-style questions (short answer, definitions, MCQ, long answer, fill-in-the-blank) weighted by what actually appears in exams

### Revision Session (Student)

1. Student taps "Start Revision" — no setup, no choices
2. The knowledge model identifies the student's weakest topics
3. The revision scheduler picks questions using spaced repetition + weak-area priority
4. Questions are read aloud via TTS
5. Student answers by speaking — the answer evaluator checks meaning, not exact words
6. Warm, conversational feedback with hints and concept explanations
7. All results feed back into the knowledge model, updating mastery scores

### Exam Intelligence

The app is not a generic quiz tool. It understands exam patterns and adapts to them:
- Compulsory short answers → drilled as high-priority guaranteed marks
- Long answers with choices → keyword emphasis and step-wise completeness
- Step-wise marking → feedback emphasizes method, not just final answer
- Exact keywords → extracts and drills the terms examiners look for

**Current implementation**: Optimized for ICSE Class 10 exam patterns (Section A/B structure, step-wise marking, keyword-based evaluation). The architecture is designed to support other exam boards with minimal changes.

---

## Key Design Decisions

- All questions are pre-generated during content upload, not during revision sessions — zero lag when the student taps "Start"
- Answer evaluation is meaning-based, not string matching — students speak naturally
- The knowledge model is persistent in Firestore — close the browser, come back days later, it remembers everything
- Voice-first interaction with minimal screen touch — designed for tired students who can't read more notes
- The app persona is a warm, encouraging tutor — never says "Wrong", always forward-looking

---

## Screenshots

> Screenshots coming soon. To see the app in action, clone the repo and run `npm run dev`.

---

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions and guidelines.

Areas where help is especially appreciated:
- Expanding to other exam boards (CBSE, state boards, international curricula)
- Adding more subjects and question patterns
- Improving speech recognition accuracy for different accents and languages
- Adding authentication and proper Firestore security rules
- Performance optimization for mobile devices
- Accessibility improvements
- Offline mode enhancements

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

---

## Acknowledgements

- Built with [Google Gemini](https://ai.google.dev/) for AI-powered content extraction and evaluation
- [Firebase](https://firebase.google.com/) for real-time database and file storage
- [Vite](https://vitejs.dev/) + [React](https://react.dev/) + [Tailwind CSS](https://tailwindcss.com/) for the frontend
- [fast-check](https://github.com/dubzzz/fast-check) for property-based testing
- Inspired by the real needs of students preparing for exams
