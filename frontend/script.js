const API_URL = "http://192.168.0.213:8000";

const hostBtn = document.getElementById("hostBtn");
const joinBtn = document.getElementById("joinBtn");

let isCreatingGame = false;
let isJoiningGame = false;

let socket = null;
let playersTimer = null;
let questionTimer = null;

let currentRoomCode = null;
let currentRole = null;
let currentQR = null;
let currentQuestion = null;

let hasAnswered = false;
let questionLocked = false;
let selectedAnswerId = null;
let answerAccepted = false;
let questionFinishedData = null;


// ===================================
// MODAL
// ===================================

function showModal(content) {
    const oldModal = document.getElementById("modalOverlay");
    if (oldModal) oldModal.remove();

    const overlay = document.createElement("div");
    overlay.id = "modalOverlay";
    overlay.className = "modal-overlay";

    overlay.innerHTML = `
        <div class="modal">
            <button type="button" class="modal-close"
                id="modalClose">×</button>
            ${content}
        </div>
    `;

    document.body.appendChild(overlay);

    document.getElementById("modalClose")
        .addEventListener("click", closeModal);
}

function closeModal() {
    document.getElementById("modalOverlay")?.remove();
}

window.closeModal = closeModal;

function showError(message) {
    showModal(`
        <div class="modal-icon">!</div>
        <h2>Something went wrong</h2>
        <p class="modal-description">${escapeHTML(message)}</p>
        <button type="button" class="modal-main-button"
            id="errorClose">TRY AGAIN</button>
    `);

    document.getElementById("errorClose").onclick = closeModal;
}


// ===================================
// COPY ROOM CODE
// ===================================

async function copyRoomCode() {
    if (!currentRoomCode) return;

    const button = document.getElementById("copyRoomCode");

    try {
        // Основной способ
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(currentRoomCode);
        } else {
            throw new Error("Clipboard API unavailable");
        }

        if (button) {
            button.textContent = "COPIED!";
        }

    } catch (error) {
        // Запасной способ для локальной сети и HTTP
        try {
            const textarea = document.createElement("textarea");

            textarea.value = currentRoomCode;
            textarea.style.position = "fixed";
            textarea.style.left = "-9999px";
            textarea.style.top = "0";

            document.body.appendChild(textarea);

            textarea.focus();
            textarea.select();

            const copied = document.execCommand("copy");

            textarea.remove();

            if (!copied) {
                throw new Error("Copy command failed");
            }

            if (button) {
                button.textContent = "COPIED!";
            }

        } catch (fallbackError) {
            console.error("COPY ERROR:", fallbackError);
            showError("Could not copy room code. Please copy it manually.");
        }
    }

    if (button) {
        setTimeout(() => {
            if (button.isConnected) {
                button.textContent = "COPY ROOM CODE";
            }
        }, 2000);
    }
}


// ===================================
// SCREEN CONTROL
// ===================================

function showScreen(screenId) {
    ["homeScreen", "lobbyScreen", "quizScreen", "resultsScreen"]
        .forEach(id => {
            const screen = document.getElementById(id);

            if (screen) {
                screen.hidden = id !== screenId;
            }
        });
}

function stopLobbyUpdates() {
    if (playersTimer) {
        clearInterval(playersTimer);
        playersTimer = null;
    }
}

function disconnectSocket() {
    if (socket) {
        socket.onclose = null;
        socket.close();
        socket = null;
    }
}


// ===================================
// WEBSOCKET
// ===================================

function connectToRoom(roomCode) {
    disconnectSocket();

    const protocol = API_URL.startsWith("https") ? "wss" : "ws";
    const host = API_URL.replace(/^https?:\/\//, "");

    socket = new WebSocket(
        `${protocol}://${host}/ws/rooms/${encodeURIComponent(roomCode)}`
    );

    socket.onopen = () => {
        console.log("WEBSOCKET CONNECTED:", roomCode);
    };

    socket.onmessage = (event) => {
        let data;

        try {
            data = JSON.parse(event.data);
        } catch (error) {
            console.error("INVALID WEBSOCKET MESSAGE:", event.data);
            return;
        }

        console.log("WEBSOCKET MESSAGE:", data);

        if (
            data.type === "player_connected" ||
            data.type === "player_disconnected"
        ) {
            refreshPlayers();
        }

        if (data.type === "game_started") {
            const status = document.getElementById("lobbyStatus");

            if (status) {
                status.textContent = "GAME STARTING...";
            }
        }

        if (data.type === "new_question") {
            renderQuestion(data.question);
        }

        if (data.type === "question_finished") {
            finishQuestion(data);
        }

        if (data.type === "game_finished") {
            console.log("GAME FINISHED");

            stopLobbyUpdates();
            disconnectSocket();
            loadResults();
        }
    };

    socket.onerror = (error) => {
        console.error("WEBSOCKET ERROR:", error);
    };

    socket.onclose = () => {
        console.log("WEBSOCKET DISCONNECTED");
    };
}


// ===================================
// PLAYERS LIST
// ===================================

async function refreshPlayers() {
    if (!currentRoomCode) return;

    try {
        const response = await fetch(
            `${API_URL}/players/room/${encodeURIComponent(currentRoomCode)}`
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Could not load players");
        }

        const list = document.getElementById("playerList");
        const count = document.getElementById("playerCount");

        if (!list || !count) return;

        count.textContent = data.players.length;

        if (data.players.length === 0) {
            list.innerHTML = `
                <p class="modal-description">
                    Waiting for players...
                </p>
            `;
            return;
        }

        list.innerHTML = data.players.map((player, index) => `
            <div class="player-item">
                <span>
                    ${index + 1}. ${escapeHTML(player.nickname)}
                    ${player.id == localStorage.getItem("player_id")
                        ? " (YOU)" : ""}
                </span>
                <span>${player.score} PTS</span>
            </div>
        `).join("");

    } catch (error) {
        console.error("PLAYERS ERROR:", error);
    }
}


// ===================================
// HOST LOBBY
// ===================================

function renderHostLobby() {
    console.log("CURRENT QR:", currentQR);
    console.log("QR LENGTH:", currentQR?.length);

    showScreen("lobbyScreen");

    document.getElementById("lobbyContent").innerHTML = `
        <div class="lobby-panel">

            <div class="game-heading">
                HOST CONTROL / ROOM CREATED
            </div>

            <h1 class="game-title">
                Your arena is ready.
            </h1>

            <p class="hero-description">
                Share the room code or QR with your players.
            </p>

            <div class="room-code">
                ${escapeHTML(currentRoomCode)}
            </div>

            <div class="qr-container">
                <img
                    id="roomQR"
                    alt="Room QR Code"
                    class="qr-image"
                >

                <p id="qrError" hidden>
                    QR CODE COULD NOT BE LOADED
                </p>
            </div>

            <button type="button"
                class="modal-secondary-button"
                id="copyRoomCode">
                COPY ROOM CODE
            </button>

            <div class="game-heading" style="margin-top:35px">
                PLAYERS CONNECTED:
                <span id="playerCount">0</span>
            </div>

            <div class="player-list" id="playerList">
                <p class="modal-description">
                    Waiting for players...
                </p>
            </div>

            <p id="lobbyStatus" class="modal-hint">
                WAITING FOR PLAYERS
            </p>

            <button type="button" class="game-button" id="startGameBtn">
                START GAME →
            </button>

        </div>
    `;

    const qrImage = document.getElementById("roomQR");
    const qrError = document.getElementById("qrError");

    // Сначала назначаем обработчики
    qrImage.onload = () => {
        console.log("QR LOADED:", qrImage.naturalWidth);
        qrError.hidden = true;
    };

    qrImage.onerror = () => {
        console.error("QR IMAGE FAILED TO LOAD");
        qrError.hidden = false;
    };

    // Только после этого устанавливаем изображение
    const qrSource = currentQR.startsWith("data:image/")
        ? currentQR
        : `data:image/png;base64,${currentQR}`;

    qrImage.src = qrSource;

    document.getElementById("copyRoomCode")
        .addEventListener("click", copyRoomCode);

    document.getElementById("startGameBtn")
        .addEventListener("click", startGame);

    connectToRoom(currentRoomCode);
    refreshPlayers();

    stopLobbyUpdates();
    playersTimer = setInterval(refreshPlayers, 2000);
}


// ===================================
// CREATE GAME
// ===================================

hostBtn.onclick = createGame;

async function createGame() {
    if (isCreatingGame) return;

    isCreatingGame = true;
    hostBtn.disabled = true;

    showModal(`
        <div class="modal-label">HOST CONTROL</div>
        <h2>Creating your arena...</h2>
        <p class="modal-description">
            Preparing a new game room
        </p>
        <div class="loader"></div>
    `);

    try {
        const response = await fetch(`${API_URL}/rooms/create`, {
            method: "POST"
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Could not create room");
        }

        if (!data.room_code || !data.qr_code) {
            throw new Error("Room code or QR code is missing");
        }

        currentRoomCode = data.room_code;
        currentQR = String(data.qr_code).trim();
        currentRole = "host";

        if (!currentQR) {
            throw new Error("QR code is empty");
        }

        localStorage.setItem("host_room_code", currentRoomCode);
        localStorage.setItem("room_code", currentRoomCode);
        localStorage.setItem("user_role", "host");

        closeModal();
        renderHostLobby();

    } catch (error) {
        console.error("CREATE GAME ERROR:", error);
        showError(error.message);

    } finally {
        isCreatingGame = false;
        hostBtn.disabled = false;
    }
}


// ===================================
// JOIN GAME
// ===================================

joinBtn.onclick = showJoinForm;

function showJoinForm() {
    if (isCreatingGame || isJoiningGame) return;

    showModal(`
        <div class="modal-label">PLAYER ACCESS</div>

        <h2>Join the arena.</h2>

        <p class="modal-description">
            Enter your room code and choose a nickname.
        </p>

        <form id="joinForm">

            <label for="roomCode">ROOM CODE</label>

            <input
                id="roomCode"
                type="text"
                placeholder="ENTER CODE"
                maxlength="6"
                required
            >

            <label for="nickname">YOUR NICKNAME</label>

            <input
                id="nickname"
                type="text"
                placeholder="ENTER NICKNAME"
                maxlength="20"
                required
            >

            <button type="submit" class="modal-main-button">
                JOIN GAME →
            </button>

        </form>
    `);

    document.getElementById("roomCode")
        .addEventListener("input", event => {
            event.target.value = event.target.value.toUpperCase();
        });

    document.getElementById("joinForm")
        .addEventListener("submit", joinGame);
}


// ===================================
// PLAYER REGISTRATION
// ===================================

async function joinGame(event) {
    event.preventDefault();

    if (isJoiningGame) return;

    const roomCode = document.getElementById("roomCode")
        .value.trim().toUpperCase();

    const nickname = document.getElementById("nickname")
        .value.trim();

    if (!roomCode || !nickname) return;

    isJoiningGame = true;

    showModal(`
        <div class="modal-label">PLAYER ACCESS</div>
        <h2>Joining game...</h2>
        <p class="modal-description">
            Connecting to the arena
        </p>
        <div class="loader"></div>
    `);

    try {
        const response = await fetch(
            `${API_URL}/players/join/${encodeURIComponent(roomCode)}?nickname=${encodeURIComponent(nickname)}`,
            { method: "POST" }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Could not join room");
        }

        currentRoomCode = roomCode;
        currentRole = "player";

        localStorage.setItem("player_id", data.player_id);
        localStorage.setItem("player_nickname", data.nickname);
        localStorage.setItem("room_code", roomCode);
        localStorage.setItem("user_role", "player");

        closeModal();
        renderPlayerLobby(data.nickname);

    } catch (error) {
        console.error("JOIN GAME ERROR:", error);
        showError(error.message);

    } finally {
        isJoiningGame = false;
    }
}


// ===================================
// PLAYER LOBBY
// ===================================

function renderPlayerLobby(nickname) {
    showScreen("lobbyScreen");

    document.getElementById("lobbyContent").innerHTML = `
        <div class="lobby-panel">

            <div class="game-heading">
                PLAYER ACCESS / CONNECTED
            </div>

            <h1 class="game-title">
                You're in, ${escapeHTML(nickname)}.
            </h1>

            <p class="hero-description">
                Waiting for the host to start the game.
            </p>

            <div class="room-code">
                ${escapeHTML(currentRoomCode)}
            </div>

            <div class="game-heading">
                PLAYERS IN ROOM:
                <span id="playerCount">0</span>
            </div>

            <div class="player-list" id="playerList"></div>

            <p id="lobbyStatus" class="modal-hint">
                WAITING FOR HOST...
            </p>

        </div>
    `;

    connectToRoom(currentRoomCode);
    refreshPlayers();

    stopLobbyUpdates();
    playersTimer = setInterval(refreshPlayers, 2000);
}


// ===================================
// START GAME
// ===================================

async function startGame() {
    const button = document.getElementById("startGameBtn");

    if (!button) return;

    button.disabled = true;
    button.textContent = "STARTING...";

    try {
        const startResponse = await fetch(
            `${API_URL}/rooms/${encodeURIComponent(currentRoomCode)}/start`,
            { method: "POST" }
        );

        const startData = await startResponse.json();

        if (!startResponse.ok) {
            throw new Error(startData.detail || "Could not start game");
        }

        const runResponse = await fetch(
            `${API_URL}/questions/${encodeURIComponent(currentRoomCode)}/run`,
            { method: "POST" }
        );

        const runData = await runResponse.json();

        if (!runResponse.ok) {
            throw new Error(runData.detail || "Could not run quiz");
        }

        stopLobbyUpdates();

        const status = document.getElementById("lobbyStatus");

        if (status) {
            status.textContent = "GAME STARTED!";
        }

        console.log("GAME STARTED:", runData);

    } catch (error) {
        console.error("START GAME ERROR:", error);
        showError(error.message);

        button.disabled = false;
        button.textContent = "START GAME →";
    }
}


// ===================================
// RENDER QUESTION
// ===================================

function renderQuestion(question) {
    currentQuestion = question;

    hasAnswered = false;
    questionLocked = false;
    selectedAnswerId = null;
    answerAccepted = false;
    questionFinishedData = null;

    if (questionTimer) {
        clearInterval(questionTimer);
        questionTimer = null;
    }

    showScreen("quizScreen");

    const content = document.getElementById("quizContent");
    const isHost = currentRole === "host";

    content.innerHTML = `
        <div class="quiz-panel">

            <div class="game-heading">
                CODE QUIZ / LIVE ROUND
            </div>

            <div class="quiz-timer" id="quizTimer">
                ${Number(question.time_limit)}
            </div>

            <h1 class="game-title">
                ${escapeHTML(question.text)}
            </h1>

            <div class="answers-grid" id="answersGrid">

                ${question.answers.map(answer => `
                    <button
                        type="button"
                        class="answer-button"
                        data-answer-id="${Number(answer.id)}"
                        ${isHost ? "disabled" : ""}
                    >
                        ${escapeHTML(answer.text)}
                    </button>
                `).join("")}

            </div>

            <p id="answerStatus" class="modal-hint">
                ${isHost
                    ? "HOST MODE — WATCHING"
                    : "CHOOSE YOUR ANSWER"}
            </p>

        </div>
    `;

    // Обработчик на весь блок ответов
    const answersGrid = document.getElementById("answersGrid");

    answersGrid.addEventListener("click", event => {
        const button = event.target.closest(".answer-button");

        if (!button || !answersGrid.contains(button)) return;

        console.log("ANSWER BUTTON CLICKED:", button.dataset.answerId);

        if (isHost) return;

        submitAnswer(
            Number(button.dataset.answerId),
            button
        );
    });

    let remaining = Number(question.time_limit);

    questionTimer = setInterval(() => {
        remaining--;

        const timer = document.getElementById("quizTimer");

        if (timer) {
            timer.textContent = Math.max(remaining, 0);
        }

        if (remaining <= 0) {
            clearInterval(questionTimer);
            questionTimer = null;

            questionLocked = true;

            document.querySelectorAll(".answer-button")
                .forEach(button => {
                    button.disabled = true;
                });

            const status = document.getElementById("answerStatus");

            if (status && !isHost) {
                status.textContent = hasAnswered
                    ? "TIME IS UP — WAITING FOR RESULT"
                    : "TIME'S UP — ANSWERS LOCKED";
            }
        }

    }, 1000);
}


// ===================================
// SUBMIT ANSWER
// ===================================

async function submitAnswer(answerId, selectedButton) {
    if (
        hasAnswered ||
        questionLocked ||
        !currentQuestion ||
        currentRole !== "player"
    ) {
        return;
    }

    const playerId = localStorage.getItem("player_id");

    if (!playerId) {
        console.error("PLAYER ID IS MISSING");
        return;
    }

    hasAnswered = true;
    selectedAnswerId = answerId;
    answerAccepted = false;

    document.querySelectorAll(".answer-button").forEach(button => {
        button.disabled = true;
    });

    selectedButton.classList.add("selected-answer");

    const status = document.getElementById("answerStatus");

    if (status) {
        status.textContent = "ANSWER SUBMITTED";
    }

    try {
        const response = await fetch(
            `${API_URL}/rooms/${encodeURIComponent(currentRoomCode)}/answer?player_id=${encodeURIComponent(playerId)}&question_id=${currentQuestion.id}&answer_id=${answerId}`,
            { method: "POST" }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Could not submit answer");
        }

        answerAccepted = true;

        if (status && !questionLocked) {
            status.textContent = "ANSWER LOCKED — WAITING...";
        }

        // Если результат пришёл раньше ответа сервера,
        // обновляем его после подтверждения
        if (questionFinishedData) {
            finishQuestion(questionFinishedData);
        }

    } catch (error) {
        console.error("ANSWER ERROR:", error);

        if (!questionLocked) {
            hasAnswered = false;
            selectedAnswerId = null;
            answerAccepted = false;

            document.querySelectorAll(".answer-button")
                .forEach(button => {
                    button.disabled = false;
                    button.classList.remove("selected-answer");
                });

            if (status) {
                status.textContent = "ANSWER FAILED — TRY AGAIN";
            }
        }
    }
}


// ===================================
// FINISH QUESTION
// ===================================

function finishQuestion(data) {
    questionFinishedData = data;
    questionLocked = true;

    if (questionTimer) {
        clearInterval(questionTimer);
        questionTimer = null;
    }

    const buttons = document.querySelectorAll(".answer-button");

    buttons.forEach(button => {
        button.disabled = true;

        const buttonAnswerId = Number(button.dataset.answerId);
        const correctAnswerId = Number(data.correct_answer_id);

        if (buttonAnswerId === correctAnswerId) {
            button.classList.add("correct-answer");
        }
    });

    const status = document.getElementById("answerStatus");

    if (!status) return;

    if (currentRole === "host") {
        status.textContent = "CORRECT ANSWER REVEALED";
        return;
    }

    if (!selectedAnswerId) {
        status.textContent = "TIME'S UP — NO ANSWER";
        return;
    }

    if (!answerAccepted) {
        status.textContent = "WAITING FOR ANSWER CONFIRMATION";
        return;
    }

    if (
        Number(selectedAnswerId) ===
        Number(data.correct_answer_id)
    ) {
        status.textContent = "CORRECT!";
    } else {
        status.textContent = "INCORRECT!";
    }
}


// ===================================
// FINAL RESULTS
// ===================================

async function loadResults() {
    if (questionTimer) {
        clearInterval(questionTimer);
        questionTimer = null;
    }

    try {
        const response = await fetch(
            `${API_URL}/rooms/${encodeURIComponent(currentRoomCode)}/leaderboard`
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Could not load leaderboard");
        }

        showScreen("resultsScreen");

        document.getElementById("resultsContent").innerHTML = `
            <div class="results-panel">

                <div class="game-heading">
                    CODE QUIZ / FINAL RESULTS
                </div>

                <h1 class="game-title">
                    THE WINNERS
                </h1>

                <div class="player-list">

                    ${data.leaderboard.map(player => `
                        <div class="player-item">
                            <span>
                                ${player.place}. ${escapeHTML(player.nickname)}
                            </span>

                            <span>
                                ${player.score} PTS
                            </span>
                        </div>
                    `).join("")}

                </div>

            </div>
        `;

    } catch (error) {
        console.error("RESULTS ERROR:", error);
        showError(error.message);
    }
}


// ===================================
// HTML ESCAPE
// ===================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[character];
    });
}