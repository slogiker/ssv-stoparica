# ⏱️ SSV Stoparica

A browser stopwatch for Slovenian firefighter **SSV** (*spajanje sesalnega voda*) competitions. The timer and start signals run on the device.

---

## ✨ Key Features

- **🎯 High Precision:** Precision timing with centisecond resolution using `requestAnimationFrame`.
- **🔋 BLE Integration:** Seamlessly connects to wireless **ESP2** stop buttons via Web Bluetooth.
- **🔊 Official Audio:** Integrated GZS (*Gasilska zveza Slovenije*) start signals for both Summer and Winter disciplines.
- **📈 Rich Analytics:** Dynamic, responsive graphs and detailed statistics for tracking team performance.
- **📱 Mobile timing:** Once loaded, the stopwatch can continue timing during a connection loss and queues results for later sync.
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

## 🧪 Testing & Accounts

For a fresh database, the app creates a demo account with 50 sample runs. Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` before first launch to create an administrator for features such as shared Sound Lab publishing.

### 👤 Demo User
Perfect for checking out the stats and history without having to record runs manually.
- **Login:** `test@ssv.test`
- **Password:** `test1234`
- **Data:** Pre-loaded with 50 sample results across different dates and disciplines.

In the stopwatch settings, open **Sound Lab** to edit the **Začetek premora** cue. **Shrani na tej napravi** applies the sound in the current browser. Use **Upravljanje zvoka** to import or export a preset file. Administrators can publish a shared preset from the same menu.

---

## 🛠️ Project Structure

- `frontend/` contains the browser app in vanilla HTML, CSS, and JavaScript.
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
