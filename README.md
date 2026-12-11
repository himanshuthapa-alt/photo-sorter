# Photo Sorter (फ़ोटो छाँटें)

**Swipe through a big pile of family photos — keep or remove — built so that grandparents can do it.**

Big buttons, big Hindi text, a spoken step-by-step tutorial and a natural Hindi voice that reads everything aloud. It runs at home in one Docker container and works on any phone or tablet on your Wi-Fi. Nothing is deleted until the end of the day, and even that can be undone.

<p align="center">
  <img src="docs/screenshots/1-start.jpg" width="200" alt="Start screen">
  <img src="docs/screenshots/2-tutorial.jpg" width="200" alt="Spoken tutorial showing how to swipe">
  <img src="docs/screenshots/3-swipe.jpg" width="200" alt="Swiping a photo left to remove it">
  <img src="docs/screenshots/4-review.jpg" width="200" alt="End-of-day check before anything is removed">
</p>

<p align="center"><img src="docs/screenshots/5-laptop.jpg" width="640" alt="Laptop view"></p>

<sub>Screenshots use drawn demo pictures.</sub>

## Why

Sorting hundreds of photos is boring, and the people who know which photos matter (parents, grandparents) often aren't comfortable with computers. Photo Sorter turns it into a one-finger game in their language, and makes mistakes impossible to regret.

## Features

- **Swipe right to keep, left to remove**, or press the big green / red buttons. A yellow **वापस जाएँ** (go back) button undoes the last choice.
- **Spoken tutorial** on first use: each button is highlighted in turn, a hand shows the swipe, and a Hindi voice explains it. Replay it any time with **🔊 सुनें**.
- **Natural Hindi voice** (Microsoft neural voice *Swara* via [edge-tts](https://github.com/rany2/edge-tts)), with an **offline fallback** ([Piper](https://github.com/OHF-Voice/piper1-gpl), Hindi voice *priyamvada*). Every sentence is cached, so phrases heard once also work offline.
- **Nothing changes until the end of the day.** Choices are saved after every swipe, but photos are only moved when someone presses **आज का काम पूरा करें** (finish for today), after a review screen where any photo can still be rescued.
- **Nothing is ever deleted.** "Removed" photos are moved to a `Removed Photos` folder. **काम वापस लें** (undo finish) brings the last batch back, one day at a time.
- **Large text and buttons**, phone-friendly layout, and a clear "tap for sound" hint when a phone blocks audio.
- **Private.** Runs on your own computer; photos never leave the house.
- **Easy to translate.** Every word on screen is in one block (`T` at the top of the script in `index.html`).

## Quick start

You need [Docker](https://www.docker.com/products/docker-desktop/) (Docker Desktop on Windows/Mac).

1. **Make a copy of the photos to sort.** Create a folder, e.g. `D:\Photo Sorter`, and copy the photos into a `Photos` folder inside it. Keep the originals (e.g. on the pendrive) as a backup.
   ```
   D:\Photo Sorter\
     Photos\          <- your copied photos (sub-folders are fine)
   ```
2. **Get the app and point it at that folder.**
   ```sh
   git clone https://github.com/himanshuthapa-alt/photo-sorter.git
   cd photo-sorter
   cp .env.example .env        # Windows PowerShell: copy .env.example .env
   ```
   Edit `.env` and set `PHOTO_DIR` to your folder, e.g. `PHOTO_DIR=D:/Photo Sorter`.
3. **Start it.**
   ```sh
   docker compose up -d --build
   ```
   On Windows you can instead double-click `scripts/start-windows.bat`.
4. **Open it** at <http://localhost:5177>, or from a phone on the same Wi-Fi at `http://<this computer's IP>:5177`.

The container restarts by itself whenever Docker starts.

### Opening it from phones (Windows)

Windows blocks incoming connections by default. Right-click `scripts/allow-on-home-network.bat` → **Run as administrator**. It marks your current network as Private, allows port 5177 on Private networks only, adds the WSL/Hyper-V firewall rule needed when WSL uses *mirrored* networking, and prints the address to open on the phone.

> With WSL in mirrored mode, the computer itself can't open its own `http://<IP>:5177` — test from a phone instead.

## How it works

```
Phone / laptop browser ──► Node.js server (port 5177) ──► PHOTO_DIR/Photos, sort-database.json
                                   │
                                   └──► /tts ──► tts.py ──► edge-tts (neural, cached) ─┐
                                                        └──► Piper (offline fallback) ◄┘
```

Inside `PHOTO_DIR`:

| Path | What it is |
|---|---|
| `Photos/` | Photos still in the collection |
| `Removed Photos/` | Photos removed at the end of a day (same sub-folders) |
| `sort-database.json` | Every decision, saved after each swipe |
| `database backups/` | A daily copy of the database |
| `.voice-cache/` | Spoken sentences, cached |

When you're completely happy with the result, delete `Removed Photos` yourself to free up space.

## Settings (`.env`)

| Variable | Default | |
|---|---|---|
| `PHOTO_DIR` | `./data` | Folder containing `Photos/` |
| `PORT` | `5177` | Port on your network |
| `EDGE_VOICE` | `hi-IN-SwaraNeural` | Or `hi-IN-MadhurNeural` (male). Any [edge-tts voice](https://github.com/rany2/edge-tts) works if you translate the text too |
| `EDGE_RATE` | `-8%` | Speaking speed, e.g. `-20%` slower, `+0%` normal |

## Translating to another language

All on-screen and spoken text is in the `T` object near the top of the script in `index.html`. Translate the strings, set `<html lang="…">`, and choose a matching `EDGE_VOICE` (e.g. `ta-IN-PallaviNeural`, `bn-IN-TanishaaNeural`, `en-IN-NeerjaNeural`). Pull requests with new languages are welcome.

## Running without Docker

Node.js 18+ is enough for sorting (the voice then falls back to the browser's own voice, if it has one for the language):

```sh
node server.js "D:/Photo Sorter"     # folder that contains Photos/
```

## Good to know

- **No password.** Anyone on your Wi-Fi can open it. Use it on a home network you trust, and don't expose port 5177 to the internet.
- **About the voice.** `edge-tts` uses the text-to-speech service behind Microsoft Edge's *Read aloud* feature. It is not an official API and could stop working; if it does, Photo Sorter automatically falls back to the offline Piper voice.
- **Phones need a tap before they play sound.** That's why every visit starts with the big **शुरू करें** button.

## License

[MIT](LICENSE). Piper and its voices, and edge-tts, have their own licenses; they are downloaded when the Docker image is built and are not part of this repository.
