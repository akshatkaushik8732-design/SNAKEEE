# Snake & Ladder

A classic, responsive **Snake & Ladder** board game built with plain HTML, CSS, and JavaScript — no frameworks, build tools, or dependencies required.

## Features

- **Classic 10×10 serpentine board** (squares 1–100) with crisp, scalable SVG snakes and ladders
- **Multiple game modes**: 1 Player vs CPU, or 2–4 local players with custom names
- **Smooth animations**: step-by-step token hops, animated ladder climbs & snake slides, rolling dice, and win confetti
- **Customizable rules**:
  - Extra turn on rolling a 6 (toggleable)
  - Bounce back when overshooting 100, or stay put (toggleable)
- **Synthesized sound effects** via the Web Audio API with a mute toggle (no external audio files)
- **Keyboard shortcut**: press `Space` or `Enter` to roll the dice
- **Live activity log** tracking every roll, climb, and bite
- **Mobile & desktop responsive**

## Play Locally

Just open [index.html](index.html) in any modern web browser.

Or run a quick local server:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Project Structure

```text
snake-and-ladder/
├── index.html   # Layout and modals
├── style.css    # Responsive tabletop styling and animations
├── script.js    # Game logic, SVG board overlay, dice, audio, confetti
├── README.md
├── LICENSE
└── .gitignore
```

## Customize Snakes & Ladders

Open `script.js` and edit the `LADDERS` and `SNAKES` maps at the top of the file:

```js
const LADDERS = {
  3: 22,
  8: 26,
  // bottom: top
};

const SNAKES = {
  99: 78,
  95: 75,
  // head: tail
};
```

The SVG artwork automatically repositions itself to match the new square centers.

## Upload to GitHub & Host on GitHub Pages

1. Create a new empty repository on [GitHub](https://github.com/new) named `snake-and-ladder` (do **not** initialize with a README).
2. In your project folder, run:

```bash
git init
git add .
git commit -m "Initial commit: Snake and Ladder game"
git branch -M main
git remote add origin https://github.com/<your-username>/snake-and-ladder.git
git push -u origin main
```

3. To publish it as a live playable website on GitHub Pages:
   - Go to your repository on GitHub → **Settings** → **Pages**.
   - Under **Build and deployment**, select **Deploy from a branch**.
   - Choose branch **`main`** and folder **`/ (root)`**, then click **Save**.
   - After a minute, your game will be live at `https://<your-username>.github.io/snake-and-ladder/`.

## License

Released under the [MIT License](LICENSE).
