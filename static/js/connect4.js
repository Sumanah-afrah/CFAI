// Connect Four Client-Side Engine

let rows = 6;
let cols = 7;
let winCount = 4;
let numPlayers = 2;
let board = []; // 2D grid: rows x cols
let players = [];
let activePlayerIdx = 0;
let gameRunning = false;
let isAnimating = false;
let aiTimeoutId = null;

// Timer and Win Probabilities state
let timerInterval = null;
let timerSeconds = 0;

// Path and cost tracking
let gamePath = [];
let totalMatchCost = 0;
let hmmHistory = [];

// Stopwatch functions
function startTimer() {
    clearInterval(timerInterval);
    timerSeconds = 0;
    document.getElementById('gameTimer').innerText = '00:00';
    timerInterval = setInterval(() => {
        timerSeconds++;
        const minutes = Math.floor(timerSeconds / 60).toString().padStart(2, '0');
        const seconds = (timerSeconds % 60).toString().padStart(2, '0');
        document.getElementById('gameTimer').innerText = `${minutes}:${seconds}`;
    }, 1000);
}

function stopTimer() {
    clearInterval(timerInterval);
}

// Client-side board evaluation for win probability
function evaluateBoard(playerId) {
    let score = 0;

    // Preference for center column
    const centerCol = Math.floor(cols / 2);
    let centerCount = 0;
    for (let r = 0; r < rows; r++) {
        if (board[r][centerCol] === playerId) {
            centerCount++;
        }
    }
    score += centerCount * 3;

    // Horizontal windows
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c <= cols - winCount; c++) {
            const window = [];
            for (let i = 0; i < winCount; i++) {
                window.push(board[r][c + i]);
            }
            score += evaluateWindow(window, playerId);
        }
    }

    // Vertical windows
    for (let r = 0; r <= rows - winCount; r++) {
        for (let c = 0; c < cols; c++) {
            const window = [];
            for (let i = 0; i < winCount; i++) {
                window.push(board[r + i][c]);
            }
            score += evaluateWindow(window, playerId);
        }
    }

    // Positive Diagonal (bottom-left to top-right)
    for (let r = winCount - 1; r < rows; r++) {
        for (let c = 0; c <= cols - winCount; c++) {
            const window = [];
            for (let i = 0; i < winCount; i++) {
                window.push(board[r - i][c + i]);
            }
            score += evaluateWindow(window, playerId);
        }
    }

    // Negative Diagonal (top-left to bottom-right)
    for (let r = 0; r <= rows - winCount; r++) {
        for (let c = 0; c <= cols - winCount; c++) {
            const window = [];
            for (let i = 0; i < winCount; i++) {
                window.push(board[r + i][c + i]);
            }
            score += evaluateWindow(window, playerId);
        }
    }

    return score;
}

function evaluateWindow(window, playerId) {
    const opponents = [];
    for (let i = 1; i <= numPlayers; i++) {
        if (i !== playerId) opponents.push(i);
    }

    const playerCount = window.filter(x => x === playerId).length;

    if (playerCount === winCount) {
        return 10000;
    }

    const opponentPieces = window.filter(x => opponents.includes(x)).length;

    if (opponentPieces === 0) {
        if (playerCount === winCount - 1) {
            return 100;
        } else if (playerCount === winCount - 2) {
            return 10;
        } else if (playerCount === winCount - 3) {
            return 2;
        }
    } else if (playerCount === 0) {
        for (let opp of opponents) {
            const oppCount = window.filter(x => x === opp).length;
            if (oppCount === winCount - 1) {
                return -200;
            } else if (oppCount === winCount - 2) {
                return -20;
            } else if (oppCount === winCount - 3) {
                return -4;
            }
        }
    }

    return 0;
}

function getConnect4EventType(row, col, playerId) {
    const centerCol = Math.floor(cols / 2);
    let opponents = players.map(p => p.id).filter(id => id !== playerId);
    
    // Temporarily revert the move to check what threat it blocked or if it was an attack
    board[row][col] = 0;
    let isBlock = false;
    let isAttack = false;
    
    // Look at all windows of winCount length covering (row, col)
    // Horizontal windows
    for (let c = Math.max(0, col - winCount + 1); c <= Math.min(cols - winCount, col); c++) {
        const w = [];
        for (let i = 0; i < winCount; i++) w.push(board[row][c + i]);
        for (let opp of opponents) {
            const count = w.filter(x => x === opp).length;
            const empty = w.filter(x => x === 0).length;
            if (count === winCount - 1 && empty === 1) isBlock = true;
        }
        const countSelf = w.filter(x => x === playerId).length;
        const emptySelf = w.filter(x => x === 0).length;
        if (countSelf === winCount - 1 && emptySelf === 1) isAttack = true;
    }
    
    // Vertical windows
    if (row <= rows - winCount) {
        const w = [];
        for (let i = 0; i < winCount; i++) w.push(board[row + i][col]);
        for (let opp of opponents) {
            const count = w.filter(x => x === opp).length;
            const empty = w.filter(x => x === 0).length;
            if (count === winCount - 1 && empty === 1) isBlock = true;
        }
        const countSelf = w.filter(x => x === playerId).length;
        const emptySelf = w.filter(x => x === 0).length;
        if (countSelf === winCount - 1 && emptySelf === 1) isAttack = true;
    }
    
    // Restore board
    board[row][col] = playerId;
    
    if (isBlock) return "block_move";
    if (isAttack) return "attack_move";
    if (Math.abs(col - centerCol) <= 1) return "column_center";
    return "column_edge";
}

async function updateWinProbabilities() {
    if (!gameRunning) {
        document.getElementById('probabilityPanel').style.display = 'none';
        document.getElementById('hmmPanel').style.display = 'none';
        return;
    }
    document.getElementById('probabilityPanel').style.display = 'block';
    document.getElementById('hmmPanel').style.display = 'block';

    const winResult = checkWinner();
    if (winResult > 0) {
        const container = document.getElementById('playerProbabilities');
        container.innerHTML = '';
        players.forEach((p) => {
            const prob = p.id === winResult ? 100 : 0;
            container.innerHTML += `
                <div style="font-size: 13px;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                        <span style="font-weight: 600; color: ${p.color}">${p.name}</span>
                        <span>${prob.toFixed(1)}%</span>
                    </div>
                    <div style="background: rgba(255,255,255,0.05); height: 6px; border-radius: 3px; overflow: hidden;">
                        <div style="background: ${p.color}; width: ${prob}%; height: 100%; transition: width 0.3s ease;"></div>
                    </div>
                </div>
            `;
        });
        document.getElementById('hmmPredictionValue').innerText = "Game concluded.";
        return;
    }

    try {
        const response = await fetch('/api/connect4/predict', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                board: board,
                active_player_idx: activePlayerIdx,
                history: hmmHistory,
                rows: rows,
                cols: cols,
                win_count: winCount,
                num_players: numPlayers
            })
        });
        const data = await response.json();

        const container = document.getElementById('playerProbabilities');
        container.innerHTML = '';
        players.forEach((p, idx) => {
            const prob = (data.win_probabilities[idx] * 100).toFixed(1);
            container.innerHTML += `
                <div style="font-size: 13px;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                        <span style="font-weight: 600; color: ${p.color}">${p.name}</span>
                        <span>${prob}%</span>
                    </div>
                    <div style="background: rgba(255,255,255,0.05); height: 6px; border-radius: 3px; overflow: hidden;">
                        <div style="background: ${p.color}; width: ${prob}%; height: 100%; transition: width 0.3s ease;"></div>
                    </div>
                </div>
            `;
        });

        document.getElementById('hmmPredictionValue').innerText = data.prediction;
    } catch (err) {
        console.error("Failed to update predictions:", err);
    }
}


// Theme colors for players coins
const playerColors = [
    'hsl(210, 100%, 55%)',  // Player 1: Neon Blue
    'hsl(38, 95%, 55%)',   // Player 2: Amber
    'hsl(150, 80%, 45%)',   // Player 3: Emerald Green
    'hsl(355, 75%, 55%)',   // Player 4: Crimson
    'hsl(270, 75%, 60%)',   // Player 5: Purple
    'hsl(185, 95%, 48%)'    // Player 6: Cyan
];

document.addEventListener('DOMContentLoaded', () => {
    updatePlayerConfig();
    initConnect4Board();
    updateAlgorithmHeader();
});

function adjustGrid(type, amount) {
    if (type === 'rows') {
        const input = document.getElementById('boardRows');
        let val = parseInt(input.value) || 6;
        val += amount;
        if (val < 3) val = 3;
        if (val > 30) val = 30; // Limit for visual grid comfort
        input.value = val;
    } else if (type === 'cols') {
        const input = document.getElementById('boardCols');
        let val = parseInt(input.value) || 7;
        val += amount;
        if (val < 3) val = 3;
        if (val > 30) val = 30;
        input.value = val;
    } else if (type === 'k') {
        const input = document.getElementById('connectK');
        let val = parseInt(input.value) || 4;
        val += amount;
        if (val < 3) val = 3;
        if (val > 10) val = 10;
        input.value = val;
    }
    initConnect4Board();
}

function adjustPlayerCount(amount) {
    const input = document.getElementById('playerCount');
    let val = parseInt(input.value) || 2;
    val += amount;
    if (val < 1) val = 1;
    input.value = val;
    updatePlayerConfig();
}

function updateAlgorithmHeader() {
    const algo = document.getElementById('adversarialAlgo').value;
    const header = document.getElementById('algoHeaderTitle');
    if (header) {
        header.innerHTML = `<i class="fa-solid fa-circle-dot"></i> Connect (${algo})`;
    }
    updateConflictsDisplay();
}

function updateConflictsDisplay() {
    const algo = document.getElementById('adversarialAlgo').value;
    const panel = document.getElementById('conflictsPanel');
    if (!panel) return;
    if (algo === 'MIN_CONFLICTS') {
        panel.style.display = 'block';
        
        const activePlayer = players[activePlayerIdx];
        if (!activePlayer) {
            document.getElementById('conflictsValue').innerText = 0;
            return;
        }
        
        // Find opponent IDs
        const opponentIds = players.map(p => p.id).filter(id => id !== activePlayer.id);
        let conflicts = 0;
        
        // Helper to check window
        const checkWindow = (w) => {
            for (const oppId of opponentIds) {
                const oppCount = w.filter(x => x === oppId).length;
                const emptyCount = w.filter(x => x === 0).length;
                if (oppCount === winCount - 1 && emptyCount === 1) {
                    conflicts++;
                }
            }
        };
        
        // Scan horizontal windows
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c <= cols - winCount; c++) {
                const w = [];
                for (let i = 0; i < winCount; i++) w.push(board[r][c + i]);
                checkWindow(w);
            }
        }
        
        // Scan vertical windows
        for (let r = 0; r <= rows - winCount; r++) {
            for (let c = 0; c < cols; c++) {
                const w = [];
                for (let i = 0; i < winCount; i++) w.push(board[r + i][c]);
                checkWindow(w);
            }
        }
        
        // Scan positive diagonal windows
        for (let r = 0; r <= rows - winCount; r++) {
            for (let c = 0; c <= cols - winCount; c++) {
                const w = [];
                for (let i = 0; i < winCount; i++) w.push(board[r + i][c + i]);
                checkWindow(w);
            }
        }
        
        // Scan negative diagonal windows
        for (let r = winCount - 1; r < rows; r++) {
            for (let c = 0; c <= cols - winCount; c++) {
                const w = [];
                for (let i = 0; i < winCount; i++) w.push(board[r - i][c + i]);
                checkWindow(w);
            }
        }
        
        document.getElementById('conflictsValue').innerText = conflicts;
    } else {
        panel.style.display = 'none';
    }
}

function updatePlayerConfig() {
    numPlayers = Math.max(1, parseInt(document.getElementById('playerCount').value) || 2);
    const container = document.getElementById('playerConfigs');
    container.innerHTML = '';
    
    players = [];
    for (let i = 0; i < numPlayers; i++) {
        const pId = i + 1;
        const color = playerColors[i % playerColors.length];
        container.innerHTML += `
            <div class="player-config-card">
                <span class="player-label">
                    <span class="player-dot" style="background: ${color}"></span>
                    Player ${pId}
                </span>
                <div class="player-type-toggle">
                    <button class="toggle-btn active" id="toggle-${i}-human" onclick="setPlayerType(${i}, 'human')">Human</button>
                    <button class="toggle-btn" id="toggle-${i}-ai" onclick="setPlayerType(${i}, 'ai')">AI</button>
                </div>
            </div>
        `;
        players.push({
            id: pId,
            name: `Player ${pId}`,
            color: color,
            type: 'human',
            score: 0
        });
    }
}

function setPlayerType(idx, type) {
    players[idx].type = type;
    document.getElementById(`toggle-${idx}-human`).classList.toggle('active', type === 'human');
    document.getElementById(`toggle-${idx}-ai`).classList.toggle('active', type === 'ai');
}

function initConnect4Board() {
    rows = parseInt(document.getElementById('boardRows').value) || 6;
    cols = parseInt(document.getElementById('boardCols').value) || 7;
    winCount = parseInt(document.getElementById('connectK').value) || 4;
    
    gameRunning = false;
    isAnimating = false;
    
    stopTimer();
    document.getElementById('gameTimer').innerText = '00:00';
    document.getElementById('totalMatchCost').innerText = '0';
    totalMatchCost = 0;
    gamePath = [];
    hmmHistory = [];
    updateConflictsDisplay();
    document.getElementById('probabilityPanel').style.display = 'none';
    
    document.getElementById('btnStart').disabled = false;
    document.getElementById('btnStop').disabled = true;
    document.getElementById('btnHint').disabled = true;
    document.getElementById('turnDisplay').style.display = 'none';
    
    document.getElementById('statNodes').innerText = '0';
    document.getElementById('statCutoffs').innerText = '0';
    document.getElementById('statTime').innerText = '0.00';
    document.getElementById('statScore').innerText = '0.0';
    
    board = Array(rows).fill(null).map(() => Array(cols).fill(0));
    
    // Auto adjust wrapper aspect ratio
    const wrapper = document.getElementById('boardWrapper');
    if (wrapper) {
        wrapper.style.aspectRatio = `${cols}/${rows}`;
    }
    
    renderBoard();
    updateVDCInfo();
    
    document.getElementById('moveLog').innerHTML = `
        <div style="color: hsl(var(--text-secondary)); font-size: 13px; text-align: center; padding: 20px 0;">
            Gravity grid generated: ${rows}x${cols} (Connect ${winCount}).
        </div>
    `;
}

function renderBoard() {
    const grid = document.getElementById('connectBoard');
    grid.innerHTML = '';
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    
    for (let c = 0; c < cols; c++) {
        const colBtn = document.createElement('button');
        colBtn.className = 'connect4-col-btn';
        colBtn.id = `col-${c}`;
        colBtn.style.padding = '0';
        colBtn.style.margin = '0';
        
        colBtn.addEventListener('click', () => handleColClick(c));
        
        for (let r = 0; r < rows; r++) {
            const cell = document.createElement('div');
            cell.className = 'connect4-cell';
            cell.id = `c4-${r}-${c}`;
            colBtn.appendChild(cell);
        }
        
        grid.appendChild(colBtn);
    }
    
    updateCoinPositions();
}

// Stable coin positions rendering (prevents disappearing and lagging)
function updateCoinPositions() {
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const val = board[r][c];
            const cell = document.getElementById(`c4-${r}-${c}`);
            if (cell) {
                // Clear only if child doesn't match
                const hasCoin = cell.querySelector('.connect4-coin');
                if (val !== 0) {
                    if (!hasCoin) {
                        const coin = document.createElement('div');
                        coin.className = `connect4-coin coin-p${val}`;
                        const pColor = playerColors[(val - 1) % playerColors.length];
                        coin.style.background = `radial-gradient(circle at 35% 35%, ${pColor} 10%, rgba(0,0,0,0.7) 90%)`;
                        coin.style.borderColor = pColor;
                        cell.appendChild(coin);
                    }
                } else {
                    cell.innerHTML = '';
                }
            }
        }
    }
}

function updateVDCInfo(data = {}) {
    const fillList = (id, items) => {
        const el = document.getElementById(id);
        el.innerHTML = '';
        items.forEach(item => {
            el.innerHTML += `<li>${item}</li>`;
        });
    };
    
    if (data.variables) {
        fillList('vdcVariables', data.variables);
        fillList('vdcDomains', Object.entries(data.domains).map(([k, v]) => `${k} ∈ rows [0-${rows-1}]`));
        fillList('vdcConstraints', data.constraints);
    } else {
        const vars = Array(cols).fill(0).map((_, i) => `Col${i} (Column Drop Index)`);
        const domains = Array(cols).fill(0).map((_, i) => `Col${i} ∈ Row [0-${rows-1}]`);
        const constraints = [
            "Gravity constraints: Token must settle at lowest empty row index",
            "Boundary constraints: Maximum column capacity limits",
            `Goal: ${winCount} in a line (Horiz, Vert, Diag)`
        ];
        
        fillList('vdcVariables', vars);
        fillList('vdcDomains', domains);
        fillList('vdcConstraints', constraints);
    }
}

function startGame() {
    gameRunning = true;
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    document.getElementById('btnStart').disabled = true;
    document.getElementById('btnStop').disabled = false;
    document.getElementById('btnHint').disabled = false;
    document.getElementById('turnDisplay').style.display = 'block';
    
    board = Array(rows).fill(null).map(() => Array(cols).fill(0));
    renderBoard();
    activePlayerIdx = 0;
    
    totalMatchCost = 0;
    gamePath = [];
    document.getElementById('totalMatchCost').innerText = '0';
    updateConflictsDisplay();
    
    startTimer();
    updateWinProbabilities();
    
    logToHistory("Match Started! Grid drop chutes open.");
    nextTurn();
}

function stopGame() {
    gameRunning = false;
    isAnimating = false;
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    
    document.getElementById('btnStart').disabled = false;
    document.getElementById('btnStop').disabled = true;
    document.getElementById('btnHint').disabled = true;
    document.getElementById('turnDisplay').style.display = 'none';
    
    stopTimer();
    
    logToHistory("Match stopped by user.");
}

function logToHistory(text, extra = '') {
    const log = document.getElementById('moveLog');
    if (log.innerHTML.includes("No moves recorded")) {
        log.innerHTML = '';
    }
    
    log.innerHTML = `
        <div class="log-item">
            <span>${text}</span>
            <span style="color: hsl(var(--active-theme-alt)); font-weight: 700;">${extra}</span>
        </div>
    ` + log.innerHTML;
}

function nextTurn() {
    if (!gameRunning) return;
    
    const activePlayer = players[activePlayerIdx];
    document.getElementById('activePlayerName').innerText = activePlayer.name;
    document.getElementById('activePlayerName').style.color = activePlayer.color;
    
    if (activePlayer.type === 'ai') {
        if (aiTimeoutId) clearTimeout(aiTimeoutId);
        aiTimeoutId = setTimeout(runAiTurn, 1000);
    }
}

async function runAiTurn() {
    if (!gameRunning || isAnimating) return;
    
    const activePlayer = players[activePlayerIdx];
    const algo = document.getElementById('adversarialAlgo').value;
    const depth = parseInt(document.getElementById('searchDepth').value);
    
    logToHistory(`${activePlayer.name} AI tree search (${algo})...`);
    
    // Server supports Minimax, Alpha-Beta, HMM, and BAYES_NET
    let solveAlgo = 'Alpha-Beta';
    if (['DFS', 'MINIMAX'].includes(algo)) {
        solveAlgo = 'Minimax';
    } else if (['HMM', 'BAYES_NET'].includes(algo)) {
        solveAlgo = algo;
    }

    try {
        const response = await fetch('/api/connect4/move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                rows: rows,
                cols: cols,
                win_count: winCount,
                num_players: numPlayers,
                board: board,
                player_id: activePlayer.id,
                algorithm: solveAlgo,
                depth: depth,
                history: hmmHistory
            })
        });
        const data = await response.json();
        
        updateStats(data);
        updateVDCInfo(data);
        
        if (data.best_col !== null && data.best_col !== -1) {
            const destRow = await dropCoin(data.best_col, activePlayer.id);
            if (destRow !== -1) {
                logToHistory(`${activePlayer.name} AI dropped in Column ${data.best_col} (Row 0 ➔ Row ${destRow}) using ${algo}.`, `Score: ${data.score.toFixed(1)} | Nodes: ${data.nodes_expanded}`);
                cycleTurn();
            } else {
                logToHistory(`${activePlayer.name} AI failed to drop in Column ${data.best_col}.`, 'FAILED');
                cycleTurn();
            }
        } else {
            logToHistory(`${activePlayer.name} AI passes turn.`, 'PASS');
            cycleTurn();
        }
    } catch (err) {
        console.error("AI turn failure:", err);
        const validCols = getValidCols();
        if (validCols.length > 0) {
            const randCol = validCols[Math.floor(Math.random() * validCols.length)];
            dropCoin(randCol, activePlayer.id).then((destRow) => {
                if (destRow !== -1) {
                    logToHistory(`${activePlayer.name} AI (fallback random) dropped in Column ${randCol} (Row 0 ➔ Row ${destRow}).`, 'Cost: 1 token');
                }
                cycleTurn();
            });
        }
    }
}

function handleColClick(col) {
    if (!gameRunning || isAnimating) return;
    
    const activePlayer = players[activePlayerIdx];
    if (activePlayer.type === 'ai') return;
    
    if (board[0][col] !== 0) return; // Full
    
    dropCoin(col, activePlayer.id).then((destRow) => {
        if (destRow !== -1) {
            logToHistory(`${activePlayer.name} dropped token in Column ${col} (Row 0 ➔ Row ${destRow}).`, 'Cost: 1 token');
            cycleTurn();
        }
    });
}

async function dropCoin(col, player) {
    isAnimating = true;
    
    let destRow = -1;
    for (let r = rows - 1; r >= 0; r--) {
        if (board[r][col] === 0) {
            destRow = r;
            break;
        }
    }
    
    if (destRow === -1) {
        isAnimating = false;
        return -1; // Full
    }
    
    // Stable gravity dropping coins animation
    for (let r = 0; r <= destRow; r++) {
        if (!gameRunning) {
            isAnimating = false;
            return -1;
        }
        board[r][col] = player;
        updateCoinPositions();
        await new Promise(res => setTimeout(res, 60));
        
        if (r < destRow) {
            board[r][col] = 0; // Clear intermediate
        }
    }
    
    if (!gameRunning) {
        isAnimating = false;
        return -1;
    }
    
    isAnimating = false;
    
    gamePath.push(`(${destRow},${col})`);
    totalMatchCost++;
    document.getElementById('totalMatchCost').innerText = totalMatchCost;
    updateConflictsDisplay();
    const eventType = getConnect4EventType(destRow, col, player);
    hmmHistory.push(eventType);
    
    updateWinProbabilities();
    
    // Verify victory
    const winResult = checkWinner();
    if (winResult > 0) {
        gameRunning = false;
        stopTimer();
        
        const winner = players[winResult - 1];
        winner.score = 100;
        
        logToHistory(`Game Over! Winner: ${winner.name}`, 'VICTORY');
        
        // Redirect scores
        const scoresString = players.map(p => {
            const tokensCount = board.flat().filter(x => x === p.id).length;
            return `${p.name}:${p.id === winResult ? 100 : tokensCount * 10}`;
        }).join(',');
        
        setTimeout(() => {
            const timeVal = document.getElementById('statTime') ? document.getElementById('statTime').innerText + ' ms' : '0.00 ms';
            window.location.href = `/result?winner=${encodeURIComponent(winner.name)}&scores=${encodeURIComponent(scoresString)}&path=${encodeURIComponent(gamePath.join('->'))}&timer=${encodeURIComponent(document.getElementById('gameTimer').innerText)}&algo=${encodeURIComponent(document.getElementById('adversarialAlgo').value)}&time_taken=${encodeURIComponent(timeVal)}&total_cost=${totalMatchCost}`;
        }, 1200);
        
    } else if (winResult === -1) {
        gameRunning = false;
        stopTimer();
        logToHistory("Game Over! Grid filled completely.", 'DRAW');
        
        const scoresString = players.map(p => {
            const tokensCount = board.flat().filter(x => x === p.id).length;
            return `${p.name}:${tokensCount * 10}`;
        }).join(',');
        
        setTimeout(() => {
            const timeVal = document.getElementById('statTime') ? document.getElementById('statTime').innerText + ' ms' : '0.00 ms';
            window.location.href = `/result?winner=No+One&scores=${encodeURIComponent(scoresString)}&path=${encodeURIComponent(gamePath.join('->'))}&timer=${encodeURIComponent(document.getElementById('gameTimer').innerText)}&algo=${encodeURIComponent(document.getElementById('adversarialAlgo').value)}&time_taken=${encodeURIComponent(timeVal)}&total_cost=${totalMatchCost}`;
        }, 1200);
    }

    return destRow;
}

function checkWinner() {
    // Horizontal
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols - winCount + 1; c++) {
            const first = board[r][c];
            if (first !== 0 && Array(winCount).fill(0).every((_, i) => board[r][c + i] === first)) {
                return first;
            }
        }
    }
    
    // Vertical
    for (let r = 0; r < rows - winCount + 1; r++) {
        for (let c = 0; c < cols; c++) {
            const first = board[r][c];
            if (first !== 0 && Array(winCount).fill(0).every((_, i) => board[r + i][c] === first)) {
                return first;
            }
        }
    }
    
    // Pos Diagonal
    for (let r = winCount - 1; r < rows; r++) {
        for (let c = 0; c < cols - winCount + 1; c++) {
            const first = board[r][c];
            if (first !== 0 && Array(winCount).fill(0).every((_, i) => board[r - i][c + i] === first)) {
                return first;
            }
        }
    }
    
    // Neg Diagonal
    for (let r = 0; r < rows - winCount + 1; r++) {
        for (let c = 0; c < cols - winCount + 1; c++) {
            const first = board[r][c];
            if (first !== 0 && Array(winCount).fill(0).every((_, i) => board[r + i][c + i] === first)) {
                return first;
            }
        }
    }
    
    if (getValidCols().length === 0) {
        return -1;
    }
    
    return 0;
}

function getValidCols() {
    return Array(cols).fill(0).map((_, i) => i).filter(c => board[0][c] === 0);
}

function cycleTurn() {
    if (!gameRunning) return;
    activePlayerIdx = (activePlayerIdx + 1) % players.length;
    updateConflictsDisplay();
    nextTurn();
}

async function requestHint() {
    if (!gameRunning || isAnimating) return;
    
    const activePlayer = players[activePlayerIdx];
    const algo = document.getElementById('adversarialAlgo').value;
    const depth = parseInt(document.getElementById('searchDepth').value);
    
    logToHistory(`AI hint requested via ${algo}...`);
    
    let solveAlgo = 'Alpha-Beta';
    if (['DFS', 'MINIMAX'].includes(algo)) {
        solveAlgo = 'Minimax';
    } else if (['HMM', 'BAYES_NET'].includes(algo)) {
        solveAlgo = algo;
    }

    try {
        const response = await fetch('/api/connect4/move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                rows: rows,
                cols: cols,
                win_count: winCount,
                num_players: numPlayers,
                board: board,
                player_id: activePlayer.id,
                algorithm: solveAlgo,
                depth: depth,
                history: hmmHistory
            })
        });
        const data = await response.json();
        
        updateStats(data);
        
        if (data.best_col !== null && data.best_col !== -1) {
            let destR = -1;
            for (let r = rows - 1; r >= 0; r--) {
                if (board[r][data.best_col] === 0) {
                    destR = r;
                    break;
                }
            }
            
            if (destR !== -1) {
                const cell = document.getElementById(`c4-${destR}-${data.best_col}`);
                if (cell) {
                    cell.style.background = 'rgba(235, 180, 10, 0.55)';
                    logToHistory(`AI suggests dropping in Column ${data.best_col} (Row 0 ➔ Row ${destR}).`, `Score: ${data.score.toFixed(1)}`);
                    setTimeout(() => {
                        cell.style.background = '';
                    }, 2000);
                }
            }
        } else {
            logToHistory("No suggested moves available.");
        }
    } catch (err) {
        console.error("Hint failure:", err);
    }
}

function updateStats(data) {
    document.getElementById('statNodes').innerText = data.nodes_expanded || 0;
    document.getElementById('statCutoffs').innerText = data.cutoffs || 0;
    document.getElementById('statTime').innerText = (data.execution_time_ms || 0).toFixed(2);
    document.getElementById('statScore').innerText = (data.score || 0.0).toFixed(1);
}

function resetGame() {
    initConnect4Board();
}
