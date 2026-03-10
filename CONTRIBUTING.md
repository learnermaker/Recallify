# Contributing to Recallify

Thanks for your interest in contributing to Recallify! This project helps students revise more effectively using AI-powered active recall, and community contributions make it better for everyone.

The current version is built for ICSE Class 10 students, but the architecture is designed to support any exam board or curriculum with minimal changes.

## Getting Started

1. Fork the repository
2. Clone your fork:
   ```bash
   git clone https://github.com/YOUR_USERNAME/recallify.git
   cd recallify
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Set up your environment:
   ```bash
   cp .env.example .env
   # Fill in your Firebase config and Gemini API key
   ```
5. Start the dev server:
   ```bash
   npm run dev
   ```

## Development Workflow

1. Create a branch from `main`:
   ```bash
   git checkout -b feature/your-feature-name
   ```
2. Make your changes
3. Run tests to make sure nothing is broken:
   ```bash
   npm test
   ```
4. Run the linter:
   ```bash
   npm run lint
   ```
5. Commit with a clear message:
   ```bash
   git commit -m "Add: brief description of what you did"
   ```
6. Push and open a Pull Request

## Code Style

- TypeScript strict mode — no `any` types unless absolutely necessary
- React functional components with hooks
- Tailwind CSS for styling (no inline styles or CSS modules)
- Services in `src/services/` — keep business logic out of components
- Components in `src/components/` — keep them focused and reusable
- Pages in `src/pages/` — thin wrappers that compose components

## Testing

We use Vitest with fast-check for property-based testing. When adding new services:

- Add unit tests in the same directory (e.g., `myService.test.ts`)
- For core logic (scheduling, scoring, knowledge model), consider adding property-based tests (`.pbt.test.ts`)
- Run the full suite with `npm test`

## Areas Where Help Is Needed

- **Curriculum expansion**: Add support for other exam boards (CBSE, state boards, A-Levels, IB, SAT, etc.)
- **More subjects**: Add question patterns and content extraction rules for subjects beyond the current set
- **Speech recognition**: Improve accuracy for different accents, languages, and regional variations
- **Authentication**: Add Firebase Auth with proper Firestore security rules
- **Mobile performance**: Optimize for low-end devices
- **Accessibility**: Screen reader support, keyboard navigation, high contrast mode
- **Offline mode**: Better service worker caching for revision without internet
- **Internationalization**: Multi-language support for non-English curricula

## Reporting Issues

When filing an issue, please include:
- What you expected to happen
- What actually happened
- Browser and device info
- Steps to reproduce

## Pull Request Guidelines

- Keep PRs focused — one feature or fix per PR
- Include tests for new functionality
- Update the README if you're adding a new feature
- Make sure all existing tests pass before submitting

## Questions?

Open an issue with the "question" label and we'll get back to you.
