import { ClearParticleEffect } from '../clear-particles.js';

const ROWS = 20;
const COLS = 10;
const SIZE = 24;
const GAME_OVER_LINE_Y = SIZE;
const CLEAR_EFFECTS_KEY = 'halrisLineClearEffects';
const CLEAR_EFFECT_DURATION = 220;
const SHAPES = {
    i: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    o: [[1, 1], [1, 1]],
    t: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    s: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
    j: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    l: [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
};
const COLORS = {
    i: '#00eeee', o: '#eeee00', t: '#6730bf', s: '#00ee00',
    z: '#ff4d4d', j: '#006eff', l: '#eeaa00'
};
const SRS_KICKS = {
    '0->1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '1->0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '1->2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '2->1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '2->3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '3->2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '3->0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '0->3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]]
};
const SRS_KICKS_I = {
    '0->1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '1->0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '1->2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    '2->1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '2->3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '3->2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '3->0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '0->3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]]
};
const O_KICKS = [[0, 0], [0, 1], [-1, 0], [1, 0], [0, -1], [-1, 1], [1, 1], [-2, 0], [2, 0]];
const LOCK_DELAY = 500;
const MAX_LOCK_RESETS = 15;
const PIECES = Object.keys(SHAPES);
const playerCanvas = document.getElementById('tetris');
const playerContext = playerCanvas.getContext('2d');
const cpuCanvas = document.getElementById('enemy-tetris');
const cpuContext = cpuCanvas.getContext('2d');
const playerClearEffect = new ClearParticleEffect(document.getElementById('player-line-clear-effects'));
const cpuClearEffect = new ClearParticleEffect(document.getElementById('cpu-line-clear-effects'));
const playerHoldCanvas = document.getElementById('player-hold');
const playerHoldContext = playerHoldCanvas.getContext('2d');
const playerNextCanvas = document.getElementById('player-next');
const playerNextContext = playerNextCanvas.getContext('2d');
const cpuHoldCanvas = document.getElementById('cpu-hold');
const cpuHoldContext = cpuHoldCanvas.getContext('2d');
const cpuNextCanvas = document.getElementById('cpu-next');
const cpuNextContext = cpuNextCanvas.getContext('2d');
const startScreen = document.getElementById('start-screen');
const gameUi = document.getElementById('game-ui');
const gameOverScreen = document.getElementById('game-over-screen');
let player;
let cpu;
let playing = false;
let frameId = null;
let lastFrameTime = 0;
let gravityElapsed = 0;
let cpuTimer = null;
const movementTimers = {};
const DAS_DELAY = 150;
const ARR_SPEED = 30;
const SOFT_DROP_SPEED = 15;
let playerEventTimer = null;
let clearEffectsEnabled = localStorage.getItem(CLEAR_EFFECTS_KEY) !== 'false';
const clearEffectsToggle = document.getElementById('clear-effects-toggle');
clearEffectsToggle.checked = clearEffectsEnabled;
clearEffectsToggle.addEventListener('change', () => {
    clearEffectsEnabled = clearEffectsToggle.checked;
    localStorage.setItem(CLEAR_EFFECTS_KEY, String(clearEffectsEnabled));
    if (!clearEffectsEnabled) {
        playerClearEffect.clear();
        cpuClearEffect.clear();
    }
});

function emptyBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function createPlayer(isCpu = false) {
    return {
        board: emptyBoard(),
        bag: [],
        queue: [],
        current: null,
        isCpu,
        score: 0,
        lines: 0,
        level: 1,
        hold: null,
        canHold: true,
        combo: 0,
        backToBack: false,
        pendingGarbage: 0,
        lastGarbageHole: -1,
        gameOver: false,
        clearingRows: [],
        clearTimer: null,
        rotationState: 0,
        lastAction: null,
        lastRotationKick: -1,
        lockTimer: null,
        lockResetCount: 0
    };
}

function refillQueue(game) {
    while (game.queue.length < 5) {
        if (game.bag.length === 0) {
            game.bag = [...PIECES];
            for (let i = game.bag.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [game.bag[i], game.bag[j]] = [game.bag[j], game.bag[i]];
            }
        }
        game.queue.push(game.bag.pop());
    }
}

function spawn(game, type = null) {
    refillQueue(game);
    const pieceType = type || game.queue.shift();
    refillQueue(game);
    const shape = SHAPES[pieceType].map(row => [...row]);
    game.current = {
        type: pieceType,
        shape,
        x: Math.floor((COLS - shape[0].length) / 2),
        y: 0
    };
    clearLockTimer(game);
    game.rotationState = 0;
    game.lastAction = null;
    game.lastRotationKick = -1;
    game.lockResetCount = 0;
    game.canHold = true;
    if (collides(game.board, game.current)) {
        game.current = null;
        game.gameOver = true;
        endGame(game === player ? 'CPUの勝ち！' : 'あなたの勝ち！');
    }
}

function collides(board, piece) {
    for (let y = 0; y < piece.shape.length; y++) {
        for (let x = 0; x < piece.shape[y].length; x++) {
            if (!piece.shape[y][x]) continue;
            const boardX = piece.x + x;
            const boardY = piece.y + y;
            if (boardX < 0 || boardX >= COLS || boardY >= ROWS) return true;
            if (boardY >= 0 && board[boardY][boardX] !== null) return true;
        }
    }
    return false;
}

function rotateShape(shape, clockwise = true) {
    const height = shape.length;
    const width = shape[0].length;
    return Array.from({ length: width }, (_, y) =>
        Array.from({ length: height }, (_, x) =>
            clockwise ? shape[height - 1 - x][y] : shape[x][width - 1 - y]
        )
    );
}

function clearLockTimer(game) {
    if (game.lockTimer !== null) {
        clearTimeout(game.lockTimer);
        game.lockTimer = null;
    }
}

function updateLockDelay(game, reset = false) {
    if (!game.current || game.gameOver) {
        clearLockTimer(game);
        return;
    }
    const grounded = collides(game.board, {
        ...game.current,
        y: game.current.y + 1
    });
    if (!grounded) {
        clearLockTimer(game);
        return;
    }
    if (reset && game.lockTimer !== null && game.lockResetCount < MAX_LOCK_RESETS) {
        game.lockResetCount++;
        clearLockTimer(game);
    }
    if (game.lockTimer === null) {
        game.lockTimer = setTimeout(() => {
            game.lockTimer = null;
            if (!playing || !game.current) return;
            if (collides(game.board, { ...game.current, y: game.current.y + 1 })) {
                lockPiece(game);
            } else {
                updateLockDelay(game);
            }
        }, LOCK_DELAY);
    }
}

function tryMove(game, dx, dy, countsAsAction = true) {
    if (!playing || !game.current) return false;
    game.current.x += dx;
    game.current.y += dy;
    if (collides(game.board, game.current)) {
        game.current.x -= dx;
        game.current.y -= dy;
        return false;
    }
    if (countsAsAction && (dx !== 0 || dy !== 0)) {
        game.lastAction = 'move';
        game.lastRotationKick = -1;
    }
    updateLockDelay(game, dx !== 0);
    return true;
}

function tryRotate(game, clockwise) {
    if (!playing || !game.current) return;
    const oldShape = game.current.shape;
    const oldX = game.current.x;
    const oldY = game.current.y;
    const oldRotation = game.rotationState;
    const nextRotation = (oldRotation + (clockwise ? 1 : 3)) % 4;
    const transition = `${oldRotation}->${nextRotation}`;
    const kicks = game.current.type === 'i'
        ? SRS_KICKS_I[transition]
        : game.current.type === 'o'
            ? O_KICKS
            : SRS_KICKS[transition];

    game.current.shape = rotateShape(oldShape, clockwise);
    for (let kickIndex = 0; kickIndex < kicks.length; kickIndex++) {
        const [dx, dy] = kicks[kickIndex];
        game.current.x = oldX + dx;
        game.current.y = oldY - dy;
        if (!collides(game.board, game.current)) {
            game.rotationState = nextRotation;
            game.lastAction = 'rotate';
            game.lastRotationKick = kickIndex;
            updateLockDelay(game, true);
            return;
        }
    }
    game.current.shape = oldShape;
    game.current.x = oldX;
    game.current.y = oldY;
}

function hardDrop(game) {
    if (!playing || !game.current) return;
    let distance = 0;
    while (tryMove(game, 0, 1, false)) distance++;
    if (!game.isCpu) game.score += distance * 2;
    lockPiece(game);
}

function lockPiece(game) {
    if (!game.current) return;
    clearLockTimer(game);
    const spin = getTSpin(game);
    for (let y = 0; y < game.current.shape.length; y++) {
        for (let x = 0; x < game.current.shape[y].length; x++) {
            if (!game.current.shape[y][x]) continue;
            const boardX = game.current.x + x;
            const boardY = game.current.y + y;
            if (boardY < 0) {
                game.gameOver = true;
                endGame(game === player ? 'CPUの勝ち！' : 'あなたの勝ち！');
                return;
            }
            game.board[boardY][boardX] = COLORS[game.current.type];
        }
    }
    if (game.board[0].some(cell => cell !== null)) {
        game.gameOver = true;
        endGame(game === player ? 'CPUの勝ち！' : 'あなたの勝ち！');
        return;
    }

    const clearingRows = [];
    for (let y = ROWS - 1; y >= 0; y--) {
        if (game.board[y].every(cell => cell !== null)) clearingRows.push(y);
    }
    const cleared = clearingRows.length;
    if (cleared > 0 && clearEffectsEnabled) {
        game.clearingRows = clearingRows;
        (game.isCpu ? cpuClearEffect : playerClearEffect).burst(clearingRows, game.board);
        game.current = null;
        game.clearTimer = setTimeout(
            () => finishLocking(game, cleared, spin, clearingRows),
            CLEAR_EFFECT_DURATION
        );
        return;
    }
    finishLocking(game, cleared, spin, clearingRows);
}

function finishLocking(game, cleared, spin, clearingRows = []) {
    if (clearingRows.length > 0) {
        const removed = new Set(clearingRows);
        game.board = game.board.filter((_, index) => !removed.has(index));
        while (game.board.length < ROWS) game.board.unshift(Array(COLS).fill(null));
    }
    game.clearingRows = [];
    game.clearTimer = null;
    game.lines += cleared;
    game.level = Math.floor(game.lines / 10) + 1;
    const attackLines = updateClearStreak(game, cleared, spin);
    if (!game.isCpu) {
        const points = spin
            ? (spin === 'full' ? [400, 800, 1200, 1600] : [100, 200, 400, 600])[cleared]
            : [0, 100, 300, 500, 800][cleared];
        game.score += points * game.level;
        if (cleared > 0) game.score += Math.max(0, game.combo - 1) * 50 * game.level;
        if (spin) showPlayerEvent(spin === 'full' ? 'T-SPIN!' : 'T-SPIN MINI');
    }
    resolveGarbageAtLock(game, attackLines);
    if (!playing) return;
    spawn(game);
}

function getTSpin(game) {
    if (!game.current || game.current.type !== 't' || game.lastAction !== 'rotate') return null;
    const { x, y } = game.current;
    const corners = [
        [x, y],
        [x + 2, y],
        [x, y + 2],
        [x + 2, y + 2]
    ];
    const occupied = corners.map(([cornerX, cornerY]) =>
        cornerX < 0 || cornerX >= COLS || cornerY < 0 || cornerY >= ROWS ||
        (cornerY >= 0 && game.board[cornerY][cornerX] !== null)
    );
    if (occupied.filter(Boolean).length < 3) return null;

    const frontCorners = [
        [[0, 0], [1, 0]],
        [[1, 0], [1, 1]],
        [[0, 1], [1, 1]],
        [[0, 0], [0, 1]]
    ][game.rotationState].map(([cornerX, cornerY]) => occupied[cornerY * 2 + cornerX]);
    return frontCorners.every(Boolean) || game.lastRotationKick === 4 ? 'full' : 'mini';
}

function showPlayerEvent(message) {
    const event = document.getElementById('player-event');
    event.textContent = message;
    clearTimeout(playerEventTimer);
    playerEventTimer = setTimeout(() => {
        event.textContent = '';
    }, 1200);
}

function updateClearStreak(game, cleared, spin) {
    if (cleared === 0) {
        game.combo = 0;
        return 0;
    }

    game.combo++;
    const difficultClear = cleared === 4 || spin !== null;
    const normalAttack = [0, 0, 1, 2, 4][cleared] || 0;
    const spinAttack = spin === 'full'
        ? [0, 2, 4, 6][cleared] || 0
        : spin === 'mini' ? [0, 1, 2][cleared] || 0 : 0;
    const comboAttack = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5][Math.min(game.combo, 10)] || 0;
    const backToBackAttack = difficultClear && game.backToBack ? 1 : 0;

    game.backToBack = difficultClear;
    return Math.max(normalAttack, spinAttack) + comboAttack + backToBackAttack;
}

function resolveGarbageAtLock(game, attackLines) {
    const cancelled = Math.min(game.pendingGarbage, attackLines);
    game.pendingGarbage -= cancelled;
    const outgoing = attackLines - cancelled;
    if (outgoing > 0) {
        const target = game === player ? cpu : player;
        target.pendingGarbage += outgoing;
    }

    const rowsToDrop = game.pendingGarbage;
    game.pendingGarbage = 0;
    for (let row = 0; row < rowsToDrop; row++) {
        const removedRow = game.board.shift();
        if (removedRow.some(cell => cell !== null)) {
            game.gameOver = true;
            endGame(game === player ? 'CPUの勝ち！' : 'あなたの勝ち！');
            return;
        }

        let hole = Math.floor(Math.random() * COLS);
        if (COLS > 1 && hole === game.lastGarbageHole) {
            hole = (hole + 1 + Math.floor(Math.random() * (COLS - 1))) % COLS;
        }
        game.lastGarbageHole = hole;
        game.board.push(Array.from(
            { length: COLS },
            (_, x) => x === hole ? null : '#777'
        ));
    }
}

function holdPiece(game) {
    if (!playing || !game.current || !game.canHold) return;
    const currentType = game.current.type;
    if (game.hold) {
        const heldType = game.hold;
        game.hold = currentType;
        spawn(game, heldType);
    } else {
        game.hold = currentType;
        spawn(game);
    }
    game.canHold = false;
}

function evaluateBoard(board, cleared) {
    const heights = Array(COLS).fill(0);
    let holes = 0;
    for (let x = 0; x < COLS; x++) {
        let foundBlock = false;
        for (let y = 0; y < ROWS; y++) {
            if (board[y][x] !== null) {
                if (!foundBlock) {
                    heights[x] = ROWS - y;
                    foundBlock = true;
                }
            } else if (foundBlock) {
                holes++;
            }
        }
    }
    const aggregateHeight = heights.reduce((sum, height) => sum + height, 0);
    let bumpiness = 0;
    for (let x = 0; x < COLS - 1; x++) {
        bumpiness += Math.abs(heights[x] - heights[x + 1]);
    }
    let wells = 0;
    for (let x = 0; x < COLS; x++) {
        const left = x === 0 ? ROWS : heights[x - 1];
        const right = x === COLS - 1 ? ROWS : heights[x + 1];
        wells += Math.max(0, Math.min(left, right) - heights[x]);
    }
    const highestColumn = Math.max(...heights);
    return -0.51066 * aggregateHeight
        + 0.760666 * cleared
        - 3.8 * holes
        - 0.184483 * bumpiness
        - 0.32 * wells
        - 0.22 * highestColumn * highestColumn;
}

function simulatePlacement(board, piece, x, shape) {
    const placed = {
        x,
        y: 0,
        shape
    };
    if (collides(board, placed)) return null;
    while (!collides(board, { ...placed, y: placed.y + 1 })) placed.y++;
    const result = board.map(row => [...row]);
    for (let y = 0; y < shape.length; y++) {
        for (let sx = 0; sx < shape[y].length; sx++) {
            if (shape[y][sx]) result[placed.y + y][x + sx] = COLORS[piece];
        }
    }
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
        if (result[y].every(cell => cell !== null)) {
            result.splice(y, 1);
            result.unshift(Array(COLS).fill(null));
            cleared++;
            y++;
        }
    }
    return { board: result, y: placed.y, cleared };
}

function getPlacements(board, type) {
    let shape = SHAPES[type].map(row => [...row]);
    const placements = [];
    const seenRotations = new Set();

    for (let rotation = 0; rotation < 4; rotation++) {
        const signature = shape.map(row => row.join('')).join('/');
        if (!seenRotations.has(signature)) {
            seenRotations.add(signature);
            for (let x = 0; x <= COLS - shape[0].length; x++) {
                const result = simulatePlacement(board, type, x, shape);
                if (!result) continue;
                placements.push({ ...result, x, shape });
            }
        }
        shape = rotateShape(shape);
    }
    return placements;
}

function getSearchStreak(combo, backToBack, cleared) {
    if (cleared === 0) return { combo: 0, backToBack };
    const nextCombo = combo + 1;
    const difficultClear = cleared === 4;
    const baseAttack = [0, 0, 1, 2, 4][cleared] || 0;
    const comboAttack = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5][Math.min(nextCombo, 10)] || 0;
    const backToBackAttack = difficultClear && backToBack ? 1 : 0;
    return {
        combo: nextCombo,
        backToBack: difficultClear,
        attack: baseAttack + comboAttack + backToBackAttack
    };
}

function findCpuMove(game) {
    const pieceTypes = [game.current.type, ...game.queue.slice(0, 3)];
    const beamWidth = 12;
    const discount = 0.82;
    let beam = [{
        board: game.board,
        combo: game.combo,
        backToBack: game.backToBack,
        score: 0,
        firstMove: null
    }];

    for (let depth = 0; depth < pieceTypes.length; depth++) {
        const nextBeam = [];
        for (const state of beam) {
            for (const placement of getPlacements(state.board, pieceTypes[depth])) {
                const streak = getSearchStreak(state.combo, state.backToBack, placement.cleared);
                const boardScore = evaluateBoard(placement.board, 0);
                const previousBoardScore = evaluateBoard(state.board, 0);
                const clearReward = placement.cleared * 1.6 + (streak.attack || 0) * 1.4;
                const score = state.score
                    + Math.pow(discount, depth) * (boardScore - previousBoardScore + clearReward);
                nextBeam.push({
                    board: placement.board,
                    combo: streak.combo,
                    backToBack: streak.backToBack,
                    score,
                    firstMove: state.firstMove || placement
                });
            }
        }

        const uniqueStates = new Map();
        nextBeam.sort((a, b) => b.score - a.score);
        for (const state of nextBeam) {
            const signature = `${state.combo}:${state.backToBack}:${state.board.map(row => row.map(cell => cell ? '1' : '0').join('')).join('')}`;
            if (!uniqueStates.has(signature)) uniqueStates.set(signature, state);
            if (uniqueStates.size >= beamWidth) break;
        }
        beam = [...uniqueStates.values()];
        if (beam.length === 0) return null;
    }
    return beam[0].firstMove;
}

function takeCpuTurn() {
    if (!playing || !cpu.current) return;
    const move = findCpuMove(cpu);
    if (!move) {
        cpu.gameOver = true;
        endGame('あなたの勝ち！');
        return;
    }
    cpu.current.x = move.x;
    cpu.current.y = move.y;
    cpu.current.shape = move.shape;
    lockPiece(cpu);
    if (playing) {
        const delay = Math.max(180, 650 - cpu.level * 25);
        cpuTimer = setTimeout(takeCpuTurn, delay);
    }
}

function drawBoard(context, game) {
    context.fillStyle = '#111';
    context.fillRect(0, 0, COLS * SIZE, ROWS * SIZE);
    context.strokeStyle = '#1d1d1d';
    context.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
        context.beginPath();
        context.moveTo(x * SIZE, 0);
        context.lineTo(x * SIZE, ROWS * SIZE);
        context.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
        context.beginPath();
        context.moveTo(0, y * SIZE);
        context.lineTo(COLS * SIZE, y * SIZE);
        context.stroke();
    }
    game.board.forEach((row, y) => row.forEach((color, x) => {
        const clearing = clearEffectsEnabled && game.clearTimer !== null && game.clearingRows.includes(y);
        if (color && !clearing) drawBlock(context, x, y, color);
    }));
    context.save();
    context.beginPath();
    context.setLineDash([6, 4]);
    context.strokeStyle = 'rgba(255, 64, 64, 0.85)';
    context.lineWidth = 2;
    context.moveTo(0, GAME_OVER_LINE_Y);
    context.lineTo(COLS * SIZE, GAME_OVER_LINE_Y);
    context.stroke();
    context.restore();

    if (game.current) {
        if (!game.isCpu) {
            const ghost = { ...game.current, y: game.current.y };
            while (!collides(game.board, { ...ghost, y: ghost.y + 1 })) ghost.y++;
            drawPiece(context, ghost, true);
        }
        drawPiece(context, game.current, false);
    }
}

function drawPiece(context, piece, ghost) {
    piece.shape.forEach((row, y) => row.forEach((filled, x) => {
        if (filled && piece.y + y >= 0) {
            drawBlock(context, piece.x + x, piece.y + y, COLORS[piece.type], ghost ? 0.22 : 1);
        }
    }));
}

function drawBlock(context, x, y, color, opacity = 1) {
    context.globalAlpha = opacity;
    context.fillStyle = color;
    context.fillRect(x * SIZE, y * SIZE, SIZE - 0.5, SIZE - 0.5);
    context.globalAlpha = 1;
}

function drawPreview(context, type, yOffset = 0) {
    if (!type) return;
    const shape = SHAPES[type];
    const size = 15;
    const offsetX = type === 'i' || type === 'o' ? 0.5 : 1;
    shape.forEach((row, y) => row.forEach((filled, x) => {
        if (filled) {
            context.globalAlpha = 1;
            context.fillStyle = COLORS[type];
            context.fillRect(
                (x + offsetX) * size,
                (y + yOffset) * size,
                size - 0.5,
                size - 0.5
            );
        }
    }));
    context.globalAlpha = 1;
}

function drawPiecePreviews(game, holdContext, holdCanvas, nextContext, nextCanvas) {
    holdContext.clearRect(0, 0, holdCanvas.width, holdCanvas.height);
    nextContext.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    drawPreview(holdContext, game.hold, 1);
    game.queue.slice(0, 4).forEach((type, index) => {
        drawPreview(nextContext, type, 1 + index * 3.5);
    });
}

function updateHud() {
    document.getElementById('player-score').textContent = player.score.toLocaleString();
    document.getElementById('player-lines').textContent = player.lines;
    document.getElementById('cpu-lines').textContent = cpu.lines;
    document.getElementById('player-level').textContent = player.level;
    document.getElementById('player-ren').textContent = player.combo;
    document.getElementById('cpu-ren').textContent = cpu.combo;
    document.getElementById('player-garbage').textContent = player.pendingGarbage;
    document.getElementById('cpu-garbage').textContent = cpu.pendingGarbage;
}

function render() {
    drawBoard(playerContext, player);
    drawBoard(cpuContext, cpu);
    playerClearEffect.render();
    cpuClearEffect.render();
    drawPiecePreviews(player, playerHoldContext, playerHoldCanvas, playerNextContext, playerNextCanvas);
    drawPiecePreviews(cpu, cpuHoldContext, cpuHoldCanvas, cpuNextContext, cpuNextCanvas);
    updateHud();
}

function gameLoop(timestamp) {
    if (!playing) return;
    const delta = timestamp - lastFrameTime;
    lastFrameTime = timestamp;
    gravityElapsed += delta;
    const gravityInterval = Math.max(90, 800 * Math.pow(0.85, player.level - 1));
    if (gravityElapsed >= gravityInterval) {
        gravityElapsed = 0;
        if (player.current && !tryMove(player, 0, 1, false)) updateLockDelay(player);
    }
    render();
    if (playing) frameId = requestAnimationFrame(gameLoop);
}

function startGame() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    if (cpuTimer !== null) clearTimeout(cpuTimer);
    if (player) clearLockTimer(player);
    if (cpu) clearLockTimer(cpu);
    if (player && player.clearTimer !== null) clearTimeout(player.clearTimer);
    if (cpu && cpu.clearTimer !== null) clearTimeout(cpu.clearTimer);
    playerClearEffect.clear();
    cpuClearEffect.clear();
    if (playerEventTimer !== null) clearTimeout(playerEventTimer);
    document.getElementById('player-event').textContent = '';
    player = createPlayer();
    cpu = createPlayer(true);
    playing = true;
    gravityElapsed = 0;
    lastFrameTime = 0;
    startScreen.style.display = 'none';
    gameOverScreen.style.display = 'none';
    gameUi.style.display = 'flex';
    spawn(player);
    if (!playing) return;
    spawn(cpu);
    if (!playing) return;
    render();
    frameId = requestAnimationFrame(gameLoop);
    cpuTimer = setTimeout(takeCpuTurn, 500);
}

function endGame(message) {
    if (!playing) return;
    playing = false;
    if (cpuTimer !== null) clearTimeout(cpuTimer);
    if (frameId !== null) cancelAnimationFrame(frameId);
    Object.keys(movementTimers).forEach(stopAutoMove);
    document.getElementById('result-text').textContent = message;
    gameOverScreen.style.display = 'flex';
    render();
}

function startAutoMove(key, action, interval = ARR_SPEED, useDas = true) {
    if (!playing || movementTimers[key]) return;
    action();
    if (useDas) {
        movementTimers[key] = {
            timeout: setTimeout(() => {
                if (!movementTimers[key]) return;
                movementTimers[key].interval = setInterval(action, interval);
            }, DAS_DELAY)
        };
    } else {
        movementTimers[key] = { interval: setInterval(action, interval) };
    }
}

function stopAutoMove(key) {
    const timer = movementTimers[key];
    if (!timer) return;
    clearTimeout(timer.timeout);
    clearInterval(timer.interval);
    delete movementTimers[key];
}

function softDrop() {
    if (!playing) return;
    if (tryMove(player, 0, 1)) player.score++;
    else updateLockDelay(player);
    render();
}

function handleKeyDown(event) {
    if (!playing) return;
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowdown', 'arrowup', ' '].includes(key)) {
        event.preventDefault();
    }
    if (key === 'arrowleft') startAutoMove('left', () => tryMove(player, -1, 0));
    else if (key === 'arrowright') startAutoMove('right', () => tryMove(player, 1, 0));
    else if (key === 'arrowdown') startAutoMove('down', softDrop, SOFT_DROP_SPEED, false);
    else if (event.repeat) return;
    else if (key === 'arrowup' || key === 'x') tryRotate(player, true);
    else if (key === 'z') tryRotate(player, false);
    else if (key === ' ') hardDrop(player);
    else if (key === 'c' || key === 'shift') holdPiece(player);
    render();
}

function bindTouchHold(id, key, action, interval = ARR_SPEED, useDas = true) {
    const button = document.getElementById(id);
    button.addEventListener('pointerdown', event => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        startAutoMove(key, action, interval, useDas);
        render();
    });
    const stop = () => stopAutoMove(key);
    button.addEventListener('pointerup', stop);
    button.addEventListener('pointercancel', stop);
    button.addEventListener('lostpointercapture', stop);
}

document.getElementById('start-game-btn').addEventListener('click', startGame);
document.getElementById('restart-button').addEventListener('click', startGame);
window.addEventListener('keydown', handleKeyDown);
window.addEventListener('keyup', event => {
    const key = event.key.toLowerCase();
    if (key === 'arrowleft') stopAutoMove('left');
    else if (key === 'arrowright') stopAutoMove('right');
    else if (key === 'arrowdown') stopAutoMove('down');
});
window.addEventListener('blur', () => Object.keys(movementTimers).forEach(stopAutoMove));

bindTouchHold('ctrl-left', 'left', () => tryMove(player, -1, 0));
bindTouchHold('ctrl-right', 'right', () => tryMove(player, 1, 0));
bindTouchHold('ctrl-down', 'down', softDrop, SOFT_DROP_SPEED, false);

document.getElementById('ctrl-drop').addEventListener('pointerdown', event => {
    event.preventDefault();
    hardDrop(player);
    render();
});
document.getElementById('ctrl-rot-l').addEventListener('pointerdown', event => {
    event.preventDefault();
    tryRotate(player, false);
    render();
});
document.getElementById('ctrl-rot-r').addEventListener('pointerdown', event => {
    event.preventDefault();
    tryRotate(player, true);
    render();
});
document.getElementById('ctrl-hold').addEventListener('pointerdown', event => {
    event.preventDefault();
    holdPiece(player);
    render();
});
