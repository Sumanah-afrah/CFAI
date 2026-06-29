// N-Queens Chessboard and Game Client Engine

let boardN = 8;
let boardState = []; // Used for AI solver animation
let duelQueens = []; // Placed queens in active match: {row, col, player}
let gameRunning = false;
let isAnimating = false;
let players = [];
let activePlayerIdx = 0;
let aiTimeoutId = null;

let timerInterval = null;
let timerSeconds = 0;

// Traversed path tracking
let gamePath = [];
let totalMatchCost = 0;
let hmmHistory = [];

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

function getQueensEventType(row, col, playerId) {
    const centerStart = boardN / 4;
    const centerEnd = (3 * boardN) / 4;
    if (row >= centerStart && row < centerEnd && col >= centerStart && col < centerEnd) {
        return "center_placement";
    }
    if (row === 0 || row === boardN - 1 || col === 0 || col === boardN - 1) {
        return "edge_placement";
    }
    return "attack_block";
}

async function updateWinProbabilities() {
    if (!gameRunning) {
        document.getElementById('probabilityPanel').style.display = 'none';
        document.getElementById('hmmPanel').style.display = 'none';
        return;
    }
    document.getElementById('probabilityPanel').style.display = 'block';
    document.getElementById('hmmPanel').style.display = 'block';
    
    if (players.length === 1) {
        const container = document.getElementById('playerProbabilities');
        container.innerHTML = `
            <div style="font-size: 13px; text-align: center; color: hsl(var(--theme-queens-alt));">
                Solving N-Queens... Win Probability: 100%
            </div>
        `;
        document.getElementById('hmmPredictionValue').innerText = "Single-player optimization mode.";
        return;
    }
    
    try {
        const response = await fetch('/api/queens/predict', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                queens_placed: duelQueens.map(q => [q.row, q.col, q.player]),
                active_player_idx: activePlayerIdx,
                history: hmmHistory,
                n: boardN,
                num_players: players.length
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


const playerColors = [
    'hsl(270, 75%, 60%)',   // Royal Purple
    'hsl(38, 95%, 55%)',    // Amber
    'hsl(150, 80%, 45%)',   // Green
    'hsl(210, 100%, 55%)',  // Blue
    'hsl(355, 75%, 55%)',   // Crimson
    'hsl(185, 95%, 48%)'    // Cyan
];

document.addEventListener('DOMContentLoaded', () => {
    updatePlayerConfig();
    initChessBoard();
    updateAlgorithmHeader();
});

function adjustBoardN(amount) {
    const input = document.getElementById('boardN');
    let val = parseInt(input.value) || 8;
    val += amount;
    if (val < 3) val = 3;
    if (val > 16) val = 16;
    input.value = val;
    initChessBoard();
}

function adjustPlayerCount(amount) {
    const input = document.getElementById('playerCount');
    let val = parseInt(input.value) || 2;
    val += amount;
    if (val < 1) val = 1;
    input.value = val;
    updatePlayerConfig();
}

function updateConflictsDisplay() {
    const algo = document.getElementById('cspAlgo').value;
    const panel = document.getElementById('conflictsPanel');
    if (!panel) return;
    if (algo === 'MIN_CONFLICTS') {
        panel.style.display = 'block';
        let conflicts = 0;
        for (let i = 0; i < duelQueens.length; i++) {
            for (let j = i + 1; j < duelQueens.length; j++) {
                const q1 = duelQueens[i];
                const q2 = duelQueens[j];
                if (q1.row === q2.row || q1.col === q2.col || Math.abs(q1.row - q2.row) === Math.abs(q1.col - q2.col)) {
                    conflicts++;
                }
            }
        }
        document.getElementById('conflictsValue').innerText = conflicts;
    } else {
        panel.style.display = 'none';
    }
}

function updateAlgorithmHeader() {
    const algo = document.getElementById('cspAlgo').value;
    const header = document.getElementById('algoHeaderTitle');
    if (header) {
        header.innerHTML = `<i class="fa-solid fa-chess-queen"></i> N-Queens (${algo})`;
    }
    updateConflictsDisplay();
}

function updatePlayerConfig() {
    const count = Math.max(1, parseInt(document.getElementById('playerCount').value) || 2);
    const container = document.getElementById('playerConfigs');
    container.innerHTML = '';
    
    players = [];
    for (let i = 0; i < count; i++) {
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

function initChessBoard() {
    boardN = parseInt(document.getElementById('boardN').value) || 8;
    if (boardN < 3) boardN = 3;
    if (boardN > 16) boardN = 16;
    
    gameRunning = false;
    isAnimating = false;
    stopTimer();
    document.getElementById('gameTimer').innerText = '00:00';
    document.getElementById('totalMatchCost').innerText = '0';
    totalMatchCost = 0;
    hmmHistory = [];
    updateConflictsDisplay();
    document.getElementById('probabilityPanel').style.display = 'none';
    
    document.getElementById('btnStart').disabled = false;
    document.getElementById('btnStop').disabled = true;
    document.getElementById('btnHint').disabled = true;
    document.getElementById('turnDisplay').style.display = 'none';

    document.getElementById('statNodes').innerText = '0';
    document.getElementById('statExplored').innerText = '0';
    document.getElementById('statTime').innerText = '0.00';
    document.getElementById('statStatus').innerText = 'Ready';
    
    boardState = Array(boardN).fill(-1);
    duelQueens = [];
    
    renderBoard();
    updateVDCInfo();
    
    document.getElementById('moveLog').innerHTML = `
        <div style="color: hsl(var(--text-secondary)); font-size: 13px; text-align: center; padding: 20px 0;">
            Chessboard generated with dimension ${boardN}x${boardN}.
        </div>
    `;
}

function renderBoard() {
    const board = document.getElementById('chessBoard');
    board.innerHTML = '';
    board.style.gridTemplateColumns = `repeat(${boardN}, 1fr)`;
    board.style.gridTemplateRows = `repeat(${boardN}, 1fr)`;
    
    for (let r = 0; r < boardN; r++) {
        for (let c = 0; c < boardN; c++) {
            const isLight = (r + c) % 2 === 0;
            const cellDiv = document.createElement('div');
            cellDiv.className = `chess-cell ${isLight ? 'light-cell' : 'dark-cell'}`;
            cellDiv.id = `chess-${r}-${c}`;
            cellDiv.dataset.row = r;
            cellDiv.dataset.col = c;
            
            cellDiv.addEventListener('click', () => handleCellClick(r, c));
            board.appendChild(cellDiv);
        }
    }
    
    updateQueenGraphics();
}

// Fixed constant Queen graphics rendering (keeps queens static, prevents lag and disappearing)
function updateQueenGraphics() {
    // Clear previously highlighted threats but keep queens intact
    document.querySelectorAll('.chess-cell').forEach(cell => {
        cell.classList.remove('threatened');
    });

    // Draw all active placed queens stably
    duelQueens.forEach(q => {
        const cell = document.getElementById(`chess-${q.row}-${q.col}`);
        if (cell && cell.innerHTML === '') {
            const pColor = playerColors[(q.player - 1) % playerColors.length];
            cell.innerHTML = `<span class="queen-piece" style="color: ${pColor}; font-size: 28px; filter: drop-shadow(0 0 8px ${pColor});"><i class="fa-solid fa-chess-queen"></i></span>`;
        }
    });
    
    // Highlight threatened squares if game is active
    if (gameRunning) {
        highlightThreats();
    }
}

function highlightThreats() {
    for (let r = 0; r < boardN; r++) {
        for (let c = 0; c < boardN; c++) {
            if (isUnderAttack(r, c)) {
                const cell = document.getElementById(`chess-${r}-${c}`);
                if (cell && cell.innerHTML === '') {
                    cell.classList.add('threatened');
                }
            }
        }
    }
}

function isUnderAttack(row, col) {
    for (let i = 0; i < duelQueens.length; i++) {
        const q = duelQueens[i];
        if (q.row === row || q.col === col || Math.abs(q.row - row) === Math.abs(q.col - col)) {
            return true;
        }
    }
    return false;
}

function logToHistory(text, extra = '') {
    const log = document.getElementById('moveLog');
    if (log.innerHTML.includes("No moves performed")) {
        log.innerHTML = '';
    }
    
    log.innerHTML = `
        <div class="log-item">
            <span>${text}</span>
            <span style="color: hsl(var(--active-theme-alt)); font-weight: 700;">${extra}</span>
        </div>
    ` + log.innerHTML;
}

function startGame() {
    gameRunning = true;
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    duelQueens = [];
    activePlayerIdx = 0;
    
    // Reset path tracking
    gamePath = [];
    totalMatchCost = 0;
    document.getElementById('totalMatchCost').innerText = '0';
    updateConflictsDisplay();
    
    document.getElementById('btnStart').disabled = true;
    document.getElementById('btnStop').disabled = false;
    document.getElementById('btnHint').disabled = false;
    document.getElementById('turnDisplay').style.display = 'block';
    
    renderBoard();
    logToHistory("Match Started!");
    
    startTimer();
    updateWinProbabilities();
    
    nextTurn();
}

function stopGame() {
    gameRunning = false;
    isAnimating = false;
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    
    stopTimer();
    
    document.getElementById('btnStart').disabled = false;
    document.getElementById('btnStop').disabled = true;
    document.getElementById('btnHint').disabled = true;
    document.getElementById('turnDisplay').style.display = 'none';
    
    logToHistory("Match stopped by user.");
}

function nextTurn() {
    if (!gameRunning) return;
    
    const activePlayer = players[activePlayerIdx];
    document.getElementById('activePlayerName').innerText = activePlayer.name;
    document.getElementById('activePlayerName').style.color = activePlayer.color;
    
    // Check if there are any valid moves remaining
    const moves = getValidMoves();
    
    if (moves.length === 0) {
        // Game over!
        gameRunning = false;
        stopTimer();
        
        let winnerName = "No One";
        let winnerScore = 0;
        
        if (players.length === 1) {
            // 1 player mode: getting stuck means game is concluded.
            // If they placed exactly N queens, they won! Otherwise they lost.
            if (duelQueens.length === boardN) {
                winnerName = activePlayer.name;
                winnerScore = boardN * 10;
                logToHistory("Successfully solved! Placed N queens.", 'VICTORY');
            } else {
                logToHistory("Solver stuck! No conflicts resolved.", 'FAILED');
            }
        } else {
            // Multiplayer mode: Last player to place a queen successfully wins!
            const winnerIdx = (activePlayerIdx - 1 + players.length) % players.length;
            const winner = players[winnerIdx];
            winnerName = winner.name;
            winner.score = 100;
            logToHistory(`Game Over! ${winner.name} placed the final queen and wins.`, 'VICTORY');
        }
        
        // Populate and redirect to separate victory result page
        const scoresString = players.map(p => `${p.name}:${p.score || (duelQueens.filter(q => q.player === p.id).length * 10)}`).join(',');
        
        setTimeout(() => {
            window.location.href = `/result?winner=${encodeURIComponent(winnerName)}&scores=${encodeURIComponent(scoresString)}&path=${encodeURIComponent(gamePath.join('->'))}&timer=${encodeURIComponent(document.getElementById('gameTimer').innerText)}&algo=${encodeURIComponent(document.getElementById('cspAlgo').value)}&time_taken=${encodeURIComponent(document.getElementById('statTime').innerText + ' ms')}&total_cost=${totalMatchCost}`;
        }, 1000);
        return;
    }

    if (activePlayer.type === 'ai') {
        document.getElementById('statStatus').innerText = 'AI thinking...';
        
        if (aiTimeoutId) clearTimeout(aiTimeoutId);
        if (players.length === 1) {
            // 1 Player AI: Run the full solver instantly and animate queen drops!
            aiTimeoutId = setTimeout(runFullSolverAi, 800);
        } else {
            // Multiplayer AI: select next best blocked move
            aiTimeoutId = setTimeout(executeAiMove, 1000);
        }
    } else {
        document.getElementById('statStatus').innerText = 'Your Turn';
    }
}

async function runFullSolverAi() {
    if (!gameRunning) return;
    
    const algo = document.getElementById('cspAlgo').value;
    logToHistory(`AI running CSP solver tree (${algo})...`);
    
    // Map chosen algorithms to available CSP backend solvers
    let solveAlgo = 'backtracking';
    if (['FORWARD_CHECKING', 'CSP'].includes(algo)) {
        solveAlgo = 'forwardchecking';
    } else if (['MIN_CONFLICTS', 'GREEDY'].includes(algo)) {
        solveAlgo = 'minconflicts';
    } else if (['HMM', 'BAYES_NET'].includes(algo)) {
        solveAlgo = algo.toLowerCase();
    }
    
    try {
        const response = await fetch('/api/queens/solve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ n: boardN, algorithm: solveAlgo })
        });
        const data = await response.json();
        
        updateStats(data);
        updateVDCInfo(data);
        
        if (data.success && data.explored_states) {
            isAnimating = true;
            const states = data.explored_states;
            const animateSpeed = boardN > 10 ? 25 : 80;
            
            // Solver step animation
            for (let i = 0; i < states.length; i++) {
                if (!gameRunning) break;
                
                // Convert state coordinates to duel queens representation
                duelQueens = [];
                for (let col = 0; col < boardN; col++) {
                    const row = states[i][col];
                    if (row !== -1) {
                        duelQueens.push({ row: row, col: col, player: 1 });
                    }
                }
                
                // Stable redraw
                document.querySelectorAll('.chess-cell').forEach(c => c.innerHTML = '');
                updateQueenGraphics();
                updateConflictsDisplay();
                document.getElementById('statExplored').innerText = i + 1;
                
                await new Promise(r => setTimeout(r, animateSpeed));
            }
            
            isAnimating = false;
            
            if (gameRunning) {
                // Settle on optimal solution
                duelQueens = [];
                const solutionPath = [];
                gamePath = [];
                for (let col = 0; col < boardN; col++) {
                    const row = data.solution[col];
                    duelQueens.push({ row: row, col: col, player: 1 });
                    solutionPath.push(`Q${col}@(${row},${col})`);
                    gamePath.push(`(${row},${col})`);
                }
                document.querySelectorAll('.chess-cell').forEach(c => c.innerHTML = '');
                updateQueenGraphics();
                updateConflictsDisplay();
                
                totalMatchCost = boardN;
                document.getElementById('totalMatchCost').innerText = totalMatchCost;
                
                document.getElementById('statStatus').innerText = 'Solved!';
                logToHistory(`AI completed Board solver successfully! Path: ${solutionPath.join(' ➔ ')} (Nodes Expanded: ${data.nodes_expanded}, Time: ${data.execution_time_ms.toFixed(2)}ms)`, 'SUCCESS');
                
                stopTimer();
                // Conclude single player win
                const scoresString = `Player 1:${boardN * 10}`;
                setTimeout(() => {
                    if (!gameRunning) return;
                    window.location.href = `/result?winner=Player+1&scores=${encodeURIComponent(scoresString)}&path=${encodeURIComponent(gamePath.join('->'))}&timer=${encodeURIComponent(document.getElementById('gameTimer').innerText)}&algo=${encodeURIComponent(document.getElementById('cspAlgo').value)}&time_taken=${encodeURIComponent(document.getElementById('statTime').innerText + ' ms')}&total_cost=${totalMatchCost}`;
                }, 1000);
            }
        } else {
            document.getElementById('statStatus').innerText = 'No Solution';
            logToHistory("No possible solution exists for this grid dimension.", 'FAILED');
            stopGame();
        }
    } catch (err) {
        console.error("AI Solver failed:", err);
        stopGame();
    }
}

async function executeAiMove() {
    if (!gameRunning) return;
    
    const activePlayer = players[activePlayerIdx];
    const difficulty = document.getElementById('aiDifficulty').value;
    const algo = document.getElementById('cspAlgo').value;
    
    logToHistory(`${activePlayer.name} AI evaluating grid...`);
    
    try {
        const response = await fetch('/api/queens/duel/move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                n: boardN,
                queens_placed: duelQueens.map(q => [q.row, q.col, q.player]),
                difficulty: difficulty
            })
        });
        const data = await response.json();
        
        if (data.success && data.move) {
            const [r, c] = data.move;
            duelQueens.push({ row: r, col: c, player: activePlayer.id });
            updateQueenGraphics();
            logToHistory(`${activePlayer.name} AI placed Queen at (${r}, ${c}) using ${algo} (Time: ${timerSeconds}s).`);
            
            gamePath.push(`(${r},${c})`);
            totalMatchCost++;
            document.getElementById('totalMatchCost').innerText = totalMatchCost;
            updateConflictsDisplay();
            
            const eventType = getQueensEventType(r, c, activePlayer.id);
            hmmHistory.push(eventType);
            
            updateWinProbabilities();
            cycleTurn();
        } else {
            cycleTurn(); // Loss trigger
        }
    } catch (err) {
        console.error("AI move error:", err);
        cycleTurn();
    }
}

function handleCellClick(r, c) {
    if (!gameRunning || isAnimating) return;
    
    const activePlayer = players[activePlayerIdx];
    if (activePlayer.type === 'ai') return;
    
    // Check if cell already occupied or threatened
    const cell = document.getElementById(`chess-${r}-${c}`);
    if (cell.innerHTML !== '' || isUnderAttack(r, c)) {
        return;
    }
    
    duelQueens.push({ row: r, col: c, player: activePlayer.id });
    updateQueenGraphics();
    logToHistory(`${activePlayer.name} placed a Queen at (${r}, ${c}) (Time: ${timerSeconds}s).`);
    
    gamePath.push(`(${r},${c})`);
    totalMatchCost++;
    document.getElementById('totalMatchCost').innerText = totalMatchCost;
    updateConflictsDisplay();
    
    const eventType = getQueensEventType(r, c, activePlayer.id);
    hmmHistory.push(eventType);
    
    updateWinProbabilities();
    cycleTurn();
}

function cycleTurn() {
    if (!gameRunning) return;
    activePlayerIdx = (activePlayerIdx + 1) % players.length;
    nextTurn();
}

function getValidMoves() {
    const moves = [];
    for (let r = 0; r < boardN; r++) {
        for (let c = 0; c < boardN; c++) {
            const occupied = duelQueens.some(q => q.row === r && q.col === c);
            if (!occupied && !isUnderAttack(r, c)) {
                moves.push([r, c]);
            }
        }
    }
    return moves;
}

async function requestHint() {
    if (!gameRunning || isAnimating) return;
    
    const activePlayer = players[activePlayerIdx];
    logToHistory(`Hint requested for ${activePlayer.name}...`);
    
    try {
        const response = await fetch('/api/queens/duel/move', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                n: boardN,
                queens_placed: duelQueens.map(q => [q.row, q.col, q.player]),
                difficulty: 'medium'
            })
        });
        const data = await response.json();
        
        if (data.success && data.move) {
            const [r, c] = data.move;
            const hintCell = document.getElementById(`chess-${r}-${c}`);
            if (hintCell) {
                hintCell.style.background = 'rgba(235, 180, 10, 0.5)';
                logToHistory(`Hint suggests placing Queen on cell (${r}, ${c}) to block opponent options.`, 'HINT');
                setTimeout(() => {
                    hintCell.style.background = '';
                }, 2000);
            }
        } else {
            logToHistory("No safe moves left.");
        }
    } catch (err) {
        console.error("Hint failed:", err);
    }
}

function updateStats(data) {
    document.getElementById('statNodes').innerText = data.nodes_expanded || 0;
    document.getElementById('statExplored').innerText = data.explored_states ? data.explored_states.length : 0;
    document.getElementById('statTime').innerText = (data.execution_time_ms || 0.00).toFixed(2);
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
        fillList('vdcDomains', Object.entries(data.domains).map(([k, v]) => `${k} ∈ rows [0-${boardN-1}]`));
        fillList('vdcConstraints', data.constraints);
    } else {
        const vars = Array(boardN).fill(0).map((_, i) => `Q${i} (Col ${i} Queen)`);
        const domains = Array(boardN).fill(0).map((_, i) => `Q${i} ∈ Row [0-${boardN-1}]`);
        const constraints = [
            "No two queens in the same row",
            "No two queens in the same column",
            "No two queens in the same diagonal"
        ];
        fillList('vdcVariables', vars);
        fillList('vdcDomains', domains);
        fillList('vdcConstraints', constraints);
    }
}

function resetGame() {
    initChessBoard();
}
