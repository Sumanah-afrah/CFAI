// Scrabble Game Client-Side Engine

let boardSize = 15;
let boardState = []; // 2D array: size x size
let playerConfigs = [];
let players = [];
let activePlayerIdx = 0;
let gameRunning = false;
let selectedRackIndices = [];
let boardBlankCoords = [];
let pendingBlankTile = null;
let pendingBlankRackIndex = -1;
let aiTimeoutId = null;
let activeBag = [];

// Timer and Win Probabilities
let timerInterval = null;
let timerSeconds = 0;

// Path and cost tracking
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

// Fetch Bayes Win Probabilities and HMM next-step predictions from server
async function updateWinProbabilities() {
    if (!gameRunning) {
        document.getElementById('probabilityPanel').style.display = 'none';
        document.getElementById('hmmPanel').style.display = 'none';
        return;
    }
    document.getElementById('probabilityPanel').style.display = 'block';
    document.getElementById('hmmPanel').style.display = 'block';
    
    const playerScores = players.map(p => p.score);
    
    try {
        const response = await fetch('/api/scrabble/predict', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                scores: playerScores,
                active_player_idx: activePlayerIdx,
                history: hmmHistory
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


// Temporary placed tiles on current turn before confirm
let tempPlacedTiles = [];
let consecutiveSkips = 0; 

let dynamicWords = [];
const MAX_DYNAMIC_WORDS = 4;

const letterScores = {
    'A': 1, 'B': 3, 'C': 3, 'D': 2, 'E': 1, 'F': 4, 'G': 2, 'H': 4, 'I': 1,
    'J': 8, 'K': 5, 'L': 1, 'M': 3, 'N': 1, 'O': 1, 'P': 3, 'Q': 10, 'R': 1,
    'S': 1, 'T': 1, 'U': 1, 'V': 4, 'W': 4, 'X': 8, 'Y': 4, 'Z': 10, '_': 0,
    'a': 0, 'b': 0, 'c': 0, 'd': 0, 'e': 0, 'f': 0, 'g': 0, 'h': 0, 'i': 0,
    'j': 0, 'k': 0, 'l': 0, 'm': 0, 'n': 0, 'o': 0, 'p': 0, 'q': 0, 'r': 0,
    's': 0, 't': 0, 'u': 0, 'v': 0, 'w': 0, 'x': 0, 'y': 0, 'z': 0
};

const initialBag = [
    ...Array(9).fill('A'), ...Array(2).fill('B'), ...Array(2).fill('C'), ...Array(4).fill('D'),
    ...Array(12).fill('E'), ...Array(2).fill('F'), ...Array(3).fill('G'), ...Array(2).fill('H'),
    ...Array(9).fill('I'), ...Array(1).fill('J'), ...Array(1).fill('K'), ...Array(4).fill('L'),
    ...Array(2).fill('M'), ...Array(6).fill('N'), ...Array(8).fill('O'), ...Array(2).fill('P'),
    ...Array(1).fill('Q'), ...Array(6).fill('R'), ...Array(4).fill('S'), ...Array(6).fill('T'),
    ...Array(4).fill('U'), ...Array(2).fill('V'), ...Array(2).fill('W'), ...Array(1).fill('X'),
    ...Array(2).fill('Y'), ...Array(1).fill('Z'),
    ...Array(4).fill('_') // 4 blank tiles
];

document.addEventListener('DOMContentLoaded', () => {
    updatePlayerConfig();
    initScrabbleBoard();
    updateAlgorithmHeader();
});

function adjustPlayerCount(amount) {
    const input = document.getElementById('scrabblePlayersCount');
    let val = parseInt(input.value) || 2;
    val += amount;
    if (val < 1) val = 1;
    input.value = val;
    updatePlayerConfig();
}

function updateAlgorithmHeader() {
    const algo = document.getElementById('searchAlgo').value;
    const header = document.getElementById('algoHeaderTitle');
    if (header) {
        header.innerHTML = `<i class="fa-solid fa-font"></i> Scrabble (${algo})`;
    }
    updateConflictsDisplay();
}

function updateConflictsDisplay() {
    const algo = document.getElementById('searchAlgo').value;
    const panel = document.getElementById('conflictsPanel');
    if (!panel) return;
    if (algo === 'MIN_CONFLICTS') {
        panel.style.display = 'block';
        const activePlayer = players[activePlayerIdx];
        const conflicts = activePlayer ? activePlayer.rack.length : 0;
        document.getElementById('conflictsValue').innerText = conflicts;
    } else {
        panel.style.display = 'none';
    }
}

function updatePlayerConfig() {
    const count = Math.max(1, parseInt(document.getElementById('scrabblePlayersCount').value) || 2);
    const container = document.getElementById('playerConfigs');
    container.innerHTML = '';
    
    playerConfigs = [];
    for (let i = 0; i < count; i++) {
        const pId = i + 1;
        container.innerHTML += `
            <div class="player-config-card">
                <span class="player-label">
                    <span class="player-dot" style="background: ${getThemeColor(pId)}"></span>
                    Player ${pId}
                </span>
                <div class="player-type-toggle">
                    <button class="toggle-btn active" id="toggle-${i}-human" onclick="setPlayerType(${i}, 'human')">Human</button>
                    <button class="toggle-btn" id="toggle-${i}-ai" onclick="setPlayerType(${i}, 'ai')">AI</button>
                </div>
            </div>
        `;
        playerConfigs.push({
            id: pId,
            type: 'human'
        });
    }
}

function getThemeColor(pId) {
    const colors = ['hsl(355, 75%, 55%)', 'hsl(38, 95%, 55%)', 'hsl(150, 80%, 45%)', 'hsl(210, 100%, 55%)'];
    return colors[(pId - 1) % colors.length];
}

function setPlayerType(idx, type) {
    playerConfigs[idx].type = type;
    document.getElementById(`toggle-${idx}-human`).classList.toggle('active', type === 'human');
    document.getElementById(`toggle-${idx}-ai`).classList.toggle('active', type === 'ai');
}

function initScrabbleBoard() {
    boardSize = parseInt(document.getElementById('boardSize').value) || 15;
    if (boardSize < 3) boardSize = 3;
    if (boardSize > 15) boardSize = 15;
    
    gameRunning = false;
    stopTimer();
    document.getElementById('gameTimer').innerText = '00:00';
    document.getElementById('totalMatchCost').innerText = '0';
    totalMatchCost = 0;
    gamePath = [];
    hmmHistory = [];
    updateConflictsDisplay();
    document.getElementById('probabilityPanel').style.display = 'none';
    selectedRackIndices = [];
    boardBlankCoords = [];
    pendingBlankTile = null;
    tempPlacedTiles = [];
    dynamicWords = [];
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    
    document.getElementById('btnStart').disabled = false;
    document.getElementById('btnStop').disabled = true;
    document.getElementById('btnHint').disabled = true;
    document.getElementById('turnDisplay').style.display = 'none';
    
    document.getElementById('btnConfirmPlacement').disabled = true;
    document.getElementById('btnCancelPlacement').disabled = true;
    document.getElementById('btnSwap').disabled = true;
    document.getElementById('btnSkip').disabled = true;
    
    boardState = Array(boardSize).fill(null).map(() => Array(boardSize).fill(''));
    
    // Seed blank tile in middle sometimes (30% probability)
    const center = Math.floor(boardSize / 2);
    if (Math.random() < 0.3) {
        const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        const randLetter = letters[Math.floor(Math.random() * letters.length)];
        boardState[center][center] = randLetter;
        boardBlankCoords.push([center, center]);
        setTimeout(() => {
            logToHistory(`Bonus: Seeded blank tile representing '${randLetter}' in the center cell!`, 'BONUS');
        }, 100);
    }
    
    // Reset visual timelines & inventories
    activityTimeline = [];
    renderTimeline();
    updateTileBagInventory();
    
    renderBoard();
    updateVDCInfo();
    
    logToHistory("Scrabble board initialized. Click start to play.");
    document.getElementById('suggestionLog').innerHTML = `<div style="text-align:center; padding: 20px 0;">No active suggestions.</div>`;
}

function renderBoard() {
    const board = document.getElementById('scrabbleBoard');
    board.innerHTML = '';
    board.style.gridTemplateColumns = `repeat(${boardSize}, 1fr)`;
    board.style.gridTemplateRows = `repeat(${boardSize}, 1fr)`;
    
    const bonuses = generateBonuses(boardSize);
    
    for (let r = 0; r < boardSize; r++) {
        for (let c = 0; c < boardSize; c++) {
            const cellDiv = document.createElement('div');
            const multiplier = bonuses[r][c];
            
            let mClass = 'cell-normal';
            let label = '';
            if (multiplier === '★') { mClass = 'cell-star'; label = '<i class="fa-solid fa-star"></i>'; }
            else if (multiplier === 'DL') { mClass = 'cell-DL'; label = 'DL'; }
            else if (multiplier === 'TL') { mClass = 'cell-TL'; label = 'TL'; }
            else if (multiplier === 'DW') { mClass = 'cell-DW'; label = 'DW'; }
            else if (multiplier === 'TW') { mClass = 'cell-TW'; label = 'TW'; }
            
            cellDiv.className = `scrabble-cell ${mClass}`;
            cellDiv.id = `sc-${r}-${c}`;
            cellDiv.innerHTML = label;
            
            cellDiv.addEventListener('click', () => handleBoardCellClick(r, c));
            board.appendChild(cellDiv);
        }
    }
    
    updatePlacedLetters();
    drawTemporaryLetters();
}

function generateBonuses(size) {
    const grid = Array(size).fill(null).map(() => Array(size).fill(''));
    const center = Math.floor(size / 2);
    
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (r === center && c === center) {
                grid[r][c] = '★';
                continue;
            }
            if ((r === 0 || r === size-1) && (c === 0 || c === size-1)) {
                grid[r][c] = 'TW';
            } else if ((r === 0 || r === size-1) && c === center) {
                grid[r][c] = 'DW';
            } else if ((r === center && c === 0) || (r === center && c === size-1)) {
                grid[r][c] = 'DW';
            } else if (r === c || r === (size - 1 - c)) {
                if (r === 1 || r === size-2) grid[r][c] = 'DW';
                else if (r === 2 || r === size-3) grid[r][c] = 'TL';
                else if (r === 3 || r === size-4) grid[r][c] = 'DL';
            } else if (r % 4 === 0 && c % 4 === 0) {
                grid[r][c] = 'TL';
            } else if ((r + c) % 5 === 0) {
                grid[r][c] = 'DL';
            }
        }
    }
    return grid;
}

function updatePlacedLetters() {
    for (let r = 0; r < boardSize; r++) {
        for (let c = 0; c < boardSize; c++) {
            const char = boardState[r][c];
            if (char) {
                const cell = document.getElementById(`sc-${r}-${c}`);
                if (cell) {
                    const isBlank = boardBlankCoords.some(coord => coord[0] === r && coord[1] === c);
                    const score = isBlank ? 0 : (letterScores[char] || 1);
                    cell.innerHTML = `
                        <div class="scrabble-tile ${isBlank ? 'blank-tile' : ''}" 
                             title="${isBlank ? `Blank tile representing: ${char.toUpperCase()}` : ''}"
                             style="${isBlank ? 'border: 2px dashed #f59e0b; background: radial-gradient(circle at 30% 30%, #fef3c7 0%, #d97706 100%);' : ''}">
                            ${char.toUpperCase()}
                            <span class="tile-score">${score}</span>
                        </div>
                    `;
                }
            }
        }
    }
}

function drawTemporaryLetters() {
    tempPlacedTiles.forEach(t => {
        const cell = document.getElementById(`sc-${t.row}-${t.col}`);
        if (cell) {
            const score = t.isBlank ? 0 : letterScores[t.char];
            cell.innerHTML = `
                <div class="scrabble-tile" 
                     title="${t.isBlank ? `Blank tile representing: ${t.char.toUpperCase()}` : ''}"
                     style="background: radial-gradient(circle at 30% 30%, #fcdca4 0%, #e2ab75 100%); border: 2px ${t.isBlank ? 'dashed' : 'solid'} gold; box-shadow: 0 0 12px rgba(255,215,0,0.5);">
                    ${t.char.toUpperCase()}
                    <span class="tile-score" style="color: #4d230e;">${score}</span>
                </div>
            `;
        }
    });
}

function startGame() {
    gameRunning = true;
    selectedRackIndices = [];
    boardBlankCoords = [];
    pendingBlankTile = null;
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    document.getElementById('btnStart').disabled = true;
    document.getElementById('btnStop').disabled = false;
    document.getElementById('btnHint').disabled = false;
    document.getElementById('turnDisplay').style.display = 'block';
    
    activeBag = [...initialBag];
    shuffle(activeBag);
    
    players = [];
    playerConfigs.forEach((p, i) => {
        players.push({
            id: p.id,
            name: `Player ${p.id}`,
            color: getThemeColor(p.id),
            type: p.type,
            score: 0,
            rack: drawTiles(7)
        });
    });
    
    activePlayerIdx = 0;
    tempPlacedTiles = [];
    consecutiveSkips = 0;
    
    totalMatchCost = 0;
    gamePath = [];
    document.getElementById('totalMatchCost').innerText = '0';
    updateConflictsDisplay();
    
    startTimer();
    updateWinProbabilities();
    
    logToHistory("Match Started! Letters drawn.");
    updateScoreboard();
    
    nextTurn();
}

function stopGame() {
    gameRunning = false;
    if (aiTimeoutId) {
        clearTimeout(aiTimeoutId);
        aiTimeoutId = null;
    }
    selectedRackIndices = [];
    
    stopTimer();
    
    document.getElementById('btnStart').disabled = false;
    document.getElementById('btnStop').disabled = true;
    document.getElementById('btnHint').disabled = true;
    document.getElementById('turnDisplay').style.display = 'none';
    
    document.getElementById('btnConfirmPlacement').disabled = true;
    document.getElementById('btnCancelPlacement').disabled = true;
    document.getElementById('btnSwap').disabled = true;
    document.getElementById('btnSkip').disabled = true;
    
    logToHistory("Match stopped by user.");
}

function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
}

function drawTiles(count) {
    const tiles = [];
    if (count <= 0) return tiles;

    // Draw from bag first (Real Scrabble rules)
    for (let i = 0; i < count; i++) {
        if (activeBag.length > 0) {
            tiles.push(activeBag.pop());
        }
    }
    
    // Fallback: draw from board letters if bag is completely empty
    if (tiles.length < count) {
        const boardLetters = getPlacedLettersOnBoard();
        if (boardLetters.length > 0) {
            const remainingNeeded = count - tiles.length;
            for (let i = 0; i < remainingNeeded; i++) {
                const randomIdx = Math.floor(Math.random() * boardLetters.length);
                tiles.push(boardLetters[randomIdx]);
            }
        }
    }
    
    document.getElementById('bagCount').innerText = activeBag.length;
    updateTileBagInventory();
    return tiles;
}

function updateScoreboard() {
    const sb = document.getElementById('scoreboard');
    sb.innerHTML = '';
    
    players.forEach(p => {
        sb.innerHTML += `
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 0; font-size: 13px;">
                <span style="font-weight: 600; color: ${p.color}">${p.name} (${p.type.toUpperCase()})</span>
                <span style="font-weight: 800; font-family: 'Outfit', sans-serif;">${p.score} pts</span>
            </div>
        `;
    });
}

function nextTurn() {
    if (!gameRunning) return;
    
    const activePlayer = players[activePlayerIdx];
    document.getElementById('activePlayerName').innerText = activePlayer.name;
    document.getElementById('activePlayerName').style.color = activePlayer.color;
    
    // Fill rack up to exactly 7
    const needed = 7 - activePlayer.rack.length;
    if (needed > 0) {
        activePlayer.rack.push(...drawTiles(needed));
    }
    
    selectedRackIndices = [];
    renderMultiRacks();
    
    tempPlacedTiles = [];
    document.getElementById('btnConfirmPlacement').disabled = true;
    document.getElementById('btnCancelPlacement').disabled = true;

    if (activePlayer.type === 'human') {
        document.getElementById('btnSkip').disabled = false;
        document.getElementById('btnSwap').disabled = false; // Always enabled for human!
    } else {
        document.getElementById('btnSkip').disabled = true;
        document.getElementById('btnSwap').disabled = true;
        logToHistory(`${activePlayer.name} AI thinking...`);
        if (aiTimeoutId) clearTimeout(aiTimeoutId);
        aiTimeoutId = setTimeout(runAiTurn, 1500);
    }
}

// Display BOTH players' (or all active players') racks on the screen stably
function renderMultiRacks() {
    const container = document.getElementById('multiPlayerRacks');
    container.innerHTML = '';
    
    players.forEach((p, pIdx) => {
        const isActive = (pIdx === activePlayerIdx);
        const row = document.createElement('div');
        row.className = `player-rack-row ${isActive ? 'active-rack-row' : ''}`;
        
        row.innerHTML = `
            <div class="rack-title-badge" style="color: ${p.color}">
                ${p.name} ${isActive ? '⚡' : ''}
            </div>
            <div class="scrabble-rack" id="rack-${p.id}" style="padding: 5px; min-height: 50px; background: none; border: none; flex: 1;">
                <!-- Tiles -->
            </div>
        `;
        
        const rackDiv = row.querySelector(`#rack-${p.id}`);
        
        p.rack.forEach((char, rIdx) => {
            const tile = document.createElement('div');
            const isSelected = selectedRackIndices.includes(rIdx);
            tile.className = `rack-tile ${isActive && isSelected ? 'selected' : ''}`;
            tile.style.width = '36px';
            tile.style.height = '36px';
            tile.style.fontSize = '14px';
            
            const isBlank = (char === '_') || (char >= 'a' && char <= 'z');
            const score = isBlank ? 0 : (letterScores[char] || 1);
            const displayText = (char === '_') ? '&nbsp;' : char.toUpperCase();
            
            tile.innerHTML = `
                ${displayText}
                <span class="tile-score" style="font-size: 6px; bottom: 1px; right: 1px;">${score}</span>
            `;
            
            if (isBlank) {
                tile.style.border = '2px dashed hsl(var(--theme-scrabble))';
                tile.style.background = 'radial-gradient(circle at 30% 30%, #fef3c7 0%, #b45309 100%)';
                if (char !== '_') {
                    tile.title = `Blank tile representing: ${char.toUpperCase()}`;
                }
            }
            
            // Add click listeners to active player's rack
            if (isActive && p.type === 'human') {
                tile.addEventListener('click', () => {
                    if (char === '_') {
                        pendingBlankRackIndex = rIdx;
                        showBlankTileLetterSelector();
                        return;
                    }
                    
                    const idx = selectedRackIndices.indexOf(rIdx);
                    if (idx !== -1) {
                        selectedRackIndices.splice(idx, 1);
                    } else {
                        selectedRackIndices.push(rIdx);
                        if (char >= 'a' && char <= 'z') {
                            showToast(`Selected Blank Tile representing: ${char.toUpperCase()}`);
                        }
                    }
                    renderMultiRacks();
                });
            }
            rackDiv.appendChild(tile);
        });
        
        container.appendChild(row);
    });
}

function handleBoardCellClick(r, c) {
    if (!gameRunning || selectedRackIndices.length === 0) return;
    
    const activePlayer = players[activePlayerIdx];
    if (activePlayer.type === 'ai') return;
    
    // Check if cell already permanently occupied or temporarily occupied
    if (boardState[r][c] !== '' || tempPlacedTiles.some(t => t.row === r && t.col === c)) {
        return;
    }
    
    // Place the first selected tile from rack
    const selIndex = selectedRackIndices[0];
    const char = activePlayer.rack[selIndex];
    
    const isBlank = (char >= 'a' && char <= 'z');
    
    // Move tile to temporary placed list
    tempPlacedTiles.push({
        char: char,
        row: r,
        col: c,
        rackIndex: selIndex,
        isBlank: isBlank
    });
    
    // Remove from player's active rack visually
    activePlayer.rack.splice(selIndex, 1);
    
    // Reset selection
    selectedRackIndices = [];
    
    // Redraw rack & board
    renderMultiRacks();
    renderBoard();
    
    document.getElementById('btnConfirmPlacement').disabled = false;
    document.getElementById('btnCancelPlacement').disabled = false;
}

function cancelActivePlacement() {
    if (!gameRunning) return;
    const activePlayer = players[activePlayerIdx];
    
    // Restore letters to rack
    tempPlacedTiles.forEach(t => {
        if (t.isBlank) {
            activePlayer.rack.push('_');
        } else {
            activePlayer.rack.push(t.char);
        }
    });
    
    tempPlacedTiles = [];
    selectedRackIndices = [];
    
    renderMultiRacks();
    renderBoard();
    
    document.getElementById('btnConfirmPlacement').disabled = true;
    document.getElementById('btnCancelPlacement').disabled = true;
}

// Skip Turn action
function skipTurn() {
    if (!gameRunning) return;
    const activePlayer = players[activePlayerIdx];
    
    // Return temp letters to rack first
    if (tempPlacedTiles.length > 0) {
        cancelActivePlacement();
    }
    
    logToHistory(`${activePlayer.name} skipped their turn.`);
    consecutiveSkips++;
    hmmHistory.push("play_skip");
    cycleTurn();
}

// Swap selected tile action
function swapSelectedTiles() {
    if (!gameRunning) return;
    
    const activePlayer = players[activePlayerIdx];
    
    if (tempPlacedTiles.length > 0) {
        cancelActivePlacement();
    }
    
    if (selectedRackIndices.length > 0) {
        // Sort indices descending to splice safely without shifting indices
        selectedRackIndices.sort((a, b) => b - a);
        
        const swappedChars = [];
        selectedRackIndices.forEach(idx => {
            swappedChars.push(activePlayer.rack[idx]);
            activePlayer.rack.splice(idx, 1);
        });
        
        // Return swapped tiles to bag and shuffle
        activeBag.push(...swappedChars);
        shuffle(activeBag);
        
        // Draw the exact number of replacement tiles
        const newTiles = drawTiles(swappedChars.length);
        activePlayer.rack.push(...newTiles);
        
        logToHistory(`${activePlayer.name} swapped ${swappedChars.length} letters.`);
    } else {
        // Swap entire rack!
        const tilesToSwap = [...activePlayer.rack];
        activePlayer.rack = [];
        
        activeBag.push(...tilesToSwap);
        shuffle(activeBag);
        
        activePlayer.rack = drawTiles(7);
        logToHistory(`${activePlayer.name} swapped their entire rack.`);
    }
    
    selectedRackIndices = [];
    renderMultiRacks();
    consecutiveSkips++;
    hmmHistory.push("play_swap");
    cycleTurn();
}

async function confirmActivePlacement() {
    if (!gameRunning || tempPlacedTiles.length === 0) return;
    
    const activePlayer = players[activePlayerIdx];
    
    // Analyze temp placed tiles coordinate alignment
    tempPlacedTiles.sort((a, b) => a.row - b.row || a.col - b.col);
    
    let direction = 'H';
    let startR = tempPlacedTiles[0].row;
    let startC = tempPlacedTiles[0].col;
    
    const sameRow = tempPlacedTiles.every(t => t.row === tempPlacedTiles[0].row);
    const sameCol = tempPlacedTiles.every(t => t.col === tempPlacedTiles[0].col);
    
    if (sameRow) {
        direction = 'H';
    } else if (sameCol) {
        direction = 'V';
    } else {
        logToHistory("Placement Error: Letters must align horizontally or vertically!", "BLOCKED");
        return;
    }

    // Check for empty cell gaps between placed tiles
    let hasGap = false;
    if (tempPlacedTiles.length > 1) {
        if (direction === 'H') {
            const minC = tempPlacedTiles[0].col;
            const maxC = tempPlacedTiles[tempPlacedTiles.length - 1].col;
            for (let c = minC; c <= maxC; c++) {
                const hasBoard = boardState[startR][c] !== '';
                const hasTemp = tempPlacedTiles.some(t => t.row === startR && t.col === c);
                if (!hasBoard && !hasTemp) {
                    hasGap = true;
                    break;
                }
            }
        } else {
            const minR = tempPlacedTiles[0].row;
            const maxR = tempPlacedTiles[tempPlacedTiles.length - 1].row;
            for (let r = minR; r <= maxR; r++) {
                const hasBoard = boardState[r][startC] !== '';
                const hasTemp = tempPlacedTiles.some(t => t.row === r && t.col === startC);
                if (!hasBoard && !hasTemp) {
                    hasGap = true;
                    break;
                }
            }
        }
    }
    if (hasGap) {
        logToHistory("Placement Error: Placed tiles must form a continuous line (no empty gaps in between)!", "BLOCKED");
        showToast("Placement Error: Placed tiles must form a continuous line (no empty gaps)!");
        return;
    }
    
    // Build continuous word combining with existing board letters
    let word = "";
    if (direction === 'H') {
        let minC = startC;
        while (minC > 0 && (boardState[startR][minC-1] !== '' || tempPlacedTiles.some(t => t.row === startR && t.col === minC-1))) {
            minC--;
        }
        startC = minC;
        
        let currC = startC;
        while (true) {
            const boardChar = boardState[startR][currC];
            const tempTile = tempPlacedTiles.find(t => t.row === startR && t.col === currC);
            if (boardChar !== '') {
                word += boardChar;
            } else if (tempTile) {
                word += tempTile.char;
            } else {
                break;
            }
            currC++;
            if (currC >= boardSize) break;
        }
    } else {
        let minR = startR;
        while (minR > 0 && (boardState[minR-1][startC] !== '' || tempPlacedTiles.some(t => t.row === minR-1 && t.col === startC))) {
            minR--;
        }
        startR = minR;
        
        let currR = startR;
        while (true) {
            const boardChar = boardState[currR][startC];
            const tempTile = tempPlacedTiles.find(t => t.row === currR && t.col === startC);
            if (boardChar !== '') {
                word += boardChar;
            } else if (tempTile) {
                word += tempTile.char;
            } else {
                break;
            }
            currR++;
            if (currR >= boardSize) break;
        }
    }
    
    const reconstructedRack = [...activePlayer.rack, ...tempPlacedTiles.map(t => t.char)];
    
    try {
        const response = await fetch('/api/scrabble/validate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                size: boardSize,
                board: boardState,
                word: word,
                row: startR,
                col: startC,
                direction: direction,
                rack: reconstructedRack,
                dynamic_words: dynamicWords,
                blank_coords: [...boardBlankCoords, ...tempPlacedTiles.filter(t => t.isBlank).map(t => [t.row, t.col])]
            })
        });
        const data = await response.json();
        
        if (data.is_valid) {
            // Commit permanent placement
            for (let i = 0; i < word.length; i++) {
                const currR = startR + (direction === 'V' ? i : 0);
                const currC = startC + (direction === 'V' ? 0 : i);
                boardState[currR][currC] = word[i].toUpperCase();
                
                const tempTile = tempPlacedTiles.find(t => t.row === currR && t.col === currC);
                if (tempTile && tempTile.isBlank) {
                    boardBlankCoords.push([currR, currC]);
                }
            }
            
            activePlayer.score += data.score;
            const endR = startR + (direction === 'V' ? word.length - 1 : 0);
            const endC = startC + (direction === 'V' ? 0 : word.length - 1);
            logToHistory(`${activePlayer.name} placed '${word}' from R${startR}C${startC} ➔ R${endR}C${endC} (Score Cost: ${data.score}, Time: ${timerSeconds}s)!`, `+${data.score} pts`);
            addTurnToHistory(activePlayer.name, word, data.score);
            
            for (let i = 0; i < word.length; i++) {
                const currR = startR + (direction === 'V' ? i : 0);
                const currC = startC + (direction === 'V' ? 0 : i);
                gamePath.push(`(${currR},${currC})`);
            }
            totalMatchCost += data.score;
            document.getElementById('totalMatchCost').innerText = totalMatchCost;
            updateConflictsDisplay();
            
            tempPlacedTiles = [];
            consecutiveSkips = 0;
            
            updateScoreboard();
            renderBoard();
            
            const eventType = word.length >= 5 ? "play_long" : "play_short";
            hmmHistory.push(eventType);
            
            updateWinProbabilities();
            cycleTurn();
        } else {
            logToHistory(`Invalid placement: ${data.reason}`, 'BLOCKED');
        }
    } catch (err) {
        console.error("Confirmation error:", err);
    }
}

async function runAiTurn() {
    if (!gameRunning) return;
    
    const activePlayer = players[activePlayerIdx];
    const algo = document.getElementById('searchAlgo').value;
    
    try {
        const response = await fetch('/api/scrabble/suggest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                size: boardSize,
                board: boardState,
                rack: activePlayer.rack,
                dynamic_words: dynamicWords,
                blank_coords: boardBlankCoords,
                algorithm: algo,
                history: hmmHistory
            })
        });
        const data = await response.json();
        
        updateStats(data);
        
        if (data.suggestions && data.suggestions.length > 0) {
            const best = data.suggestions[0];
            
            for (let i = 0; i < best.word.length; i++) {
                const currR = best.row + (best.direction === 'V' ? i : 0);
                const currC = best.col + (best.direction === 'V' ? 0 : i);
                boardState[currR][currC] = best.word[i].toUpperCase();
            }
            
            best.fresh.forEach(idx => {
                const char = best.word[idx];
                const currR = best.row + (best.direction === 'V' ? idx : 0);
                const currC = best.col + (best.direction === 'V' ? 0 : idx);
                
                let rIdx = activePlayer.rack.indexOf(char);
                if (rIdx !== -1) {
                    activePlayer.rack.splice(rIdx, 1);
                } else {
                    let blankIdx = activePlayer.rack.indexOf(char.toLowerCase());
                    if (blankIdx === -1) {
                        blankIdx = activePlayer.rack.indexOf('_');
                    }
                    if (blankIdx !== -1) {
                        activePlayer.rack.splice(blankIdx, 1);
                        boardBlankCoords.push([currR, currC]);
                    }
                }
            });
            
            activePlayer.score += best.score;
            const endR = best.row + (best.direction === 'V' ? best.word.length - 1 : 0);
            const endC = best.col + (best.direction === 'V' ? 0 : best.word.length - 1);
            logToHistory(`${activePlayer.name} AI placed '${best.word}' from R${best.row}C${best.col} ➔ R${endR}C${endC} using ${algo} (Score Cost: ${best.score}, Search Time: ${data.execution_time_ms.toFixed(2)}ms, Game Time: ${timerSeconds}s).`, `+${best.score} pts`);
            addTurnToHistory(activePlayer.name, best.word, best.score);
            
            for (let i = 0; i < best.word.length; i++) {
                const currR = best.row + (best.direction === 'V' ? i : 0);
                const currC = best.col + (best.direction === 'V' ? 0 : i);
                gamePath.push(`(${currR},${currC})`);
            }
            totalMatchCost += best.score;
            document.getElementById('totalMatchCost').innerText = totalMatchCost;
            updateConflictsDisplay();
            
            updateScoreboard();
            renderBoard();
            consecutiveSkips = 0;
            const eventType = best.word.length >= 5 ? "play_long" : "play_short";
            hmmHistory.push(eventType);
            updateWinProbabilities();
            cycleTurn();
        } else {
            logToHistory(`${activePlayer.name} AI passes turn.`, 'PASS');
            consecutiveSkips++;
            hmmHistory.push("play_skip");
            cycleTurn();
        }
    } catch (err) {
        console.error("AI turn error:", err);
        cycleTurn();
    }
}

function checkBoardFilled() {
    for (let r = 0; r < boardSize; r++) {
        for (let c = 0; c < boardSize; c++) {
            if (boardState[r][c] === '') return false;
        }
    }
    return true;
}

function cycleTurn() {
    if (!gameRunning) return;
    
    const isSkipsMaxed = (consecutiveSkips >= players.length);
    const isBagAndRackEmpty = (activeBag.length === 0 && players.some(p => p.rack.length === 0));
    
    if (checkBoardFilled() || isBagAndRackEmpty || isSkipsMaxed) {
        gameRunning = false;
        stopTimer();
        
        let winner = players[0];
        players.forEach(p => {
            if (p.score > winner.score) winner = p;
        });
        
        const scoresString = players.map(p => `${p.name}:${p.score}`).join(',');
        
        let endReason = "Board filled completely.";
        if (isBagAndRackEmpty) endReason = "Tile bag empty and rack cleared.";
        else if (isSkipsMaxed) endReason = "No playable moves left (consecutive passes).";
        
        logToHistory(`Game Over! ${endReason}`, 'FINISH');
        
        setTimeout(() => {
            const timeVal = document.getElementById('statTime') ? document.getElementById('statTime').innerText + ' ms' : '0.00 ms';
            window.location.href = `/result?winner=${encodeURIComponent(winner.name)}&scores=${encodeURIComponent(scoresString)}&path=${encodeURIComponent(gamePath.join('->'))}&timer=${encodeURIComponent(document.getElementById('gameTimer').innerText)}&algo=${encodeURIComponent(document.getElementById('searchAlgo').value)}&time_taken=${encodeURIComponent(timeVal)}&total_cost=${totalMatchCost}`;
        }, 1200);
        return;
    }
    
    activePlayerIdx = (activePlayerIdx + 1) % players.length;
    updateConflictsDisplay();
    updateWinProbabilities();
    nextTurn();
}

async function requestHint() {
    if (!gameRunning) return;
    
    const activePlayer = players[activePlayerIdx];
    logToHistory("AI suggestions requested...");
    
    const suggLog = document.getElementById('suggestionLog');
    suggLog.innerHTML = '<div style="text-align: center; padding: 20px 0;">Solving...</div>';

    const algo = document.getElementById('searchAlgo').value;
    try {
        const response = await fetch('/api/scrabble/suggest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                size: boardSize,
                board: boardState,
                rack: activePlayer.rack,
                dynamic_words: dynamicWords,
                blank_coords: boardBlankCoords,
                algorithm: algo,
                history: hmmHistory
            })
        });
        const data = await response.json();
        
        updateStats(data);
        updateVDCInfo(data);
        
        suggLog.innerHTML = '';
        
        if (data.suggestions && data.suggestions.length > 0) {
            data.suggestions.forEach((sug, i) => {
                const item = document.createElement('div');
                item.className = 'log-item';
                item.style.cursor = 'pointer';
                item.innerHTML = `
                    <span>#${i+1} <strong>${sug.word}</strong> (R${sug.row}C${sug.col} ${sug.direction})</span>
                    <span style="color: hsl(var(--active-theme-alt)); font-weight: 700;">+${sug.score} pts</span>
                `;
                
                item.addEventListener('mouseenter', () => previewWord(sug.word, sug.row, sug.col, sug.direction));
                item.addEventListener('mouseleave', () => clearPreview());
                item.addEventListener('click', () => applySuggestion(sug));
                
                suggLog.appendChild(item);
            });
            logToHistory("AI suggestions successfully loaded! Hover to preview, Click to apply.");
        } else {
            suggLog.innerHTML = '<div style="text-align: center; padding: 20px 0; color: hsl(var(--text-secondary));">No suggestions found.</div>';
        }
    } catch (err) {
        console.error("Hint failed:", err);
    }
}

function previewWord(word, r, c, direction) {
    for (let i = 0; i < word.length; i++) {
        const currR = r + (direction === 'V' ? i : 0);
        const currC = c + (direction === 'V' ? 0 : i);
        const cell = document.getElementById(`sc-${currR}-${currC}`);
        if (cell && cell.innerHTML === '') {
            cell.style.background = 'rgba(239, 68, 68, 0.4)';
            cell.innerHTML = `<span style="font-size:14px; font-weight:800; color:white;">${word[i]}</span>`;
        }
    }
}

function clearPreview() {
    renderBoard();
}

function applySuggestion(sug) {
    const activePlayer = players[activePlayerIdx];
    
    // Commit permanently
    for (let i = 0; i < sug.word.length; i++) {
        const currR = sug.row + (sug.direction === 'V' ? i : 0);
        const currC = sug.col + (sug.direction === 'V' ? 0 : i);
        boardState[currR][currC] = sug.word[i].toUpperCase();
        gamePath.push(`(${currR},${currC})`);
    }
    
    // Remove from rack
    sug.fresh.forEach(idx => {
        const char = sug.word[idx];
        const currR = sug.row + (sug.direction === 'V' ? idx : 0);
        const currC = sug.col + (sug.direction === 'V' ? 0 : idx);
        
        let rIdx = activePlayer.rack.indexOf(char);
        if (rIdx !== -1) {
            activePlayer.rack.splice(rIdx, 1);
        } else {
            let blankIdx = activePlayer.rack.indexOf(char.toLowerCase());
            if (blankIdx === -1) {
                blankIdx = activePlayer.rack.indexOf('_');
            }
            if (blankIdx !== -1) {
                activePlayer.rack.splice(blankIdx, 1);
                boardBlankCoords.push([currR, currC]);
            }
        }
    });
    
    activePlayer.score += sug.score;
    totalMatchCost += sug.score;
    document.getElementById('totalMatchCost').innerText = totalMatchCost;
    updateConflictsDisplay();
    
    const endR = sug.row + (sug.direction === 'V' ? sug.word.length - 1 : 0);
    const endC = sug.col + (sug.direction === 'V' ? 0 : sug.word.length - 1);
    logToHistory(`${activePlayer.name} applied suggestion: '${sug.word}' from R${sug.row}C${sug.col} ➔ R${endR}C${endC} (Score Cost: ${sug.score}, Time: ${timerSeconds}s)!`, `+${sug.score}`);
    addTurnToHistory(activePlayer.name, sug.word, sug.score);
    
    updateScoreboard();
    renderBoard();
    consecutiveSkips = 0;
    updateWinProbabilities();
    cycleTurn();
}

function updateStats(data) {
    document.getElementById('statNodes').innerText = data.nodes_expanded || 0;
    document.getElementById('statExplored').innerText = data.explored_states_count || 0;
    document.getElementById('statTime').innerText = (data.execution_time_ms || 0).toFixed(2);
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
        fillList('vdcDomains', data.domains);
        fillList('vdcConstraints', data.constraints);
    }
}

function resetGame() {
    initScrabbleBoard();
}

// Timeline events and visual rendering engines
let activityTimeline = [];

function logToHistory(text, extra = '') {
    // Push simple text activity log to timeline
    activityTimeline.push({
        type: 'log',
        text: text,
        extra: extra,
        timestamp: new Date()
    });
    renderTimeline();
}

function addTurnToHistory(playerName, word, score) {
    // Push visual turn event with tile graphics to timeline
    activityTimeline.push({
        type: 'turn',
        player: playerName,
        word: word.toUpperCase(),
        score: score,
        timestamp: new Date()
    });
    renderTimeline();
}

function renderTimeline() {
    const container = document.getElementById('turnHistoryLog');
    if (!container) return;
    
    if (activityTimeline.length === 0) {
        container.innerHTML = `<div style="color: hsl(var(--text-secondary)); font-size: 13px; text-align: center; padding: 20px 0;">No activity yet.</div>`;
        return;
    }
    
    container.innerHTML = '';
    
    // Render in reverse chronological order (newest activity at top)
    for (let i = activityTimeline.length - 1; i >= 0; i--) {
        const item = activityTimeline[i];
        
        if (item.type === 'log') {
            const logDiv = document.createElement('div');
            logDiv.className = 'log-item';
            logDiv.style.fontSize = '12px';
            logDiv.style.opacity = '0.85';
            logDiv.style.padding = '6px 10px';
            logDiv.style.borderLeft = '3px solid var(--active-theme)';
            logDiv.style.background = 'rgba(255, 255, 255, 0.01)';
            logDiv.style.borderRadius = '4px';
            logDiv.style.display = 'flex';
            logDiv.style.justifyContent = 'space-between';
            logDiv.style.margin = '2px 0';
            
            logDiv.innerHTML = `
                <span>${item.text}</span>
                <span style="color: var(--active-theme-alt); font-weight: 700;">${item.extra}</span>
            `;
            container.appendChild(logDiv);
        } else if (item.type === 'turn') {
            const card = document.createElement('div');
            card.className = 'turn-history-card';
            card.style.margin = '4px 0';
            
            let tilesHtml = `<div class="turn-history-tiles">`;
            for (let char of item.word) {
                const score = letterScores[char] || 1;
                tilesHtml += `
                    <div class="mini-scrabble-tile">
                        ${char}
                        <span class="mini-tile-score">${score}</span>
                    </div>
                `;
            }
            tilesHtml += `</div>`;
            
            const timeStr = item.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const dateStr = item.timestamp.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
            
            card.innerHTML = `
                <div class="turn-history-header">
                    <span><strong>${item.player}</strong> · Turn #${i + 1}</span>
                    <span style="color: var(--active-theme-alt); font-weight: bold;">${item.word.length} Word · ${item.score} Pts</span>
                </div>
                ${tilesHtml}
                <div style="font-size: 8px; color: rgba(255,255,255,0.3); text-align: right; margin-top: -4px;">
                    ${dateStr} at ${timeStr}
                </div>
            `;
            container.appendChild(card);
        }
    }
}

function updateTileBagInventory() {
    const contentsDiv = document.getElementById('tileBagContents');
    if (!contentsDiv) return;
    
    if (!gameRunning || activeBag.length === 0) {
        if (activeBag.length === 0 && gameRunning) {
            contentsDiv.innerHTML = `<div style="font-size: 13px; text-align: center; color: #f87171; font-weight: bold;">Tile bag is empty!</div>`;
        } else {
            contentsDiv.innerHTML = `<div style="font-size: 13px; text-align: center; color: hsl(var(--text-secondary));">Game not started.</div>`;
        }
        return;
    }
    
    // Count vowels & consonants
    const vowelsList = ['A', 'E', 'I', 'O', 'U'];
    let vowelsCount = 0;
    let consonantsCount = 0;
    
    // Count individual frequencies
    const freq = {};
    // Initialize all A-Z to 0
    for (let i = 65; i <= 90; i++) {
        freq[String.fromCharCode(i)] = 0;
    }
    freq['_'] = 0; // Add blank tile tracker
    
    activeBag.forEach(char => {
        const upperChar = char.toUpperCase();
        if (vowelsList.includes(upperChar)) {
            vowelsCount++;
        } else if (upperChar >= 'A' && upperChar <= 'Z') {
            consonantsCount++;
        }
        if (freq[upperChar] !== undefined) {
            freq[upperChar]++;
        } else if (char === '_') {
            freq['_']++;
        }
    });
    
    // Render
    let html = `
        <div class="tile-bag-summary" style="margin-bottom: 8px;">
            <span>Vowels: <strong>${vowelsCount}</strong></span>
            <span>Consonants: <strong>${consonantsCount}</strong></span>
            <span>Total: <strong>${activeBag.length}</strong></span>
        </div>
        <div class="tile-bag-distribution" style="max-height: 120px; overflow-y: auto;">
    `;
    
    // Sort alphabetically and display only counts > 0
    for (let char in freq) {
        const count = freq[char];
        if (count > 0) {
            const countText = count > 1 ? `x${count}` : '';
            const displayName = char === '_' ? 'Blank' : char;
            const extraStyle = char === '_' ? 'border-color: #f59e0b; color: #fbbf24; background: rgba(245, 158, 11, 0.1);' : '';
            html += `<div class="tile-bag-item" style="${extraStyle}"><strong>${displayName}</strong>${countText}</div>`;
        }
    }
    
    html += `</div>`;
    contentsDiv.innerHTML = html;
}

function getPlacedLettersOnBoard() {
    const letters = [];
    for (let r = 0; r < boardSize; r++) {
        for (let c = 0; c < boardSize; c++) {
            if (boardState[r][c] !== '') {
                letters.push(boardState[r][c]);
            }
        }
    }
    return letters;
}

function showBlankTileLetterSelector() {
    const modal = document.getElementById('blankTileModal');
    if (!modal) return;
    modal.style.display = 'flex';
    setTimeout(() => {
        const content = document.getElementById('blankTileModalContent');
        if (content) content.style.transform = 'scale(1)';
    }, 10);
}

function selectBlankTileLetter(letter) {
    const modal = document.getElementById('blankTileModal');
    if (modal) modal.style.display = 'none';
    
    if (pendingBlankRackIndex === -1) return;
    
    const activePlayer = players[activePlayerIdx];
    
    // Replace the '_' tile on the rack with the chosen lowercase letter (score 0, visually uppercase with gold dashed border)
    activePlayer.rack[pendingBlankRackIndex] = letter.toLowerCase();
    
    pendingBlankRackIndex = -1;
    selectedRackIndices = [];
    
    renderMultiRacks();
    showToast(`Blank Tile is now representing letter: ${letter.toUpperCase()}`);
}

function cancelBlankTileLetter() {
    const modal = document.getElementById('blankTileModal');
    if (modal) modal.style.display = 'none';
    
    pendingBlankRackIndex = -1;
    selectedRackIndices = [];
    renderMultiRacks();
}

function showToast(message) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.style.position = 'fixed';
        container.style.bottom = '30px';
        container.style.right = '30px';
        container.style.display = 'flex';
        container.style.flexDirection = 'column';
        container.style.gap = '10px';
        container.style.zIndex = '9999';
        document.body.appendChild(container);
    }
    
    const toast = document.createElement('div');
    toast.className = 'glass-panel-heavy';
    toast.style.padding = '12px 24px';
    toast.style.borderRadius = '12px';
    toast.style.border = '1px solid rgba(255, 255, 255, 0.2)';
    toast.style.background = 'rgba(18, 18, 24, 0.9)';
    toast.style.color = '#fbbf24';
    toast.style.fontWeight = 'bold';
    toast.style.boxShadow = '0 10px 25px rgba(0, 0, 0, 0.5)';
    toast.style.backdropFilter = 'blur(8px)';
    toast.style.fontSize = '14px';
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(20px)';
    toast.style.transition = 'all 0.3s ease';
    toast.innerHTML = `<i class="fa-solid fa-square-poll-horizontal" style="margin-right: 8px;"></i> ${message}`;
    
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '1';
        toast.style.transform = 'translateY(0)';
    }, 50);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(-20px)';
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 3000);
}

