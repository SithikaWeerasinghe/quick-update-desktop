# Quick Update Desktop

**Quick Update** is a lightweight, local-first floating desktop utility for software developers and QA engineers to capture meeting requirements, client feedback, bug observations, evidence screenshots, reference screenshots, and website links during live meetings.

At the end of a meeting, Quick Update compiles your captured updates into a structured, editable AI prompt alongside labeled screenshot attachments that you can paste directly into your preferred external AI assistant (such as Antigravity, ChatGPT, Claude, or Gemini).

> **100% Local & AI-Independent:** Quick Update does **not** require an AI API key, paid subscription, user account, backend server, or internet connection. It never transmits your notes or screenshots over the network.

---

## Intended Users

- **Software Developers** capturing implementation requirements, supervisor feedback, and visual design references during technical reviews.
- **QA Engineers** logging visual defects, affected page URLs, current-state evidence screenshots, and expected-design references during test sessions.

---

## Main Features

- **Two-View Compact Floating Window (`420×620`)**:
  - **Capture Workspace (Default)**: Dedicated entirely to rapid note, screenshot, and URL capture without clutter.
  - **Prompt Workspace**: Dedicated to template selection, prompt editing, and one-click prompt and screenshot clipboard copying.
- **Always-on-Top Pinning**: Keep the frameless utility floating above video calls, browsers, or IDEs.
- **Dual Screenshot Classification**:
  - **Evidence Screenshots (`E01`, `E02`, …)**: Current state, existing design, or observed bug.
  - **Reference Screenshots (`R01`, `R02`, …)**: Desired design, expected result, or visual example.
  - Switch any attachment between Evidence and Reference roles in one click without losing image data or identity.
- **Validated Reference Website Links**:
  - Attach multiple HTTP/HTTPS reference URLs with optional labels per update.
  - Duplicate prevention and inline validation without ever auto-fetching external websites.
- **Local Deterministic Prompt Generator**:
  - Three specialized templates: **Developer** (default), **QA**, and **General**.
  - Deterministic attachment manifest mapping every `E01`/`R01` label to its source update (`Update 01`, `Update 02`, …).
  - Full-content snapshot hashing that detects any post-generation note edit, role switch, or image modification and locks outdated exports until regenerated.
- **Individual & Grouped Screenshot Clipboard Export**:
  - **Individual Copy (`Copy Image`)**: Copies the original full-resolution screenshot directly to the OS clipboard.
  - **Grouped Contact Sheets (`Copy All Evidence` / `Copy All References`)**: Renders a high-contrast labeled composite contact sheet in memory with automatic batch splitting for large screenshot collections.
- **Light & Dark Themes**:
  - Instant Sun/Moon toggle in the title bar with persistent local theme storage.
- **Reliable Local Session Persistence**:
  - Atomic JSON writes (`current-session.json`), separate screenshot storage (`session-images/`), persistent preferences (`preferences.json`), live save status indicator, and bounded close-and-save coordination so data is never lost when closing the window.

---

## Workflow

### 1. Capture Workspace
1. Type a quick note in the top composer (optional if attaching screenshots or URLs).
2. Attach screenshots from your clipboard:
   - Press **`Ctrl+V`** (or click **`+ Evidence`**) to attach an **Evidence** screenshot.
   - Press **`Ctrl+Shift+V`** (or click **`+ Reference`**) to attach a **Reference** screenshot.
3. Click **`+ URL`** to add one or more HTTP/HTTPS reference links with optional labels.
4. Press **`Ctrl+Enter`** (or click **`Add Update`**) to save the update card.
5. Click any captured update card to edit its note, edit/add URLs, switch screenshot roles (`E01 · Evid` ↔ `R01 · Ref`), enlarge thumbnails, or paste additional screenshots directly into that card.

### 2. Prompt Workspace & Screenshot Copying
1. Click the fixed bottom **`Generate AI Prompt →`** button to compile your updates locally and open the Prompt Workspace.
2. Choose between **Developer**, **QA**, or **General** templates, and optionally edit the generated prompt text.
3. Click **`Copy Complete Prompt`** and paste (`Ctrl+V`) the prompt text into your external AI assistant.
4. Copy and paste your screenshots separately (the OS clipboard holds one item at a time — paste each copied item into your AI assistant before copying the next):
   - Click **`Copy All Evidence`** or **`Copy All References`** to copy a labeled contact sheet (`E01`, `E02`, …) in one paste, or use the per-batch buttons when a large collection is split into multiple batches.
   - Or click **`Copy Image`** on any individual attachment card to copy that screenshot at its original full resolution.

---

## Keyboard Shortcuts

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| **`Ctrl+V`** | Capture Workspace | Paste clipboard image as an **Evidence** screenshot (or paste normal text when the clipboard contains text) |
| **`Ctrl+Shift+V`** | Capture Workspace | Paste clipboard image as a **Reference** screenshot |
| **`Ctrl+Enter`** | Capture Workspace | Commit the current Quick Capture draft as an update |
| **`Escape`** | Global | Close the open screenshot preview modal, confirmation dialog, or inline URL form |
| **`F12`** | Development Build | Toggle Electron Developer Tools |

---

## Local Storage & Privacy

- All session data is stored locally in your OS user data directory (`%APPDATA%\quick-update-desktop` on Windows):
  - `current-session.json`: Active updates, notes, reference URLs, generated prompt, and attachment manifest.
  - `session-images/`: Captured screenshot image files.
  - `preferences.json`: Persisted theme preference (`dark` or `light`).
- **Privacy Notice**: Captured data is stored as standard local files (not encrypted at rest). Quick Update never connects to external servers, never auto-fetches reference URLs, and never transmits telemetry. You have complete control over what you copy to your clipboard and paste into external AI tools.

---

## Technology Stack

- **Runtime**: Electron 43 (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`)
- **Frontend**: React 18, TypeScript 5, CSS Custom Properties (Light & Dark themes)
- **Bundler & Tooling**: Vite 5, Electron Forge 7, ESLint 8, Node.js built-in test runner (`node:test`)

---

## Development Setup & Verification Commands

### 1. Install dependencies
```powershell
npm install
```

### 2. Start the desktop application in development mode
```powershell
npm start
```

### 3. Run automated verification checks
```powershell
# Run ESLint across all TypeScript and React files
npm run lint

# Run TypeScript compiler typechecking
npm run typecheck

# Run the automated test suite (23 unit & integration tests)
npm test
```

---

## Known Limitations

- **Single-Item OS Clipboard**: Standard OS clipboards hold one item (either text or a single image) at a time. You must paste the prompt text into your AI assistant first, then copy and paste your screenshot contact sheet(s) or individual images.
- **Contact Sheet Scaling**: Grouped contact sheets fit screenshots within a `1280px`-wide canvas (`max 760px` card image height, up to 4 screenshots per batch, `12 MP` max sheet pixel area) while preserving exact aspect ratios. For pixel-level inspection of very large 4K screenshots, use each attachment's individual **`Copy Image`** button to copy the unscaled original image.
- **Single Active Session**: Quick Update manages one active meeting session at a time (`current-session.json`), with a single-instance application lock to prevent concurrent overwrites.
