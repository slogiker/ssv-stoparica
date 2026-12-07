# ⏱️ SSV Stoparica — Web Stopwatch

A browser-based stopwatch designed for Slovenian firefighter **SSV** (*spajanje sesalnega voda*) competitions. This application replaces traditional hardware displays and speakers with a mobile-first, high-precision timing system.

---

## ✨ Key Features

- **🎯 High Precision:** Precision timing with centisecond resolution using `requestAnimationFrame`.
- **🔋 BLE Integration:** Seamlessly connects to wireless **ESP2** stop buttons via Web Bluetooth.
- **🔊 Official Audio:** Integrated GZS (*Gasilska zveza Slovenije*) start signals for both Summer and Winter disciplines.
- **📈 Rich Analytics:** Dynamic, responsive graphs and detailed statistics for tracking team performance.
- **📱 Browser-based:** No install required. Load the site while online; an open session can still time runs and retry saving queued results when the connection returns.
- **💻 Desktop Optimized:** Full-width adaptive layout for large screens and tablets.
- **👥 Multi-User:** Personal accounts to save results, PRs, and paired BLE devices.

---

## 🚀 Quick Start (Docker)

The fastest way to get up and running is using Docker Compose.

1. **Prepare Environment:**
   ```bash
   cp .env.example .env
   # Edit .env and set a unique JWT_SECRET
   ```

2. **Launch:**
   ```bash
   docker compose up -d --build
   ```

3. **Access:**
   The application is now available at **[http://localhost:8742](http://localhost:8742)**.

---

## Local review preview

Use a separate Compose project and the preview override to keep this copy on your computer only. It has its own SQLite volume; it does not use a production database. Put a randomly generated `JWT_SECRET` and a private, unique `ADMIN_PASSWORD` in `.env` (optionally set `ADMIN_EMAIL`; preview defaults to `admin@ssv.test`), then run:

```bash
docker compose -p ssv-local-review -f docker-compose.yml -f docker-compose.preview.yml up -d --build --wait
```

Open `http://localhost:8742/`. For a phone or tablet layout on the same computer, use the browser's responsive design mode. To stop the preview without deleting its data, run the same Compose command with `down` instead of `up -d --build --wait` (do not add `-v`).

---

## 🧪 Testing & Accounts

Normal startup creates **no accounts**. Registration creates ordinary users. For an initial administrator, explicitly set `SSV_BOOTSTRAP_ADMIN=1`, `ADMIN_EMAIL`, and a strong, unique `ADMIN_PASSWORD` in the deployment environment before startup. Both values are required; missing values prevent startup. Compose passes these variables to the backend. Remove the bootstrap flag and password from the deployment configuration after provisioning. Restarting with bootstrap enabled never changes an existing account's role or password, including an ordinary user with the configured email; use an existing administrator to manage roles instead. Changing the environment password does not rotate an existing account password.

The local-only preview override explicitly enables bootstrap and demo fixtures. It requires the private `ADMIN_PASSWORD` described above and creates the admin only if that email is absent. It also creates a demo user (`test@ssv.test`, password `test1234`) and adds 96 sample runs once, spanning eight teams, both disciplines, and dates from today to over a year ago. Existing runs are kept. These publicly known demo credentials are **only for isolated preview**; never enable `SSV_PREVIEW_FIXTURES=1` on a production database or expose the preview publicly. Existing accounts and their passwords are not overwritten.

### Migration and credential rotation

Updating the application does not remove or change any existing accounts, roles, passwords, or runs. Previous versions may already have created `admin@ssv.test` with the publicly known `admin-password`, `test@ssv.test` with `test1234`, or elevated an existing account. Treat these accounts as compromised: using a trusted administrator, audit all users and admin roles, revoke unintended access, and delete or secure the demo account after preserving any needed data. Rotate affected passwords through the application or a controlled administrator recovery procedure; review active access and rotate the `JWT_SECRET` separately if token invalidation is needed. Take a verified backup before administrative changes. This update alone does not remediate previously provisioned credentials.

For local API tests, point `node tools/test-api.js [BASE_URL]` only at an isolated test instance: it creates and deletes test accounts. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` privately in the environment to exercise privileged checks; without a password those checks are skipped. Set `SSV_PREVIEW_FIXTURES=1` for the demo-account checks. Never pass a password as a command argument or commit it to source control. Seed safety tests: `node --test tests/seed-safety.test.js` after installing backend dependencies.

---

In the stopwatch settings, open **Sound Lab** to edit the **Začetek premora** cue. **Shrani na tej napravi** applies the sound in the current browser. Use **Upravljanje zvoka** to import or export a preset file. Administrators can publish a shared preset from the same menu.

## 🛠️ Project Structure

- `frontend/`: Browser interface built with vanilla HTML, CSS and JavaScript.
- `backend/`: Node.js + Express API with SQLite persistence.
- `esp2/`: Arduino firmware for the wireless BLE stop button.
- `tools/`: Utility scripts for device provisioning and QR code generation.
- `scripts/`: Development automation tools.

---

## ⚙️ Hardware Improvements

For competition reliability, it is recommended to add a **100nF capacitor** across the ESP2 stop button pins (GPIO 0 and GND). This provides robust hardware debouncing, making the stop signal bulletproof in high-interference environments.

---

## 👨‍💻 Author

Developed with ❤️ by **[slogiker](https://github.com/slogiker)**.

*This project is built for the firefighter community to modernize training and competition workflows.*
