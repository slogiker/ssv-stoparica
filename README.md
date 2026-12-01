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

Use a separate Compose project and the preview override to keep this copy on your computer only. It has its own SQLite volume; it does not use a production database. Put a randomly generated `JWT_SECRET` in `.env`, then run:

```bash
docker compose -p ssv-local-review -f docker-compose.yml -f docker-compose.preview.yml up -d --build --wait
```

Open `http://localhost:8742/`. For a phone or tablet layout on the same computer, use the browser's responsive design mode. To stop the preview without deleting its data, run the same Compose command with `down` instead of `up -d --build --wait` (do not add `-v`).

---

## 🧪 Testing & Accounts

To help you explore the application immediately, the database is automatically seeded with two pre-created accounts:

### 👤 Demo User
Perfect for checking out the stats and history without having to record runs manually.
- **Login:** `test@ssv.test`
- **Password:** `test1234`
- **Data:** The local review override seeds 60 sample runs across dates, teams and both disciplines when the demo account has no runs.

---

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
