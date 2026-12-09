# VietNews 📰
> **An Automated Real-Time Hot News Aggregator & Infographics Generation Pipeline.**

[![Vercel Deployment](https://img.shields.io/badge/Deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vietnews-seven.vercel.app/)
[![Python Version](https://img.shields.io/badge/Python-3.12%2B-blue?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![Node Version](https://img.shields.io/badge/Node.js-18%2B-green?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Docker Support](https://img.shields.io/badge/Docker-Supported-blue?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](https://opensource.org/licenses/MIT)

**Live Demo**: [https://vietnews-seven.vercel.app/](https://vietnews-seven.vercel.app/)

---

## 📖 Introduction
VietNews is a chronological news reader. The Vietnamese edition includes VietnamPlus, VnExpress and Tuổi Trẻ. The English world edition includes BBC News and DW. Select a publisher and read one story at a time. Each screen shows a photo, headline, short briefing and an explicit link to read the full article at its publisher. Swipe the story, use the left/right keys, or open the options menu to turn the page. Each story has a shareable URL.

In the world edition, **Dịch sang tiếng Việt** translates the current headline and briefing and remembers the reading language when moving to another story. **Xem bản gốc** restores the English copy. The reader uses an available on-device English–Vietnamese translator. Compatible browsers can download the language pack from the options menu. Other sessions request only the visible public text from MyMemory. The tab caches successful translations by source text. If the service is offline or reaches its anonymous quota, the English card stays readable. **Đọc bản dịch** opens the article inside VietNews. As the reader scrolls, the visible paragraphs and nearby text are translated in order. The original text and publisher link stay available when a translation or part of the source article is unavailable. [MyMemory usage limits](https://mymemory.translated.net/doc/usagelimits.php)

### Ingestion and reading

| Layer | Storage and purpose |
| --- | --- |
| Bronze | `bronze.inputs` keeps compressed original RSS and publisher HTML, URL, capture time and SHA-256. Consecutive identical feeds reuse one snapshot. Invalid XML is retained as rejected. |
| Silver | `silver.articles` exposes normalized articles with stable UUIDs and canonical URLs. Its underlying table is `public.articles`, shared with the renderer. Feed changes, editorial paragraphs, original photos and capture IDs are recorded here. Existing articles keep their IDs. |
| Gold | `gold.reader_cards` projects the last three days of news for the public feed. It chooses the editorial lead and photo, then falls back to RSS and the existing rendered graphic. Reads see committed Silver changes immediately. |

At startup and every 20 minutes the service fetches up to four publisher feeds concurrently. It commits each raw RSS snapshot before parsing. PostgreSQL serializes promotion by publisher and commits the article batch and its checkpoint together. The next crawl retries interrupted batches even if a publisher is down. Detail workers checkpoint separately so the feed can publish headlines while a page is unavailable. A retry can recover an already archived page. Completed and rejected inputs expire after three days. Pending inputs survive cleanup.

The existing GET/POST `/internal/crawl` endpoint accepts the same credential and responds immediately. `GET /api/pipeline/status` returns counts and latest capture times by publisher, kind and state, plus Silver and Gold totals. To replay a retained feed offline, run `python -m backend.src.etl.replay SNAPSHOT_ID` from the repository root. Find IDs in `bronze.inputs` where `kind='feed'`. Replaying an older snapshot preserves newer feed edits. Original bytes collected before the archive was introduced cannot be reconstructed.

Without Neon, the renderer and Silver use `vietnews.json`, Bronze uses a SQLite file beside it and the API applies the Gold projection locally. To test the actual SQL migration, set `VIETNEWS_TEST_DATABASE_URL` to a disposable PostgreSQL database when running the backend tests.

The reader loads a window of up to 100 compact cards for the selected language, publisher and filters. It switches cards in that window locally, updates the shareable URL and prepares the next photo when data saving is off. `GET /api/sources`, `GET /api/articles` and the on-demand rendering tool at `/cong-cu` remain available.

---

## 📐 System Architecture

```mermaid
flowchart TD
    F[Publisher RSS] --> B[(Bronze inputs)]
    P[Publisher HTML] --> B
    B --> S[(Silver articles)]
    S --> R[Image renderer]
    R --> S
    S --> G[Gold reader cards]
    G --> A[Articles API]
    A --> D[Single-story reader]
```

---

## 🛠️ Technology Stack

- **Frontend:** Next.js (TypeScript, TailwindCSS, Framer Motion)
- **Backend:** FastAPI (Python, Uvicorn, APScheduler)
- **Renderer Engine:** Node.js (TypeScript, Satori, Resvg)
- **Databases:** Neon PostgreSQL or local JSON
- **Media Delivery:** Cloudinary CDN

---

## 🚀 Getting Started

Follow these steps to run a copy of the project locally or deploy it to production.

### Prerequisites
Make sure you have installed:
- **Python** $\ge 3.12$ (using `uv` package manager is highly recommended)
- **Node.js** $\ge 18$ & npm
- A PostgreSQL database (Neon Postgres free instance recommended)
- A Cloudinary account (Free tier)

---

### Installation & Local Setup

1. **Clone the Repository:**
   ```bash
   git clone https://github.com/auster-vn/vietnews.git
   cd vietnews
   ```

2. **Configure Environment Variables:**
   Create a `.env` file in the root folder of the project:
   ```env
   # Neon Postgres DB
   NEON_DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
   
   # Cloudinary Media Storage
   CLOUDINARY_CLOUD_NAME=your-cloud-name
   CLOUDINARY_API_KEY=your-api-key
   CLOUDINARY_API_SECRET=your-api-secret

   # API Gateways & Credentials
   NEXT_PUBLIC_API_URL=http://localhost:8000
   INTERNAL_CRON_SECRET=your-secure-cron-secret
   ```

3. **Install Dependencies & Build Components:**
   * **Backend & Scraper:**
     ```bash
     cd backend
     uv pip install -r requirements.txt
     ```
   * **Renderer Engine:**
     ```bash
     cd ../renderer
     npm install
     npm run build
     ```
   * **Frontend Application:**
     ```bash
     cd ../frontend
     npm install
     ```

4. **Initialize Database Tables:**
   Run migrations to create the necessary tables in your Postgres database:
   ```bash
   cd ../backend
   PYTHONPATH=.. uv run python src/db/migrations.py
   ```

5. **Run Locally:**
   * **Start Backend Server:**
     ```bash
     cd ../backend
     PYTHONPATH=.. uv run uvicorn backend.src.api.main:app --port 8000 --reload
     ```
   * **Start Frontend Server:**
     ```bash
     cd ../frontend
     npm run dev
     ```

---

## ☁️ Deployment Guide

VietNews is designed to run completely on **Free Tiers** without exceeding limits:

### 1. Backend & Satori Renderer (Render.com)
Deploy both components in a single container using our unified root [Dockerfile](file:///home/cp/Documents/Feed/vietnews/Dockerfile):
- Create a new **Web Service** on Render and select **Docker** runtime.
- Connect your GitHub Repository.
- In **Environment Variables**, paste all credentials from the `.env` file.
- Spin up on the **Free Instance** (costs $0/month).

### 2. Frontend Next.js Dashboard (Vercel)
- Create a new project on Vercel and import your repository.
- Edit the **Root Directory** settings to point to **`frontend`**.
- Add the environment variable:
  - `NEXT_PUBLIC_API_URL` = URL of your Render backend.
- Deploy.

### 3. Setup Automation Trigger (cron-job.org)
To prevent the Render free tier from sleeping and trigger data crawls every 6 hours:
- Register on [cron-job.org](https://cron-job.org/) and create a new cronjob.
- Set the target URL to: `https://your-render-backend-url.onrender.com/internal/crawl`
- Set execution schedule to: **Every 6 hours** (`0 */6 * * *`).
- In **Advanced Settings**, set **Request Method** to `POST`.
- Add a Header:
  - **Key**: `X-Cron-Token`
  - **Value**: Value of your `INTERNAL_CRON_SECRET`.

---

## 📜 License
Distributed under the MIT License. See `LICENSE` for details.
