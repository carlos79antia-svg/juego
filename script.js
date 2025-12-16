// URL del modelo proporcionado
const URL_MODELO = "https://teachablemachine.withgoogle.com/models/JYeFfu3h6/";

let model, webcam, maxPredictions;
let currentAction = "NEUTRAL"; // "LEFT", "RIGHT", "NEUTRAL"
let isModelReady = false;
let gameStarted = false; // Para audio context

// Audio Context
let audioCtx;

// Configuración del Juego
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const PLAYER_WIDTH = 40;
const PLAYER_HEIGHT = 40;
const BULLET_WIDTH = 5;
const BULLET_HEIGHT = 15;
const ENEMY_WIDTH = 30;
const ENEMY_HEIGHT = 30;

let player = {
    x: canvas.width / 2 - PLAYER_WIDTH / 2,
    y: canvas.height - 60,
    width: PLAYER_WIDTH,
    height: PLAYER_HEIGHT,
    speed: 5,
    color: '#00ff00',
    powerUpTimer: 0,
    powerUpType: null // 'RAPID', 'TRIPLE'
};

let bullets = [];
let enemies = [];
let particles = [];
let powerups = [];
let score = 0;
let level = 1;
let gameOver = false;
let frameCount = 0;
let countdown = 0; // 0 = no countdown, >0 = counting down
let timer = null;

// --- SONIDO (SINTETIZADOR) ---
function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
}

function playSound(type) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    const now = audioCtx.currentTime;

    if (type === 'shoot') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.1);
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    }
    else if (type === 'explosion') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.exponentialRampToValueAtTime(0.01, now + 0.3);
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
    }
    else if (type === 'bgm') {
        // Simple beat not implemented to avoid annoyance, just effects for now
    }
    else if (type === 'powerup') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.rampToValueAtTime(1200, now + 0.2);
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
    }
}


// --- INICIALIZACIÓN DE TEACHABLE MACHINE ---
async function initModel() {
    const modelURL = URL_MODELO + "model.json";
    const metadataURL = URL_MODELO + "metadata.json";

    try {
        model = await tmImage.load(modelURL, metadataURL);
        maxPredictions = model.getTotalClasses();

        const flip = true;
        webcam = new tmImage.Webcam(224, 224, flip);
        await webcam.setup();
        await webcam.play();
        window.requestAnimationFrame(loopAI);

        // Mostrar cámara
        const container = document.getElementById('webcam-container');
        if (container.childNodes.length === 0) {
            container.appendChild(webcam.canvas);
        }

        document.getElementById('loading-message').style.display = 'none';
        document.getElementById('model-status').innerText = "ACTIVO 🟢";
        isModelReady = true;

        // Overlay de inicio
        showStartScreen();

    } catch (error) {
        console.error("Error cargando el modelo:", error);
        document.getElementById('loading-message').innerText = "ERROR AL CARGAR MODELO (Revisa consola)";
    }
}

function showStartScreen() {
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ff0055';
    ctx.font = '20px "Press Start 2P"';
    ctx.fillText("HAZ CLICK PARA", canvas.width / 2 - 120, canvas.height / 2 - 20);
    ctx.fillText("INICIAR", canvas.width / 2 - 60, canvas.height / 2 + 20);

    canvas.addEventListener('click', startGame);
}

function startGame() {
    if (gameStarted) return;
    initAudio();
    gameStarted = true;
    canvas.removeEventListener('click', startGame);
    spawnEnemies();
    requestAnimationFrame(gameLoop);
    canvas.removeEventListener('click', startGame);
    spawnEnemies();
    requestAnimationFrame(gameLoop);
}

function restartGame() {
    gameStarted = false;
    canvas.removeEventListener('click', restartGame);
    // Reset variables
    gameOver = false;
    score = 0;
    level = 1;
    bullets = [];
    powerups = [];
    particles = [];
    player.x = canvas.width / 2 - PLAYER_WIDTH / 2;
    player.powerUpType = null;

    startGame();
}

// Bucle de AI (Predicciones)
async function loopAI() {
    webcam.update();
    await predict();
    window.requestAnimationFrame(loopAI);
}

// Predicción
async function predict() {
    const prediction = await model.predict(webcam.canvas);

    let highestProb = 0;
    let bestClass = "";

    for (let i = 0; i < maxPredictions; i++) {
        if (prediction[i].probability > highestProb) {
            highestProb = prediction[i].probability;
            bestClass = prediction[i].className;
        }
    }

    if (highestProb > 0.80) {
        if (bestClass === "Class 1") {
            currentAction = "RIGHT";
        } else if (bestClass === "Class 2") {
            currentAction = "LEFT";
        }
    } else {
        currentAction = "NEUTRAL";
    }

    document.getElementById('current-action').innerText = currentAction;
}


// --- LÓGICA DEL JUEGO ---

function spawnEnemies() {
    enemies = [];
    const rows = 4;
    const cols = 8;
    // Dificultad por nivel
    // Dificultad por nivel (Aún más suave)
    const speedMultiplier = 1 + (level * 0.05);

    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            enemies.push({
                x: 50 + col * (ENEMY_WIDTH + 20),
                y: 50 + row * (ENEMY_HEIGHT + 20),
                width: ENEMY_WIDTH,
                height: ENEMY_HEIGHT,
                color: row === 0 ? '#ff0055' : (row === 1 ? '#ffcc00' : '#00aaff'),
                alive: true,
                direction: 1,
                speedX: 0.7 * speedMultiplier // Velocidad base reducida
            });
        }
    }
}

function spawnPowerUp(x, y) {
    if (Math.random() < 0.3) { // 30% drops (increased from 20%)
        const type = Math.random() < 0.5 ? 'RAPID' : 'PENTA'; // Upgraded TRIPLE to PENTA
        powerups.push({
            x: x,
            y: y,
            width: 20,
            height: 20,
            type: type,
            color: type === 'RAPID' ? '#00ffff' : '#ff00ff'
        });
    }
}

function updateGame() {
    if (!gameStarted || gameOver) return;

    // Movimiento Jugador
    let moveSpeed = player.speed;
    if (currentAction === "LEFT" && player.x > 0) {
        player.x -= moveSpeed;
    } else if (currentAction === "RIGHT" && player.x < canvas.width - player.width) {
        player.x += moveSpeed;
    }

    // Power-up Timer
    if (player.powerUpTimer > 0) {
        player.powerUpTimer--;
        if (player.powerUpTimer <= 0) {
            player.powerUpType = null;
        }
    }

    // Disparo
    frameCount++;
    let fireRate = player.powerUpType === 'RAPID' ? 10 : 40;

    if (frameCount % fireRate === 0) {
        if (player.powerUpType === 'PENTA') {
            // 5 Shot Spread
            bullets.push({ x: player.x, y: player.y, width: BULLET_WIDTH, height: BULLET_HEIGHT, color: '#ffff00', vx: -3 });
            bullets.push({ x: player.x + 5, y: player.y, width: BULLET_WIDTH, height: BULLET_HEIGHT, color: '#ffff00', vx: -1.5 });
            bullets.push({ x: player.x + player.width / 2 - BULLET_WIDTH / 2, y: player.y, width: BULLET_WIDTH, height: BULLET_HEIGHT, color: '#ffff00', vx: 0 });
            bullets.push({ x: player.x + player.width - 5, y: player.y, width: BULLET_WIDTH, height: BULLET_HEIGHT, color: '#ffff00', vx: 1.5 });
            bullets.push({ x: player.x + player.width, y: player.y, width: BULLET_WIDTH, height: BULLET_HEIGHT, color: '#ffff00', vx: 3 });
        } else {
            bullets.push({ x: player.x + player.width / 2 - BULLET_WIDTH / 2, y: player.y, width: BULLET_WIDTH, height: BULLET_HEIGHT, color: '#ffff00', vx: 0 });
        }
        playSound('shoot');
    }

    // Actualizar Balas
    for (let i = bullets.length - 1; i >= 0; i--) {
        bullets[i].y -= 7;
        bullets[i].x += bullets[i].vx;
        if (bullets[i].y < 0) {
            bullets.splice(i, 1);
        }
    }

    // Actualizar Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
        powerups[i].y += 2; // Slower fall (easier to catch)
        // Collision Player
        if (
            powerups[i].x < player.x + player.width &&
            powerups[i].x + powerups[i].width > player.x &&
            powerups[i].y < player.y + player.height &&
            powerups[i].y + powerups[i].height > player.y
        ) {
            player.powerUpType = powerups[i].type;
            player.powerUpTimer = 300; // 5 seconds (60fps)
            playSound('powerup');
            powerups.splice(i, 1);
            continue; // Removed
        }
        if (powerups[i].y > canvas.height) powerups.splice(i, 1);
    }

    // Actualizar Enemigos
    let moveDown = false;
    let activeEnemies = 0;
    enemies.forEach(enemy => {
        if (!enemy.alive) return;
        activeEnemies++;
        enemy.x += enemy.speedX * enemy.direction;

        if (enemy.x + enemy.width > canvas.width || enemy.x < 0) {
            moveDown = true;
        }
    });

    if (moveDown) {
        enemies.forEach(enemy => {
            enemy.direction *= -1;
            enemy.y += 10;
        });
        moveDown = false;
    }

    // Colisiones
    bullets.forEach((bullet, bIndex) => {
        enemies.forEach((enemy, eIndex) => {
            if (!enemy.alive) return;

            if (
                bullet.x < enemy.x + enemy.width &&
                bullet.x + bullet.width > enemy.x &&
                bullet.y < enemy.y + enemy.height &&
                bullet.y + bullet.height > enemy.y
            ) {
                enemy.alive = false;
                bullets.splice(bIndex, 1);
                score += 100;
                createExplosion(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.color);
                playSound('explosion');
                spawnPowerUp(enemy.x, enemy.y);
            }
        });
    });

    // Partículas
    for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].life--;
        particles[i].x += particles[i].vx;
        particles[i].y += particles[i].vy;
        if (particles[i].life <= 0) particles.splice(i, 1);
    }

    // Game Over
    enemies.forEach(enemy => {
        if (!enemy.alive) return;
        if (enemy.y + enemy.height > player.y) {
            if (!gameOver) {
                gameOver = true;
                startCountdownRestart();
            }
        }
    });

    // Level Up
    if (activeEnemies === 0) {
        level++;
        spawnEnemies();
    }
}

function startCountdownRestart() {
    countdown = 3;
    timer = setInterval(() => {
        countdown--;
        if (countdown <= 0) {
            clearInterval(timer);
            restartGame();
        }
    }, 1000);
}

function createExplosion(x, y, color) {
    for (let i = 0; i < 10; i++) {
        particles.push({
            x: x,
            y: y,
            vx: (Math.random() - 0.5) * 5,
            vy: (Math.random() - 0.5) * 5,
            life: 20,
            color: color
        });
    }
}

function drawGame() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Stars
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) {
        ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 2, 2);
    }

    if (gameOver) {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = 'red';
        ctx.textAlign = 'center';
        ctx.font = '40px "Press Start 2P"';
        ctx.fillText("JUEGO TERMINADO", canvas.width / 2, canvas.height / 2 - 40);

        ctx.fillStyle = '#fff';
        ctx.font = '20px "Press Start 2P"';
        ctx.fillText("Puntos: " + score, canvas.width / 2, canvas.height / 2 + 20);

        // Countdown display
        if (countdown > 0) {
            ctx.fillStyle = '#ffff00';
            ctx.font = '60px "Press Start 2P"';
            ctx.fillText(countdown, canvas.width / 2, canvas.height / 2 + 100);
            ctx.font = '15px "Press Start 2P"';
            ctx.fillText("Reiniciando...", canvas.width / 2, canvas.height / 2 + 140);
        }
        return;
    }

    // Player
    ctx.fillStyle = player.powerUpType ? '#00ffff' : player.color;
    ctx.beginPath();
    ctx.moveTo(player.x + player.width / 2, player.y);
    ctx.lineTo(player.x + player.width, player.y + player.height);
    ctx.lineTo(player.x + player.width / 2, player.y + player.height - 10);
    ctx.lineTo(player.x, player.y + player.height);
    ctx.closePath();
    ctx.fill();

    // Bullets
    ctx.fillStyle = '#ffff00';
    bullets.forEach(bullet => {
        ctx.fillRect(bullet.x, bullet.y, bullet.width, bullet.height);
    });

    // Powerups
    powerups.forEach(p => {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.width, p.height);
        ctx.fillStyle = '#fff';
        ctx.font = '10px Arial';
        ctx.fillText(p.type === 'RAPID' ? 'R' : 'P', p.x + 5, p.y + 15);
    });

    // Enemies
    enemies.forEach(enemy => {
        if (!enemy.alive) return;
        ctx.fillStyle = enemy.color;
        ctx.fillRect(enemy.x, enemy.y, enemy.width, enemy.height);
        ctx.fillStyle = '#000';
        ctx.fillRect(enemy.x + 5, enemy.y + 10, 5, 5);
        ctx.fillRect(enemy.x + enemy.width - 10, enemy.y + 10, 5, 5);
    });

    // Particles
    particles.forEach(p => {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 4, 4);
    });

    // HUD
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.font = '20px "Press Start 2P"';
    ctx.fillText(`PUNTOS: ${score}`, 20, 40);
    ctx.textAlign = 'right';
    ctx.fillText(`NIVEL: ${level}`, canvas.width - 20, 40);

    // Powerup Text
    if (player.powerUpType) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#00ffff';
        ctx.fillText(player.powerUpType, canvas.width / 2, 40);
    }
}

function gameLoop() {
    updateGame();
    drawGame();
    requestAnimationFrame(gameLoop);
}

// Iniciar
window.onload = initModel;

// Nota: spawnEnemies se llama ahora en startGame() para esperar el click
