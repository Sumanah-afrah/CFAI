// Snakes & Ladders Client-Side Engine

let gridSize = 10;
let totalCells = 100;
let snakes = {};
let ladders = {};
let players = [];
let activePlayerIdx = 0;
let gameRunning = false;
let isMoving = false;
let boardSeed = 42;
let aiTimeoutId = null;

let timerInterval = null;
let timerSeconds = 0;

// Traversed path tracking
let gamePath = [];
let totalMatchCost = 0;
let rollHistory = [];
let hmmHistory = [];

function getCellCoordsStr(cellId) {
    const zeroIndexed = cellId - 1;
    const r = Math.floor(zeroIndexed / gridSize);
    const c = zeroIndexed % gridSize;
    const isEvenRow = r % 2 === 1;
    const col = isEvenRow ? (gridSize - 1 - c) : c;
    const row = gridSize - 1 - r; // 0-indexed row from top
    return `(${row},${col})`;
}

// 3D snakes and ladders are rendered procedurally on the board canvas. No flat image sprites required.

// Biased dice rolling function with player hit-count limiting
function getBiasedRoll(playerOrPos) {
    let playerPos = 1;
    let snakeCount = 0;
    let ladderCount = 0;
    let finalSnakeCount = 0;
    
    if (typeof playerOrPos === 'object' && playerOrPos !== null) {
        playerPos = playerOrPos.pos;
        snakeCount = playerOrPos.snakeCount || 0;
        ladderCount = playerOrPos.ladderCount || 0;
        finalSnakeCount = playerOrPos.finalSnakeCount || 0;
    } else {
        playerPos = parseInt(playerOrPos) || 1;
        snakeCount = 0;
        ladderCount = 0;
        finalSnakeCount = 0;
    }
    
    const weights = [1, 1, 1, 1, 1, 1]; // Baseline weights for rolls 1 to 6
    if (rollHistory && rollHistory.length > 0) {
        rollHistory.forEach(val => {
            if (val >= 1 && val <= 6) {
                weights[val - 1] = 0; // Prevent repeating recent roll values
            }
        });
    }
    for (let r = 1; r <= 6; r++) {
        const target = playerPos + r;
        if (target in snakes) {
            if (target === totalCells - 1) {
                // The final snake is a persistent boss obstacle up to 2 times!
                if (finalSnakeCount < 2) {
                    weights[r - 1] += 25.0; // Extremely high chance
                } else {
                    weights[r - 1] = 0.05;  // Block it completely once hit 2 times, so they can win!
                }
            } else {
                // Regular snakes
                if (snakeCount < 3) {
                    weights[r - 1] += 8.0;  // Boost to help get attacked
                } else {
                    weights[r - 1] = 0.05; // Prevent hitting a 4th snake
                }
            }
        }
        if (target in ladders) {
            if (ladderCount < 4) {
                weights[r - 1] += 12.0; // Boost to get 3-4 ladders
            } else {
                weights[r - 1] = 0.05; // Prevent getting a 5th ladder
            }
        }
    }
    
    // Sample from weights
    const sum = weights.reduce((a, b) => a + b, 0);
    let rand = Math.random() * sum;
    for (let i = 0; i < 6; i++) {
        rand -= weights[i];
        if (rand <= 0) {
            return i + 1;
        }
    }
    return Math.floor(Math.random() * 6) + 1;
}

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

// Fetch Bayes Win Probabilities and HMM next-step predictions from server
async function updateWinProbabilities() {
    if (!gameRunning) {
        document.getElementById('probabilityPanel').style.display = 'none';
        document.getElementById('hmmPanel').style.display = 'none';
        return;
    }
    document.getElementById('probabilityPanel').style.display = 'block';
    document.getElementById('hmmPanel').style.display = 'block';
    
    const playerPosList = players.map(p => p.pos);
    
    try {
        const response = await fetch('/api/snakes/predict', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                positions: playerPosList,
                active_player_idx: activePlayerIdx,
                history: hmmHistory,
                total_cells: totalCells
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


// Colors for player tokens
const playerColors = [
    'hsl(150, 80%, 45%)',   // Green
    'hsl(38, 95%, 55%)',    // Amber
    'hsl(270, 75%, 60%)',   // Purple
    'hsl(210, 100%, 55%)',  // Blue
    'hsl(355, 75%, 55%)',   // Crimson
    'hsl(185, 95%, 48%)'    // Cyan
];

document.addEventListener('DOMContentLoaded', () => {
    updatePlayerConfig();
    initGameBoard();
    updateAlgorithmHeader();
    
    // Canvas resizing
    window.addEventListener('resize', drawSnakesAndLadders);
});

function adjustPlayerCount(amount) {
    const input = document.getElementById('playerCount');
    let val = parseInt(input.value) || 2;
    val += amount;
    if (val < 1) val = 1;
    input.value = val;
    updatePlayerConfig();
}

function updateConflictsDisplay() {
    const algo = document.getElementById('searchAlgo').value;
    const panel = document.getElementById('conflictsPanel');
    if (!panel) return;
    if (algo === 'MIN_CONFLICTS') {
        panel.style.display = 'block';
        let conflicts = 0;
        players.forEach(p => {
            for (let r = 1; r <= 6; r++) {
                if ((p.pos + r) in snakes) {
                    conflicts++;
                }
            }
        });
        document.getElementById('conflictsValue').innerText = conflicts;
    } else {
        panel.style.display = 'none';
    }
}

function updateAlgorithmHeader() {
    const algo = document.getElementById('searchAlgo').value;
    const header = document.getElementById('algoHeaderTitle');
    if (header) {
        header.innerHTML = `<i class="fa-solid fa-arrow-up-right-dots"></i> Snakes and Ladders (${algo})`;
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
            pos: 1,
            type: 'human',
            snakeCount: 0,
            ladderCount: 0,
            finalSnakeCount: 0
        });
    }
}

function setPlayerType(idx, type) {
    players[idx].type = type;
    document.getElementById(`toggle-${idx}-human`).classList.toggle('active', type === 'human');
    document.getElementById(`toggle-${idx}-ai`).classList.toggle('active', type === 'ai');
}

async function initGameBoard() {
    gridSize = parseInt(document.getElementById('gridSize').value) || 10;
    totalCells = gridSize * gridSize;
    boardSeed = parseInt(document.getElementById('boardSeed').value) || 42;
    
    // Stop game loop
    gameRunning = false;
    stopTimer();
    document.getElementById('gameTimer').innerText = '00:00';
    document.getElementById('totalMatchCost').innerText = '0';
    totalMatchCost = 0;
    updateConflictsDisplay();
    document.getElementById('probabilityPanel').style.display = 'none';
    
    document.getElementById('btnStart').disabled = false;
    document.getElementById('btnStop').disabled = true;
    document.getElementById('btnRoll').disabled = true;
    document.getElementById('turnDisplay').style.display = 'none';

    // Fetch dynamic snakes & ladders generation from API
    try {
        const response = await fetch('/api/snakes/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ grid_size: gridSize, seed: boardSeed })
        });
        const data = await response.json();
        
        snakes = data.snakes;
        ladders = data.ladders;
        
        renderGrid();
        setTimeout(drawSnakesAndLadders, 100);
        updateVDC(data);
        resetPlayerPositions();
        
        document.getElementById('pathLog').innerHTML = `
            <div style="color: hsl(var(--text-secondary)); font-size: 13px; text-align: center; padding: 20px 0;">
                Board initialized with size ${gridSize}x${gridSize} (ladders mixed).
            </div>
        `;
    } catch (err) {
        console.error("Failed to generate board:", err);
    }
}

function renderGrid() {
    const grid = document.getElementById('snakesGrid');
    grid.innerHTML = '';
    grid.style.gridTemplateColumns = `repeat(${gridSize}, 1fr)`;
    grid.style.gridTemplateRows = `repeat(${gridSize}, 1fr)`;

    const cellsArray = [];
    for (let r = gridSize - 1; r >= 0; r--) {
        const rowCells = [];
        for (let c = 0; c < gridSize; c++) {
            const isEvenRow = (gridSize - 1 - r) % 2 === 1;
            const colIndex = isEvenRow ? (gridSize - 1 - c) : c;
            const cellId = r * gridSize + colIndex + 1;
            rowCells.push(cellId);
        }
        cellsArray.push(rowCells);
    }

    for (let r = 0; r < gridSize; r++) {
        for (let c = 0; c < gridSize; c++) {
            const cellId = cellsArray[r][c];
            const isEven = (r + c) % 2 === 0;
            
            const cellDiv = document.createElement('div');
            cellDiv.className = `snakes-cell ${isEven ? 'even-cell' : ''}`;
            cellDiv.id = `cell-${cellId}`;
            cellDiv.dataset.cellId = cellId;

            cellDiv.innerHTML = `
                <span class="cell-number">${cellId}</span>
                <div class="token-container" id="tokens-${cellId}"></div>
            `;
            grid.appendChild(cellDiv);
        }
    }
}

function resetPlayerPositions() {
    players.forEach(p => {
        p.pos = 1;
        p.snakeCount = 0;
        p.ladderCount = 0;
        p.finalSnakeCount = 0;
    });
    activePlayerIdx = 0;
    rollHistory = [];
    hmmHistory = [];
    updateTokensOnBoard();
}

function updateTokensOnBoard() {
    for (let i = 1; i <= totalCells; i++) {
        const container = document.getElementById(`tokens-${i}`);
        if (container) container.innerHTML = '';
    }
    
    players.forEach(p => {
        const container = document.getElementById(`tokens-${p.pos}`);
        if (container) {
            container.innerHTML += `
                <div class="game-token" style="background: ${p.color}" title="${p.name}"></div>
            `;
        }
    });
}

function getCellCenter(cellId) {
    const cell = document.getElementById(`cell-${cellId}`);
    const canvas = document.getElementById('boardCanvas');
    if (!cell || !canvas) return { x: 0, y: 0 };
    
    const cellRect = cell.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    
    return {
        x: (cellRect.left - canvasRect.left) + cellRect.width / 2,
        y: (cellRect.top - canvasRect.top) + cellRect.height / 2
    };
}

function drawSnakesAndLadders() {
    const canvas = document.getElementById('boardCanvas');
    const board = document.getElementById('boardWrapper');
    if (!canvas || !board) return;
    
    canvas.width = board.clientWidth;
    canvas.height = board.clientHeight;
    
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    const cellWidth = canvas.width / gridSize;
    
    // Draw Ladders
    for (const [bottom, top] of Object.entries(ladders)) {
        const start = getCellCenter(parseInt(bottom));
        const end = getCellCenter(parseInt(top));
        
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        
        ctx.save();
        ctx.translate(start.x, start.y);
        ctx.rotate(angle);
        
        // 3D Drop Shadow for the entire ladder
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetX = 5;
        ctx.shadowOffsetY = 8;
        
        const ladderWidth = cellWidth * 0.35;
        const railThickness = cellWidth * 0.07;
        const rungThickness = railThickness * 0.75;
        
        // Left Rail Cylinder Gradient (vertical span relative to Y = -ladderWidth/2)
        let gradLeft = ctx.createLinearGradient(0, -ladderWidth / 2 - railThickness / 2, 0, -ladderWidth / 2 + railThickness / 2);
        gradLeft.addColorStop(0, '#451a03'); // shadow
        gradLeft.addColorStop(0.25, '#b45309'); // warm brown
        gradLeft.addColorStop(0.5, '#f59e0b'); // gold highlight
        gradLeft.addColorStop(0.75, '#b45309');
        gradLeft.addColorStop(1, '#3b1201'); // shadow
        
        // Right Rail Cylinder Gradient (vertical span relative to Y = ladderWidth/2)
        let gradRight = ctx.createLinearGradient(0, ladderWidth / 2 - railThickness / 2, 0, ladderWidth / 2 + railThickness / 2);
        gradRight.addColorStop(0, '#451a03'); // shadow
        gradRight.addColorStop(0.25, '#b45309');
        gradRight.addColorStop(0.5, '#f59e0b');
        gradRight.addColorStop(0.75, '#b45309');
        gradRight.addColorStop(1, '#3b1201'); // shadow
        
        // Draw Left Rail
        ctx.strokeStyle = gradLeft;
        ctx.lineWidth = railThickness;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -ladderWidth / 2);
        ctx.lineTo(distance, -ladderWidth / 2);
        ctx.stroke();
        
        // Draw Right Rail
        ctx.strokeStyle = gradRight;
        ctx.lineWidth = railThickness;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, ladderWidth / 2);
        ctx.lineTo(distance, ladderWidth / 2);
        ctx.stroke();
        
        // Draw Rungs
        const rungSpacing = cellWidth * 0.28;
        const numRungs = Math.max(3, Math.floor(distance / rungSpacing));
        const step = distance / (numRungs + 1);
        
        for (let i = 1; i <= numRungs; i++) {
            const rx = i * step;
            
            // Rung Cylinder Gradient (running along horizontal X-axis for vertical rung)
            let gradRung = ctx.createLinearGradient(rx - rungThickness / 2, 0, rx + rungThickness / 2, 0);
            gradRung.addColorStop(0, '#3f1a01'); // shadow
            gradRung.addColorStop(0.25, '#a16207');
            gradRung.addColorStop(0.5, '#fbbf24'); // gold/wood highlight
            gradRung.addColorStop(0.75, '#a16207');
            gradRung.addColorStop(1, '#2d0f00'); // shadow
            
            ctx.strokeStyle = gradRung;
            ctx.lineWidth = rungThickness;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(rx, -ladderWidth / 2);
            ctx.lineTo(rx, ladderWidth / 2);
            ctx.stroke();
            
            // Bolt Caps (left and right joints) - disable canvas shadow temporarily for fine details
            ctx.shadowColor = 'transparent';
            
            // Left Bolt
            let boltGradLeft = ctx.createRadialGradient(rx - rungThickness * 0.1, -ladderWidth / 2 - rungThickness * 0.1, 0, rx, -ladderWidth / 2, rungThickness * 0.35);
            boltGradLeft.addColorStop(0, '#ffffff'); // glare
            boltGradLeft.addColorStop(0.4, '#cbd5e1'); // silver
            boltGradLeft.addColorStop(1, '#475569'); // steel
            ctx.fillStyle = boltGradLeft;
            ctx.beginPath();
            ctx.arc(rx, -ladderWidth / 2, rungThickness * 0.35, 0, Math.PI * 2);
            ctx.fill();
            
            // Right Bolt
            let boltGradRight = ctx.createRadialGradient(rx - rungThickness * 0.1, ladderWidth / 2 - rungThickness * 0.1, 0, rx, ladderWidth / 2, rungThickness * 0.35);
            boltGradRight.addColorStop(0, '#ffffff');
            boltGradRight.addColorStop(0.4, '#cbd5e1');
            boltGradRight.addColorStop(1, '#475569');
            ctx.fillStyle = boltGradRight;
            ctx.beginPath();
            ctx.arc(rx, ladderWidth / 2, rungThickness * 0.35, 0, Math.PI * 2);
            ctx.fill();
            
            // Restore shadow
            ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
            ctx.shadowBlur = 12;
            ctx.shadowOffsetX = 5;
            ctx.shadowOffsetY = 8;
        }
        
        ctx.restore();
    }
    
    // Draw Snakes
    for (const [head, tail] of Object.entries(snakes)) {
        const start = getCellCenter(parseInt(head));
        const end = getCellCenter(parseInt(tail));
        
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        
        ctx.save();
        ctx.translate(start.x, start.y);
        ctx.rotate(angle);
        
        // 3D Drop Shadow for the snake
        ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
        ctx.shadowBlur = 15;
        ctx.shadowOffsetX = 6;
        ctx.shadowOffsetY = 10;
        
        // Frequency of wave depends on snake length
        const waveFreq = Math.max(1, Math.floor(distance / cellWidth) * 0.5);
        const amplitude = cellWidth * 0.28;
        
        const numPoints = Math.max(120, Math.floor(distance * 0.8));
        const rMax = cellWidth * 0.12;
        const rMin = cellWidth * 0.025;
        
        // Draw body segments from tail (t=1) to head (t=0)
        for (let i = numPoints; i >= 0; i--) {
            const t = i / numPoints;
            const u = 1 - t; // u=0 at tail, u=1 at head
            
            const cx = t * distance;
            const cy = amplitude * Math.sin(t * waveFreq * Math.PI * 2);
            
            const r = rMin + (rMax - rMin) * Math.pow(u, 0.6);
            
            // Alternating colored bands along the body
            const bandIndex = Math.floor(u * 15);
            const isPrimaryColor = (bandIndex % 2 === 0);
            
            let colorH, colorS, colorL;
            if (isPrimaryColor) {
                colorH = 110; // Ultra Light Lime Green
                colorS = 100;
                colorL = 82;
            } else {
                colorH = 150; // Soft Mint Green / Glowing White
                colorS = 100;
                colorL = 90;
            }
            
            let bodyGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.05, cx, cy, r);
            bodyGrad.addColorStop(0, `hsl(${colorH}, ${colorS}%, 97%)`); // pure white specular highlight
            bodyGrad.addColorStop(0.3, `hsl(${colorH}, ${colorS}%, ${colorL}%)`);
            bodyGrad.addColorStop(0.8, `hsl(${colorH}, ${colorS}%, ${colorL - 6}%)`);
            bodyGrad.addColorStop(1, `hsl(${colorH}, ${colorS}%, ${colorL - 12}%)`); // extremely light border shadow
            
            ctx.fillStyle = bodyGrad;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
            
            // Draw a rattle at the tip of the tail
            if (i === numPoints) {
                ctx.save();
                ctx.shadowColor = 'transparent';
                ctx.fillStyle = '#f59e0b';
                for (let k = 0; k < 3; k++) {
                    ctx.beginPath();
                    ctx.arc(cx + k * rMin * 1.5, cy, rMin * (1 - k * 0.2), 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }
        }
        
        // Draw Snake Head at t=0
        const sampleT = 0.02;
        const sampleX = sampleT * distance;
        const sampleY = amplitude * Math.sin(sampleT * waveFreq * Math.PI * 2);
        const headAngle = Math.atan2(-sampleY, -sampleX);
        
        ctx.save();
        ctx.translate(0, 0);
        ctx.rotate(headAngle);
        
        ctx.shadowColor = 'transparent';
        
        // Head shape
        ctx.save();
        ctx.scale(1.4, 1.0);
        let headGrad = ctx.createRadialGradient(-rMax * 0.3, -rMax * 0.3, rMax * 0.05, 0, 0, rMax);
        headGrad.addColorStop(0, 'hsl(110, 100%, 95%)'); // Pure white specular
        headGrad.addColorStop(0.3, 'hsl(110, 100%, 82%)'); // Ultra-light green
        headGrad.addColorStop(1, 'hsl(110, 95%, 70%)'); // Lighter shaded edge
        ctx.fillStyle = headGrad;
        ctx.beginPath();
        ctx.arc(0, 0, rMax, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        
        // Eyes
        const eyeX = rMax * 0.5;
        const eyeY = rMax * 0.38;
        const eyeR = rMax * 0.2;
        const pupilR = rMax * 0.09;
        
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(eyeX, -eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.arc(eyeX + eyeR * 0.2, -eyeY, pupilR, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.arc(eyeX + eyeR * 0.2, eyeY, pupilR, 0, Math.PI * 2);
        ctx.fill();
        
        // Forked Tongue
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = cellWidth * 0.02;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(rMax * 1.2, 0);
        ctx.lineTo(rMax * 1.8, 0);
        ctx.moveTo(rMax * 1.8, 0);
        ctx.lineTo(rMax * 2.2, -rMax * 0.25);
        ctx.moveTo(rMax * 1.8, 0);
        ctx.lineTo(rMax * 2.2, rMax * 0.25);
        ctx.stroke();
        
        ctx.restore(); // Head rotation
        ctx.restore(); // Body rotation/translation
    }
}

function updateVDC(data) {
    const fillList = (id, items) => {
        const el = document.getElementById(id);
        el.innerHTML = '';
        items.forEach(item => {
            el.innerHTML += `<li>${item}</li>`;
        });
    };
    
    fillList('vdcVariables', data.variables || []);
    fillList('vdcDomains', data.domains || []);
    fillList('vdcConstraints', data.constraints || []);
}

function startGame() {
    gameRunning = true;
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    
    document.getElementById('btnStart').disabled = true;
    document.getElementById('btnStop').disabled = false;
    document.getElementById('turnDisplay').style.display = 'block';
    
    resetPlayerPositions();
    logToHistory("Match Started! Round 1 begins.");
    
    // Traversed path tracking init
    gamePath = [];
    players.forEach(p => {
        gamePath.push(getCellCoordsStr(p.pos));
    });
    totalMatchCost = 0;
    document.getElementById('totalMatchCost').innerText = '0';
    updateConflictsDisplay();
    
    startTimer();
    updateWinProbabilities();
    
    nextTurn();
}

function stopGame() {
    gameRunning = false;
    isMoving = false;
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    
    stopTimer();
    
    document.getElementById('btnStart').disabled = false;
    document.getElementById('btnStop').disabled = true;
    document.getElementById('btnRoll').disabled = true;
    document.getElementById('turnDisplay').style.display = 'none';
    
    logToHistory("Match stopped by user.");
}

function logToHistory(text, extra = '') {
    const log = document.getElementById('pathLog');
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
        document.getElementById('btnRoll').disabled = true;
        if (aiTimeoutId) clearTimeout(aiTimeoutId);
        aiTimeoutId = setTimeout(aiRoll, 1000);
    } else {
        document.getElementById('btnRoll').disabled = false;
    }
}

// 2 seconds Dice Roll Animation
async function animateDiceRoll(rollValue) {
    const overlay = document.getElementById('diceRollOverlay');
    if (!overlay) return;
    
    overlay.style.display = 'flex';
    
    // Flickering loop for 1.5 seconds
    const diceFaces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    const endTime = Date.now() + 1500;
    while (Date.now() < endTime) {
        const tempIndex = Math.floor(Math.random() * 6);
        overlay.innerText = diceFaces[tempIndex] + " " + (tempIndex + 1);
        await new Promise(r => setTimeout(r, 80));
    }
    
    // Settle on the actual value for remaining 500ms
    overlay.innerText = diceFaces[rollValue - 1] + " " + rollValue;
    await new Promise(r => setTimeout(r, 500));
    
    overlay.style.display = 'none';
}

async function manualRoll() {
    if (isMoving || !gameRunning) return;
    
    const roll = getBiasedRoll(players[activePlayerIdx]);
    
    // Animate dice first
    await animateDiceRoll(roll);
    
    await executeMove(players[activePlayerIdx], roll);
    cyclePlayerTurn();
}

async function aiRoll() {
    if (isMoving || !gameRunning) return;
    
    const activePlayer = players[activePlayerIdx];
    const algo = document.getElementById('searchAlgo').value;
    
    logToHistory(`${activePlayer.name} AI executing search (${algo})...`);
    
    // Server supports: BFS, DFS, UCS, ASTAR, GREEDY, HMM, BAYES_NET
    let solveAlgo = algo;
    const standardAlgos = ['BFS', 'DFS', 'UCS', 'ASTAR', 'GREEDY', 'HMM', 'BAYES_NET'];
    if (!standardAlgos.includes(algo)) {
        solveAlgo = 'BFS'; // Safe backend solver fallback
    }

    try {
        const response = await fetch('/api/snakes/solve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                grid_size: gridSize,
                seed: boardSeed,
                start: activePlayer.pos,
                algorithm: solveAlgo,
                history: hmmHistory
            })
        });
        const data = await response.json();
        
        updateStats(data);
        
        if (data.success && data.path && data.path.length > 0) {
            logToHistory(`${activePlayer.name} AI Search (${algo}) Optimal Path: ${data.path.join(' ➔ ')} (Path Cost: ${data.cost || (data.path.length - 1)}, Search Time: ${data.execution_time_ms.toFixed(2)}ms)`);
        }
        
        // Dynamic Biased Dice Roll
        const roll = getBiasedRoll(activePlayer);
        logToHistory(`${activePlayer.name} AI rolled a ${roll} (Biased Chance)`);
        
        // Animate dice roll
        await animateDiceRoll(roll);
        
        await executeMove(activePlayer, roll);
        cyclePlayerTurn();
    } catch (err) {
        console.error("AI Solve error:", err);
        const roll = getBiasedRoll(activePlayer);
        await animateDiceRoll(roll);
        await executeMove(activePlayer, roll);
        cyclePlayerTurn();
    }
}

async function executeMove(player, roll) {
    isMoving = true;
    rollHistory.push(roll);
    if (rollHistory.length > 2) {
        rollHistory.shift();
    }
    
    const startPos = player.pos;
    const targetPos = startPos + roll;
    const rollCost = 1 + (roll % 2);
    
    logToHistory(`${player.name} rolled a ${roll} (Move Cost: ${rollCost}, Time: ${timerSeconds}s): Cell ${startPos} ➔ Cell ${Math.min(targetPos, totalCells)}`);

    if (targetPos > totalCells) {
        logToHistory(`${player.name} bounced! Needs exact landing.`, `Stayed at ${startPos}`);
        isMoving = false;
        return;
    }
    
    // Step by step animate
    for (let step = startPos + 1; step <= targetPos; step++) {
        if (!gameRunning) {
            isMoving = false;
            return;
        }
        player.pos = step;
        updateTokensOnBoard();
        await new Promise(r => setTimeout(r, 200));
    }
    
    if (!gameRunning) {
        isMoving = false;
        return;
    }
    
    // Check snake or ladder
    const initialPos = player.pos;
    let eventType = "normal_move";
    if (initialPos in ladders) {
        player.pos = ladders[initialPos];
        player.ladderCount = (player.ladderCount || 0) + 1;
        updateTokensOnBoard();
        logToHistory(`🪜 Vertical Ladder! Climbed from Cell ${initialPos} ➔ Cell ${player.pos}.`, 'CLIMB');
        eventType = "ladder_hit";
        await new Promise(r => setTimeout(r, 400));
    } else if (initialPos in snakes) {
        player.pos = snakes[initialPos];
        player.snakeCount = (player.snakeCount || 0) + 1;
        if (initialPos === totalCells - 1) {
            player.finalSnakeCount = (player.finalSnakeCount || 0) + 1;
            logToHistory(`🐍 Boss Snake Bite! Slipped down from Cell ${initialPos} ➔ Cell ${player.pos} (Hit ${player.finalSnakeCount}/2).`, 'SLIP');
        } else {
            logToHistory(`🐍 Snake slither! Slipped down from Cell ${initialPos} ➔ Cell ${player.pos}.`, 'SLIP');
        }
        eventType = "snake_hit";
        updateTokensOnBoard();
        await new Promise(r => setTimeout(r, 400));
    } else {
        eventType = roll <= 3 ? "roll_low" : "roll_high";
    }
    hmmHistory.push(eventType);
    
    if (!gameRunning) {
        isMoving = false;
        return;
    }
    
    isMoving = false;
    totalMatchCost += rollCost;
    document.getElementById('totalMatchCost').innerText = totalMatchCost;
    
    gamePath.push(getCellCoordsStr(player.pos));
    updateWinProbabilities();
    updateConflictsDisplay();
    
    // Redirect to separate victory results page
    if (player.pos === totalCells) {
        gameRunning = false;
        stopTimer();
        
        // Package scores: score is current pos
        const scoresString = players.map(p => `${p.name}:${p.pos}`).join(',');
        
        // Redirect to result page
        setTimeout(() => {
            window.location.href = `/result?winner=${encodeURIComponent(player.name)}&scores=${encodeURIComponent(scoresString)}&path=${encodeURIComponent(gamePath.join('->'))}&timer=${encodeURIComponent(document.getElementById('gameTimer').innerText)}&algo=${encodeURIComponent(document.getElementById('searchAlgo').value)}&time_taken=${encodeURIComponent(document.getElementById('statTime').innerText + ' ms')}&total_cost=${totalMatchCost}`;
        }, 800);
    }
}

function cyclePlayerTurn() {
    if (!gameRunning) return;
    activePlayerIdx = (activePlayerIdx + 1) % players.length;
    nextTurn();
}

async function requestHint() {
    const activePlayer = players[activePlayerIdx];
    const algo = document.getElementById('searchAlgo').value;
    logToHistory(`Requesting hint for ${activePlayer.name} using ${algo}...`);
    
    document.querySelectorAll('.snakes-cell').forEach(c => {
        c.classList.remove('path-highlighted', 'explored-highlighted');
    });

    let solveAlgo = algo;
    const standardAlgos = ['BFS', 'DFS', 'UCS', 'ASTAR', 'GREEDY', 'HMM', 'BAYES_NET'];
    if (!standardAlgos.includes(algo)) {
        solveAlgo = 'BFS';
    }

    try {
        const response = await fetch('/api/snakes/solve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                grid_size: gridSize,
                seed: boardSeed,
                start: activePlayer.pos,
                algorithm: solveAlgo,
                history: hmmHistory
            })
        });
        const data = await response.json();
        
        updateStats(data);
        
        if (data.success && data.path.length > 0) {
            data.path.forEach(cellId => {
                const cell = document.getElementById(`cell-${cellId}`);
                if (cell) cell.classList.add('path-highlighted');
            });
            
            data.explored_states.forEach(cellId => {
                const cell = document.getElementById(`cell-${cellId}`);
                if (cell && !cell.classList.contains('path-highlighted')) {
                    cell.classList.add('explored-highlighted');
                }
            });
            
            logToHistory(`Hint resolved! Optimal Path: ${data.path.join(' ➔ ')} (Path Cost: ${data.cost || (data.path.length - 1)})`, `${algo}`);
        } else {
            logToHistory("No valid path available!");
        }
    } catch (err) {
        console.error("Hint error:", err);
    }
}

function updateStats(data) {
    document.getElementById('statNodes').innerText = data.nodes_expanded || 0;
    document.getElementById('statExplored').innerText = data.explored_states ? data.explored_states.length : 0;
    document.getElementById('statTime').innerText = (data.execution_time_ms || 0).toFixed(2);
    document.getElementById('statPath').innerText = data.path ? `${data.path.length - 1} (Cost: ${data.cost !== undefined ? data.cost : 'N/A'})` : '0';
}

function resetGame() {
    initGameBoard();
}
