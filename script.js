(() => {
  "use strict";

  // Classic 10x10 board configuration.
  // Ladders map bottom square -> top square.
  const LADDERS = {
    3: 22,
    8: 26,
    21: 42,
    29: 50,
    36: 57,
    51: 72,
    62: 81,
    74: 92,
  };

  // Snakes map head square -> tail square.
  const SNAKES = {
    99: 78,
    95: 75,
    87: 68,
    84: 58,
    66: 45,
    54: 32,
    46: 16,
    39: 19,
  };

  const SNAKE_PALETTES = [
    { body: "#2f8f5b", stripe: "#72d198", belly: "#1e5f3c" },
    { body: "#c44536", stripe: "#f29c6b", belly: "#7d2920" },
    { body: "#3568a8", stripe: "#7eb5eb", belly: "#204069" },
    { body: "#8c4a9c", stripe: "#d193de", belly: "#562a61" },
  ];

  const PLAYER_COLORS = ["#e04f3e", "#2b7de9", "#2a9d63", "#d99b1e"];

  const TILE_CLASSES = ["tile-a", "tile-b", "tile-c", "tile-d"];

  // Dice pip layouts in 100x100 SVG space.
  const DICE_PIPS = {
    1: [[50, 50]],
    2: [[28, 28], [72, 72]],
    3: [[28, 28], [50, 50], [72, 72]],
    4: [[28, 28], [72, 28], [28, 72], [72, 72]],
    5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
  };

  // DOM references
  const boardEl = document.getElementById("board");
  const overlaySvg = document.getElementById("overlaySvg");
  const tokensLayer = document.getElementById("tokensLayer");
  const diceSvg = document.getElementById("diceSvg");
  const rollBtn = document.getElementById("rollBtn");
  const rollTextBtn = document.getElementById("rollTextBtn");
  const turnBadge = document.getElementById("turnBadge");
  const statusText = document.getElementById("statusText");
  const playersList = document.getElementById("playersList");
  const modeLabel = document.getElementById("modeLabel");
  const logList = document.getElementById("logList");
  const soundToggle = document.getElementById("soundToggle");
  const soundIcon = document.getElementById("soundIcon");
  const newGameBtn = document.getElementById("newGameBtn");

  // Modals
  const setupModal = document.getElementById("setupModal");
  const playerCountGroup = document.getElementById("playerCountGroup");
  const nameInputs = document.getElementById("nameInputs");
  const ruleExtraSix = document.getElementById("ruleExtraSix");
  const ruleExactBounce = document.getElementById("ruleExactBounce");
  const startBtn = document.getElementById("startBtn");

  const winnerModal = document.getElementById("winnerModal");
  const winnerTitle = document.getElementById("winnerTitle");
  const winnerSubtitle = document.getElementById("winnerSubtitle");
  const playAgainBtn = document.getElementById("playAgainBtn");
  const changeSetupBtn = document.getElementById("changeSetupBtn");
  const confettiCanvas = document.getElementById("confettiCanvas");

  // Game state
  let selectedMode = "cpu";
  let players = [];
  let currentPlayerIdx = 0;
  let isBusy = false;
  let gameOver = false;
  let soundEnabled = true;
  let rules = { extraSix: true, exactBounce: false };
  let totalTurns = 0;
  let tileElements = new Map();
  let audioCtx = null;
  let confettiAnimId = null;

  // Convert square number (1..100) to grid coords: col 0..9 (L->R), rowFromTop 0..9 (T->B)
  function squareToCoords(num) {
    const idx = num - 1;
    const rowFromBottom = Math.floor(idx / 10);
    const colInRow = idx % 10;
    const col = rowFromBottom % 2 === 0 ? colInRow : 9 - colInRow;
    const rowFromTop = 9 - rowFromBottom;
    return { col, rowFromTop };
  }

  function squareCenterSvg(num) {
    const { col, rowFromTop } = squareToCoords(num);
    return { x: col * 100 + 50, y: rowFromTop * 100 + 50 };
  }

  // Lightweight Web Audio sound effects (no external files required)
  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "sine", volume = 0.08, delay = 0) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.02);
  }

  const sfx = {
    step() {
      playTone(360 + Math.random() * 80, 0.06, "triangle", 0.06);
    },
    dice() {
      playTone(220, 0.05, "square", 0.03, 0);
      playTone(310, 0.05, "square", 0.03, 0.06);
      playTone(400, 0.06, "square", 0.03, 0.12);
    },
    ladder() {
      [330, 392, 494, 587, 659].forEach((f, i) => {
        playTone(f, 0.14, "triangle", 0.08, i * 0.07);
      });
    },
    snake() {
      [440, 370, 294, 220, 165].forEach((f, i) => {
        playTone(f, 0.15, "sawtooth", 0.045, i * 0.075);
      });
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => {
        playTone(f, 0.28, "triangle", 0.1, i * 0.11);
      });
    },
  };

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // SVG helper
  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  }

  // Build 10x10 serpentine board
  function buildBoard() {
    boardEl.innerHTML = "";
    tileElements.clear();

    for (let row = 0; row < 10; row++) {
      const rowFromBottom = 9 - row;
      for (let col = 0; col < 10; col++) {
        const num =
          rowFromBottom % 2 === 0
            ? rowFromBottom * 10 + col + 1
            : rowFromBottom * 10 + (10 - col);

        const tile = document.createElement("div");
        const colorIdx = (row + col * 3) % TILE_CLASSES.length;
        tile.className = `tile ${TILE_CLASSES[colorIdx]}`;
        tile.setAttribute("role", "gridcell");
        tile.setAttribute("data-square", String(num));

        if (num === 1) tile.classList.add("is-start");
        if (num === 100) tile.classList.add("is-finish");

        const numSpan = document.createElement("span");
        numSpan.className = "tile-num";
        numSpan.textContent = String(num);
        tile.appendChild(numSpan);

        if (num === 1 || num === 100) {
          const tag = document.createElement("span");
          tag.className = "tile-tag";
          tag.textContent = num === 1 ? "Start" : "Goal";
          tile.appendChild(tag);
        }

        boardEl.appendChild(tile);
        tileElements.set(num, tile);
      }
    }

    drawOverlay();
  }

  // Draw crisp SVG ladders and snakes aligned with exact square centers
  function drawOverlay() {
    overlaySvg.innerHTML = "";

    const defs = createSvgEl("defs");
    const shadow = createSvgEl("filter", {
      id: "dropShadow",
      x: "-20%",
      y: "-20%",
      width: "140%",
      height: "140%",
    });
    shadow.appendChild(
      createSvgEl("feDropShadow", {
        dx: "0",
        dy: "4",
        stdDeviation: "3.5",
        "flood-color": "#2c1e16",
        "flood-opacity": "0.28",
      })
    );
    defs.appendChild(shadow);
    overlaySvg.appendChild(defs);

    const laddersGroup = createSvgEl("g", { filter: "url(#dropShadow)" });
    Object.entries(LADDERS).forEach(([from, to]) => {
      laddersGroup.appendChild(createLadderEl(Number(from), Number(to)));
    });
    overlaySvg.appendChild(laddersGroup);

    const snakesGroup = createSvgEl("g", { filter: "url(#dropShadow)" });
    Object.entries(SNAKES).forEach(([head, tail], idx) => {
      snakesGroup.appendChild(
        createSnakeEl(Number(head), Number(tail), SNAKE_PALETTES[idx % SNAKE_PALETTES.length])
      );
    });
    overlaySvg.appendChild(snakesGroup);
  }

  function createLadderEl(from, to) {
    const p1 = squareCenterSvg(from);
    const p2 = squareCenterSvg(to);
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    // Perpendicular vector for rails
    const px = -uy;
    const py = ux;
    const halfWidth = 17;

    const g = createSvgEl("g");

    const railA1 = { x: p1.x + px * halfWidth, y: p1.y + py * halfWidth };
    const railA2 = { x: p2.x + px * halfWidth, y: p2.y + py * halfWidth };
    const railB1 = { x: p1.x - px * halfWidth, y: p1.y - py * halfWidth };
    const railB2 = { x: p2.x - px * halfWidth, y: p2.y - py * halfWidth };

    // Rungs
    const rungCount = Math.max(3, Math.floor(len / 44));
    for (let i = 1; i <= rungCount; i++) {
      const t = i / (rungCount + 1);
      const rx = p1.x + dx * t;
      const ry = p1.y + dy * t;
      const rungAttrs = {
        x1: (rx + px * halfWidth).toFixed(1),
        y1: (ry + py * halfWidth).toFixed(1),
        x2: (rx - px * halfWidth).toFixed(1),
        y2: (ry - py * halfWidth).toFixed(1),
        "stroke-linecap": "round",
      };
      g.appendChild(
        createSvgEl("line", { ...rungAttrs, stroke: "#694119", "stroke-width": "10" })
      );
      g.appendChild(
        createSvgEl("line", { ...rungAttrs, stroke: "#dca35b", "stroke-width": "5.5" })
      );
    }

    // Side rails (drawn above rungs)
    [
      [railA1, railA2],
      [railB1, railB2],
    ].forEach(([a, b]) => {
      const attrs = {
        x1: a.x.toFixed(1),
        y1: a.y.toFixed(1),
        x2: b.x.toFixed(1),
        y2: b.y.toFixed(1),
        "stroke-linecap": "round",
      };
      g.appendChild(
        createSvgEl("line", { ...attrs, stroke: "#5c3614", "stroke-width": "12" })
      );
      g.appendChild(
        createSvgEl("line", { ...attrs, stroke: "#c98b42", "stroke-width": "7" })
      );
      g.appendChild(
        createSvgEl("line", { ...attrs, stroke: "#f0c98d", "stroke-width": "2" })
      );
    });

    return g;
  }

  function createSnakeEl(headSq, tailSq, palette) {
    const head = squareCenterSvg(headSq);
    const tail = squareCenterSvg(tailSq);
    const dx = tail.x - head.x;
    const dy = tail.y - head.y;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    const sway = Math.min(48, Math.max(26, len * 0.2));

    // Create a smooth S-curve using a cubic Bezier
    const c1 = {
      x: head.x + dx * 0.28 + nx * sway,
      y: head.y + dy * 0.28 + ny * sway,
    };
    const c2 = {
      x: head.x + dx * 0.72 - nx * sway,
      y: head.y + dy * 0.72 - ny * sway,
    };

    const d = `M ${head.x.toFixed(1)} ${head.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${tail.x.toFixed(1)} ${tail.y.toFixed(1)}`;

    const g = createSvgEl("g");

    // Outer border of body
    g.appendChild(
      createSvgEl("path", {
        d,
        fill: "none",
        stroke: palette.belly,
        "stroke-width": "23",
        "stroke-linecap": "round",
      })
    );

    // Main body color
    g.appendChild(
      createSvgEl("path", {
        d,
        fill: "none",
        stroke: palette.body,
        "stroke-width": "17",
        "stroke-linecap": "round",
      })
    );

    // Decorative dorsal stripe pattern
    g.appendChild(
      createSvgEl("path", {
        d,
        fill: "none",
        stroke: palette.stripe,
        "stroke-width": "7",
        "stroke-linecap": "round",
        "stroke-dasharray": "9 15",
      })
    );

    // Orient snake head toward direction of body tangent (from tail toward head)
    const tx = head.x - c1.x;
    const ty = head.y - c1.y;
    const angleDeg = (Math.atan2(ty, tx) * 180) / Math.PI;

    const headG = createSvgEl("g", {
      transform: `translate(${head.x.toFixed(1)} ${head.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`,
    });

    // Forked tongue
    headG.appendChild(
      createSvgEl("path", {
        d: "M 16 0 L 29 0 M 29 0 L 35 -5 M 29 0 L 35 5",
        stroke: "#d92b3a",
        "stroke-width": "2.6",
        "stroke-linecap": "round",
        fill: "none",
      })
    );

    // Head shape
    headG.appendChild(
      createSvgEl("ellipse", {
        cx: "2",
        cy: "0",
        rx: "19",
        ry: "14",
        fill: palette.body,
        stroke: palette.belly,
        "stroke-width": "3.2",
      })
    );

    // Eyes
    [
      [8, -5.5],
      [8, 5.5],
    ].forEach(([ex, ey]) => {
      headG.appendChild(
        createSvgEl("circle", { cx: ex, cy: ey, r: "4.2", fill: "#fff" })
      );
      headG.appendChild(
        createSvgEl("circle", { cx: ex + 1.2, cy: ey, r: "2.1", fill: "#1b1410" })
      );
    });

    g.appendChild(headG);
    return g;
  }

  // Render crisp SVG dice face
  function renderDice(value) {
    diceSvg.innerHTML = "";
    diceSvg.appendChild(
      createSvgEl("rect", {
        x: "4",
        y: "4",
        width: "92",
        height: "92",
        rx: "20",
        fill: "#fffdf8",
        stroke: "#d4c3aa",
        "stroke-width": "4",
      })
    );

    const pips = DICE_PIPS[value] || DICE_PIPS[1];
    pips.forEach(([cx, cy]) => {
      diceSvg.appendChild(
        createSvgEl("circle", {
          cx,
          cy,
          r: "8.8",
          fill: value === 6 ? "#d95d39" : "#2c1e16",
        })
      );
    });
  }

  // Setup modal helpers
  function renderNameInputs() {
    nameInputs.innerHTML = "";
    const count = selectedMode === "cpu" ? 2 : Number(selectedMode);
    for (let i = 0; i < count; i++) {
      const isCpu = selectedMode === "cpu" && i === 1;
      const field = document.createElement("label");
      field.className = "name-field";

      const swatch = document.createElement("span");
      swatch.className = "name-swatch";
      swatch.style.background = PLAYER_COLORS[i];

      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 14;
      input.dataset.index = String(i);
      input.value = isCpu ? "CPU" : `Player ${i + 1}`;
      input.disabled = isCpu;
      input.setAttribute("aria-label", `Player ${i + 1} name`);

      field.appendChild(swatch);
      field.appendChild(input);
      nameInputs.appendChild(field);
    }
  }

  function startGameFromSetup() {
    const inputs = Array.from(nameInputs.querySelectorAll("input"));
    players = inputs.map((input, idx) => {
      const isCpu = selectedMode === "cpu" && idx === 1;
      const trimmed = input.value.trim();
      return {
        id: idx,
        name: trimmed || (isCpu ? "CPU" : `Player ${idx + 1}`),
        color: PLAYER_COLORS[idx],
        isCpu,
        position: 1,
        el: null,
      };
    });

    rules = {
      extraSix: ruleExtraSix.checked,
      exactBounce: ruleExactBounce.checked,
    };

    modeLabel.textContent =
      selectedMode === "cpu" ? "1P vs CPU" : `${players.length} Players`;

    setupModal.classList.add("hidden");
    resetBoardState();
  }

  function resetBoardState() {
    stopConfetti();
    winnerModal.classList.add("hidden");
    currentPlayerIdx = 0;
    isBusy = false;
    gameOver = false;
    totalTurns = 0;

    players.forEach((p) => {
      p.position = 1;
    });

    tokensLayer.innerHTML = "";
    players.forEach((p) => {
      const token = document.createElement("div");
      token.className = "token";
      token.style.background = p.color;
      token.style.setProperty("--token-color", p.color);
      token.textContent = String(p.id + 1);
      token.title = p.name;
      tokensLayer.appendChild(token);
      p.el = token;
    });

    logList.innerHTML = "";
    addLog("Game started! Roll the dice to move.");
    renderDice(1);
    updateTokenPositions(false);
    renderPlayersList();
    updateTurnUI();
    setStatus(`${players[0].name}'s turn — Roll the dice!`);
  }

  // Position all tokens cleanly, fanning out any tokens sharing a square
  function updateTokenPositions(isSliding = false) {
    const bySquare = new Map();
    players.forEach((p) => {
      if (!bySquare.has(p.position)) bySquare.set(p.position, []);
      bySquare.get(p.position).push(p);
    });

    const offsets = {
      1: [[0, 0]],
      2: [[-2.1, 0], [2.1, 0]],
      3: [[-2.1, 1.5], [2.1, 1.5], [0, -1.9]],
      4: [[-2.1, -1.8], [2.1, -1.8], [-2.1, 1.8], [2.1, 1.8]],
    };

    bySquare.forEach((group, sq) => {
      const { col, rowFromTop } = squareToCoords(sq);
      const baseX = col * 10 + 5;
      const baseY = rowFromTop * 10 + 5;
      const pattern = offsets[group.length] || offsets[4];

      group.forEach((p, idx) => {
        const [ox, oy] = pattern[idx % pattern.length];
        p.el.classList.toggle("sliding", isSliding);
        p.el.style.left = `${baseX + ox}%`;
        p.el.style.top = `${baseY + oy}%`;
        p.el.classList.toggle("active-turn", !gameOver && p.id === currentPlayerIdx);
      });
    });
  }

  function renderPlayersList() {
    playersList.innerHTML = "";
    players.forEach((p) => {
      const li = document.createElement("li");
      li.className = "player-row";
      if (!gameOver && p.id === currentPlayerIdx) li.classList.add("active");
      li.style.setProperty("--player-color", p.color);

      const dot = document.createElement("span");
      dot.className = "player-dot";
      dot.style.background = p.color;
      dot.textContent = String(p.id + 1);

      const meta = document.createElement("div");
      meta.className = "player-meta";

      const name = document.createElement("div");
      name.className = "player-name";
      name.textContent = p.name;

      const sub = document.createElement("div");
      sub.className = "player-sub";
      sub.textContent = p.isCpu ? "Computer" : p.id === currentPlayerIdx && !gameOver ? "Rolling now" : "Waiting";

      meta.appendChild(name);
      meta.appendChild(sub);

      const pos = document.createElement("span");
      pos.className = "player-pos";
      pos.textContent = String(p.position);

      li.appendChild(dot);
      li.appendChild(meta);
      li.appendChild(pos);
      playersList.appendChild(li);
    });
  }

  function updateTurnUI() {
    const p = players[currentPlayerIdx];
    if (!p) return;
    turnBadge.textContent = p.name;
    turnBadge.style.background = p.color;

    const disableControls = isBusy || gameOver || p.isCpu;
    rollBtn.disabled = disableControls;
    rollTextBtn.disabled = disableControls;
    rollTextBtn.textContent = p.isCpu ? "CPU rolling..." : "Roll Dice";
  }

  function setStatus(text) {
    statusText.textContent = text;
  }

  function addLog(text, type = "") {
    const li = document.createElement("li");
    li.className = `log-item ${type}`.trim();
    li.textContent = text;
    logList.prepend(li);
    // Keep log compact
    while (logList.children.length > 24) {
      logList.removeChild(logList.lastChild);
    }
  }

  function pulseTile(sq) {
    const tile = tileElements.get(sq);
    if (!tile) return;
    tile.classList.remove("highlight-landing");
    void tile.offsetWidth;
    tile.classList.add("highlight-landing");
  }

  async function animateDiceRoll(finalValue) {
    diceSvg.classList.add("rolling");
    sfx.dice();
    for (let i = 0; i < 6; i++) {
      renderDice(Math.floor(Math.random() * 6) + 1);
      await sleep(75);
    }
    diceSvg.classList.remove("rolling");
    renderDice(finalValue);
  }

  async function handleTurn() {
    if (isBusy || gameOver || !players.length) return;
    isBusy = true;
    totalTurns += 1;
    const player = players[currentPlayerIdx];
    updateTurnUI();

    const roll = Math.floor(Math.random() * 6) + 1;
    setStatus(`${player.name} is rolling...`);
    await animateDiceRoll(roll);

    const target = player.position + roll;

    if (target > 100) {
      if (rules.exactBounce) {
        const bounceTo = 100 - (target - 100);
        setStatus(`${player.name} rolled ${roll} — bounced back to ${bounceTo}!`);
        addLog(`${player.name} rolled ${roll}, overshot 100 and bounced to ${bounceTo}.`);

        // Step forward to 100, then back to bounceTo
        for (let sq = player.position + 1; sq <= 100; sq++) {
          player.position = sq;
          sfx.step();
          updateTokenPositions(false);
          renderPlayersList();
          await sleep(140);
        }
        for (let sq = 99; sq >= bounceTo; sq--) {
          player.position = sq;
          sfx.step();
          updateTokenPositions(false);
          renderPlayersList();
          await sleep(140);
        }
      } else {
        setStatus(`${player.name} rolled ${roll} — needs ${100 - player.position} to win!`);
        addLog(`${player.name} rolled ${roll} (needs exact ${100 - player.position} to reach 100).`);
        await sleep(500);
      }
    } else {
      setStatus(`${player.name} rolled ${roll}!`);
      addLog(`${player.name} rolled ${roll} (${player.position} → ${target}).`);
      for (let sq = player.position + 1; sq <= target; sq++) {
        player.position = sq;
        sfx.step();
        updateTokenPositions(false);
        renderPlayersList();
        await sleep(155);
      }
    }

    pulseTile(player.position);

    // Check ladder
    if (LADDERS[player.position]) {
      const dest = LADDERS[player.position];
      setStatus(`🪜 ${player.name} climbs a ladder from ${player.position} to ${dest}!`);
      addLog(`🪜 ${player.name} climbed ladder ${player.position} → ${dest}!`, "log-ladder");
      await sleep(260);
      sfx.ladder();
      player.position = dest;
      updateTokenPositions(true);
      renderPlayersList();
      await sleep(620);
      pulseTile(dest);
    } else if (SNAKES[player.position]) {
      const dest = SNAKES[player.position];
      setStatus(`🐍 Oh no! ${player.name} slid down a snake to ${dest}!`);
      addLog(`🐍 ${player.name} bitten by snake ${player.position} → ${dest}!`, "log-snake");
      await sleep(260);
      sfx.snake();
      player.position = dest;
      updateTokenPositions(true);
      renderPlayersList();
      await sleep(620);
      pulseTile(dest);
    }

    // Check win
    if (player.position === 100) {
      gameOver = true;
      isBusy = false;
      updateTokenPositions(false);
      renderPlayersList();
      updateTurnUI();
      addLog(`🏆 ${player.name} won the game in ${totalTurns} turns!`, "log-win");
      sfx.win();
      showWinner(player);
      return;
    }

    // Extra turn on 6
    const extraTurn = rules.extraSix && roll === 6;
    if (extraTurn) {
      setStatus(`${player.name} rolled a 6 — bonus turn!`);
      addLog(`${player.name} gets an extra turn for rolling 6!`);
    } else {
      currentPlayerIdx = (currentPlayerIdx + 1) % players.length;
      setStatus(`${players[currentPlayerIdx].name}'s turn!`);
    }

    isBusy = false;
    updateTokenPositions(false);
    renderPlayersList();
    updateTurnUI();

    if (players[currentPlayerIdx].isCpu && !gameOver) {
      await sleep(750);
      handleTurn();
    }
  }

  function showWinner(player) {
    winnerTitle.textContent = `${player.name} Wins!`;
    winnerSubtitle.textContent = `Reached square 100 in ${totalTurns} total turns.`;
    winnerModal.classList.remove("hidden");
    launchConfetti();
  }

  // Simple canvas confetti celebration
  function launchConfetti() {
    const ctx = confettiCanvas.getContext("2d");
    const resize = () => {
      confettiCanvas.width = window.innerWidth;
      confettiCanvas.height = window.innerHeight;
    };
    resize();

    const colors = ["#e04f3e", "#f7c548", "#2a9d63", "#2b7de9", "#8c4a9c", "#ff9b54"];
    const pieces = Array.from({ length: 120 }, () => ({
      x: Math.random() * confettiCanvas.width,
      y: Math.random() * -confettiCanvas.height * 0.6,
      w: 7 + Math.random() * 6,
      h: 4 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      vx: -2 + Math.random() * 4,
      vy: 2.5 + Math.random() * 3.5,
      rot: Math.random() * Math.PI * 2,
      vRot: -0.15 + Math.random() * 0.3,
    }));

    function frame() {
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      pieces.forEach((c) => {
        c.x += c.vx;
        c.y += c.vy;
        c.rot += c.vRot;
        if (c.y > confettiCanvas.height + 20) {
          c.y = -15;
          c.x = Math.random() * confettiCanvas.width;
        }
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      });
      confettiAnimId = requestAnimationFrame(frame);
    }

    stopConfetti();
    confettiAnimId = requestAnimationFrame(frame);
  }

  function stopConfetti() {
    if (confettiAnimId !== null) {
      cancelAnimationFrame(confettiAnimId);
      confettiAnimId = null;
    }
    const ctx = confettiCanvas.getContext("2d");
    ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }

  // Event listeners
  rollBtn.addEventListener("click", handleTurn);
  rollTextBtn.addEventListener("click", handleTurn);

  soundToggle.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundIcon.textContent = soundEnabled ? "🔊" : "🔇";
  });

  newGameBtn.addEventListener("click", () => {
    stopConfetti();
    winnerModal.classList.add("hidden");
    setupModal.classList.remove("hidden");
  });

  playerCountGroup.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    selectedMode = btn.dataset.mode;
    playerCountGroup.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    renderNameInputs();
  });

  startBtn.addEventListener("click", startGameFromSetup);

  playAgainBtn.addEventListener("click", () => {
    resetBoardState();
  });

  changeSetupBtn.addEventListener("click", () => {
    stopConfetti();
    winnerModal.classList.add("hidden");
    setupModal.classList.remove("hidden");
  });

  // Keyboard shortcut: Space or Enter rolls dice during active turn
  document.addEventListener("keydown", (e) => {
    if (!setupModal.classList.contains("hidden") || !winnerModal.classList.contains("hidden")) {
      return;
    }
    if ((e.code === "Space" || e.code === "Enter") && document.activeElement.tagName !== "BUTTON") {
      e.preventDefault();
      if (!isBusy && !gameOver && players[currentPlayerIdx] && !players[currentPlayerIdx].isCpu) {
        handleTurn();
      }
    }
  });

  // Initial setup
  buildBoard();
  renderDice(1);
  renderNameInputs();
})();
