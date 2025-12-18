SLA Visual Board

A browser-only, offline-first SLA visual management board for operational awareness.

This tool provides a sticky-note style board where tickets visually age over time based on SLA usage — no backend, no authentication, no APIs, no dependencies.

Designed for NOC / SOC / Ops / Support management where visual awareness matters more than workflow enforcement.

✨ Features

🟨 Visual SLA aging

Automatic color progression: Green → Yellow → Orange → Red → Breached

Optional color-blind friendly palette

📝 Sticky notes for tickets

Ticket ID, Priority, Owner, Created Time (required)

Optional description, tags, assignee, SLA override, link

⏱ Configurable SLA per priority (P1–P4)

🔄 Update tickets

Optional SLA reset on update

Full activity history per ticket

✅ Resolved tickets

Closed tickets move to a dedicated Resolved tray at the bottom

SLA timer stops and card is visually marked RESOLVED

🧲 Drag & drop board

Pan, zoom, lock board (read-only mode)

Optional swim lanes by priority

🔍 Filters & metrics

Filter by status, priority, owner, text

Live metrics: total, at-risk, critical, breached

💾 Persistence

Auto-save to LocalStorage

Export / Import board state as JSON

📴 Offline-first

Works fully offline after first load

🚫 What This Is Not

❌ Not a ticketing system

❌ No backend

❌ No API calls

❌ No authentication

❌ No external dependencies

This tool is for visual awareness and management oversight, not workflow enforcement.

🧠 Architecture Overview

Pure frontend

Vanilla JavaScript, HTML, CSS

Local persistence via:

localStorage

downloadable JSON files

Two runtime modes:

Single-file build (dist/) → works via file://

Modular source (src/) → for development

📁 Repository Structure
sla-visual-board/
├── dist/
│   └── index.html        # Single-file build (recommended for users)
├── src/
│   ├── index.html        # Dev entry (ES modules)
│   ├── css/
│   │   └── styles.css
│   └── js/
│       ├── app.js        # Main controller
│       ├── store.js      # State + persistence
│       └── utils.js      # Helpers
├── README.md
└── LICENSE

▶️ How to Run
✅ Recommended (No Server, Offline)

Just open:

dist/index.html


Double-click it

Works with file://

No CORS issues

Fully offline

🛠 Development Mode (Modules)

ES modules require a local web server.

Option A: Python
cd src
python -m http.server 8080


Open:

http://localhost:8080

Option B: Node
cd src
npx serve .

💾 Saving & Loading Boards

Save File → downloads a JSON snapshot of the board

Load File → restores a previously saved board

LocalStorage is used automatically for quick recovery

JSON files are portable and versioned.

⌨️ Keyboard Shortcuts
Key	Action
A	Add ticket
S	Open settings
Space + Drag	Pan board
Ctrl / Cmd + Scroll	Zoom
Enter (on card)	Edit ticket
♿ Accessibility

High-contrast UI

Color-blind safe mode

Keyboard operable

Reduced motion support

🔒 Security & Privacy

No network calls

No telemetry

No cookies

No tracking

All data stays in the browser or exported JSON
