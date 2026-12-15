const tmi = require('tmi.js');
const { Client } = require('pg');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const activeClients = {}; 
const settings = {}; 

const db = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

db.connect()
    .then(() => {
        console.log('База данных успешно подключена.');
        return db.query('CREATE TABLE IF NOT EXISTS participants (id SERIAL PRIMARY KEY, room_id TEXT, username TEXT, timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE(room_id, username))');
    })
    .catch(err => console.error('Ошибка конфигурации БД:', err.message));

function connectToTwitch(channelName) {
    const channel = channelName.toLowerCase().trim();
    if (activeClients[channel]) return;

    if (!settings[channel]) settings[channel] = {};

    const client = new tmi.Client({ channels: [channel] });
    client.connect()
        .then(() => console.log('Бот успешно подключился к чату: ' + channel))
        .catch(console.error);
        
    activeClients[channel] = client;

    client.on('message', (ch, tags, message, self) => {
        if (self) return;
        const targetChannel = ch.replace('#', '');
        const channelSettings = settings[targetChannel];
        const currentCommand = channelSettings?.command || 'розыгрыш';

        if (message.trim().toLowerCase() === currentCommand.toLowerCase()) {
            const username = tags['display-name'] || tags.username;
            
            Object.keys(channelSettings).forEach(roomKey => {
                if (roomKey !== 'command' && roomKey !== 'spinTime' && channelSettings[roomKey] === true) {
                    db.query(
                        'INSERT INTO participants (room_id, username) VALUES ($1, $2) ON CONFLICT DO NOTHING', 
                        [roomKey, username]
                    ).catch(() => {});
                }
            });
        }
    });
}
function esc(value) {
    return String(value).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}
function jsonForScript(value) {
    return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

app.get('/', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html lang="ru">
        <head>
            <title>Twitch Розыгрыши 24/7</title>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎰</text></svg>">
            <style>
                :root { --bg:#09090b; --panel:#111115; --field:#16161e; --line:#1c1c24; --line2:#2a2a35; --text:#efeff1; --dim:#adadb8; --mute:#8a8a98; --v:#a970ff; --v2:#bd85ff; --g:#00ff7f; }
                * { box-sizing: border-box; margin: 0; padding: 0; }
                body { font-family: "Segoe UI", Arial, sans-serif; background: radial-gradient(800px 420px at 50% -10%, rgba(169,112,255,0.16), transparent 70%), var(--bg); color: var(--text); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; line-height: 1.5; }
                .wrap { width: 100%; max-width: 920px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 420px); gap: 28px; align-items: center; }
                .hero h1 { font-size: 38px; line-height: 1.15; margin-bottom: 12px; }
                .hero h1 span { color: var(--v); text-shadow: 0 0 18px rgba(169,112,255,0.4); }
                .hero > p { color: var(--dim); font-size: 16px; margin-bottom: 26px; }
                .steps { list-style: none; display: grid; gap: 14px; }
                .steps li { display: flex; gap: 14px; align-items: flex-start; color: var(--dim); }
                .steps b { flex: none; width: 30px; height: 30px; border-radius: 50%; background: rgba(169,112,255,0.16); border: 1px solid rgba(169,112,255,0.5); color: var(--v); display: grid; place-items: center; font-size: 14px; }
                .steps strong { color: var(--text); display: block; }
                .login-box { background: var(--panel); padding: 32px; border-radius: 16px; box-shadow: 0 0 25px rgba(145,70,255,0.15), 0 8px 32px rgba(0,0,0,0.5); border: 1px solid var(--line); border-top: 4px solid var(--v); }
                .login-box h2 { font-size: 20px; margin-bottom: 4px; }
                .login-box > p { color: var(--dim); font-size: 14px; margin-bottom: 18px; }
                label { display: block; font-size: 13px; font-weight: 600; color: var(--dim); margin: 14px 0 6px; }
                .hint { display: block; color: var(--mute); font-size: 12px; margin-top: 5px; }
                input { width: 100%; padding: 12px 14px; border-radius: 8px; border: 2px solid var(--line2); background: var(--field); color: white; font-size: 16px; transition: 0.2s; }
                input:focus { border-color: var(--v); outline: none; box-shadow: 0 0 10px rgba(169,112,255,0.4); }
                button { width: 100%; background: var(--v); color: white; border: none; padding: 14px; font-size: 16px; font-weight: bold; border-radius: 8px; cursor: pointer; transition: 0.2s; margin-top: 22px; box-shadow: 0 4px 15px rgba(169,112,255,0.3); }
                button:hover { background: var(--v2); transform: translateY(-1px); }
                .note { text-align: center; color: var(--mute); font-size: 12px; margin-top: 14px; }
                @media (max-width: 800px) { body { align-items: flex-start; } .wrap { grid-template-columns: minmax(0, 1fr); } .hero h1 { font-size: 28px; } .login-box { padding: 24px; } }
            </style>
        </head>
        <body>
            <div class="wrap">
                <div class="hero">
                    <h1>Twitch Розыгрыши <span>24/7</span></h1>
                    <p>Бот собирает участников из вашего чата и выбирает победителя рулеткой или колесом удачи.</p>
                    <ol class="steps">
                        <li><b>1</b><div><strong>Откройте комнату</strong>Впишите ник на Твиче и название комнаты справа.</div></li>
                        <li><b>2</b><div><strong>Начните отбор</strong>Зрители пишут в чат ключевое слово и попадают в список.</div></li>
                        <li><b>3</b><div><strong>Запустите розыгрыш</strong>Выберите рулетку или колесо и крутите.</div></li>
                    </ol>
                </div>
                <div class="login-box">
                    <h2>Войти в комнату</h2>
                    <p>Участники сохраняются в базе данных, поэтому комнату можно открыть позже.</p>
                    <form action="/login" method="POST">
                        <label for="twitch_username">Ник стримера на Twitch</label>
                        <input id="twitch_username" type="text" name="twitch_username" placeholder="например: alsushy" required autocomplete="off">
                        <label for="room_name">Название комнаты</label>
                        <input id="room_name" type="text" name="room_name" placeholder="например: main" required autocomplete="off">
                        <span class="hint">Только латинские буквы, цифры, _ и -. Новое имя создаст новую комнату.</span>
                        <button type="submit">Открыть / Создать комнату</button>
                    </form>
                    <div class="note">Нет аккаунта и пароля: вход только по нику</div>
                </div>
            </div>
        </body>
        </html>
    `);
});

app.post('/login', (req, res) => {
    const channel = req.body.twitch_username.toLowerCase().trim();
    const roomName = req.body.room_name.toLowerCase().replace(/[^a-z0-9_-]/g, '').trim();
    if (!channel || !roomName) return res.redirect('/');
    const uniqueRoom = channel + '_' + roomName;
    res.redirect('/streamer/' + channel + '?room=' + uniqueRoom);
});

app.get('/streamer/:channel', (req, res) => {
    const channel = req.params.channel.toLowerCase().trim();
    const room = req.query.room || (channel + '_main');
    const displayRoomName = room.replace(channel + '_', '');
    connectToTwitch(channel);

    if (!settings[channel]) settings[channel] = {};
    if (!settings[channel].command) settings[channel].command = 'розыгрыш';
    if (settings[channel].spinTime === undefined) settings[channel].spinTime = 5;
    if (settings[channel][room] === undefined) settings[channel][room] = false;

    const currentKeyword = settings[channel].command;
    const currentSpinTime = Math.min(90, Math.max(2, Number(settings[channel].spinTime) || 5));
    const isCollecting = settings[channel][room];

    db.query('SELECT username, timestamp FROM participants WHERE room_id = $1 ORDER BY id DESC', [room])
        .then(result => {
            const rows = result.rows;
            const participantsNames = rows.map(r => r.username);

            let tableRows = rows.map((row, index) => 
                '<tr><td>' + (index + 1) + '</td><td>' + esc(row.username) + '</td><td>' + new Date(row.timestamp).toLocaleTimeString() + '</td></tr>'
            ).join('');

            res.send(`
                <!DOCTYPE html>
                <html lang="ru">
                <head>
                    <title>Розыгрыш · ` + esc(channel) + `</title>
                    <meta charset="utf-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1">
                    <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎰</text></svg>">
                    <style>
                        :root { --bg:#070709; --panel:#111115; --panel2:#13131a; --field:#16161e; --line:#1c1c24; --line2:#2a2a35; --text:#efeff1; --dim:#adadb8; --mute:#8a8a98; --v:#a970ff; --v2:#bd85ff; --g:#00ff7f; --r:#ff4a4a; --gold:#ffd700; }
                        * { box-sizing: border-box; }
                        body { font-family: "Segoe UI", Arial, sans-serif; background: var(--bg); color: var(--text); padding: 14px 16px 16px; margin: 0; line-height: 1.45; }
                        .topbar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 14px; padding: 0 4px; }
                        .brand { font-size: 18px; font-weight: 800; color: var(--v); text-shadow: 0 0 10px rgba(169,112,255,0.3); }
                        .crumbs { color: var(--dim); font-size: 14px; }
                        .crumbs b { color: var(--text); }
                        .spacer { flex: 1; }
                        .pill { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 99px; font-size: 13px; font-weight: 700; border: 1px solid; }
                        .pill i { width: 9px; height: 9px; border-radius: 50%; background: currentColor; }
                        .pill.on { color: var(--g); border-color: rgba(0,255,127,0.4); background: rgba(0,255,127,0.08); }
                        .pill.on i { box-shadow: 0 0 10px var(--g); animation: pulse 1.4s infinite; }
                        .pill.off { color: var(--r); border-color: rgba(255,74,74,0.4); background: rgba(255,74,74,0.08); }
                        @keyframes pulse { 50% { opacity: 0.35; } }
                        .back { color: var(--dim); text-decoration: none; font-size: 13px; font-weight: 600; padding: 6px 12px; border: 1px solid var(--line2); border-radius: 8px; transition: 0.2s; }
                        .back:hover { color: white; border-color: var(--v); }
                        .dashboard { display: grid; grid-template-columns: 320px minmax(0, 1fr) 320px; gap: 14px; max-width: 100%; margin: 0 auto; height: calc(100vh - 78px); min-height: 520px; }
                        .panel-box { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 18px; display: flex; flex-direction: column; overflow-y: auto; box-shadow: 0 8px 32px rgba(0,0,0,0.5); }
                        .panel-title { font-size: 14px; font-weight: bold; color: var(--v); margin-bottom: 16px; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid var(--line); padding-bottom: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
                        .panel-title .badge { margin-left: auto; background: rgba(169,112,255,0.16); color: white; border-radius: 99px; padding: 2px 12px; font-size: 14px; letter-spacing: 0; }
                        .block { padding-bottom: 18px; margin-bottom: 18px; border-bottom: 1px solid var(--line); }
                        .block:last-of-type { border-bottom: 0; margin-bottom: 0; }
                        .block-title { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 700; margin-bottom: 14px; }
                        .block-title b { width: 26px; height: 26px; border-radius: 50%; background: rgba(169,112,255,0.18); border: 1px solid rgba(169,112,255,0.5); color: var(--v); display: grid; place-items: center; font-size: 13px; flex: none; }
                        .hint { display: block; color: var(--mute); font-size: 12px; margin-top: 6px; }
                        .form-group { text-align: left; margin-bottom: 14px; }
                        .form-group label { display: block; font-size: 12px; color: var(--dim); margin-bottom: 6px; font-weight: 600; }
                        .form-group textarea, .form-group input, .form-group select, details input, details select { width: 100%; background: var(--field); border: 1px solid var(--line2); color: white; padding: 10px; border-radius: 8px; font-size: 14px; font-family: inherit; transition: 0.2s; }
                        .form-group textarea { resize: vertical; }
                        .form-group input:focus, .form-group select:focus, .form-group textarea:focus, details input:focus, details select:focus { border-color: var(--v); outline: none; box-shadow: 0 0 8px rgba(169,112,255,0.3); }
                        .form-group input:disabled { opacity: 0.6; background: #0c0c10; }
                        details { background: var(--panel2); border: 1px solid var(--line); border-radius: 10px; padding: 12px; }
                        details summary { cursor: pointer; color: var(--dim); font-size: 13px; font-weight: 600; }
                        .tools { background: var(--panel2); border: 1px solid var(--line); border-radius: 10px; padding: 14px; margin-bottom: 14px; }
                        .tools .tools-title { font-size: 12px; font-weight: 700; color: var(--v); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px; }
                        .stats-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 14px; }
                        .stat-card { background: var(--field); border: 1px solid #22222d; padding: 12px 8px; border-radius: 10px; text-align: center; box-shadow: inset 0 0 10px rgba(0,0,0,0.2); min-width: 0; }
                        .stat-card.wide { grid-column: 1 / -1; }
                        .stat-value { font-size: 22px; font-weight: bold; color: var(--g); text-shadow: 0 0 8px rgba(0,255,127,0.3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                        .stat-label { font-size: 11px; color: var(--dim); margin-top: 3px; letter-spacing: 0.4px; }
                        #wheelTimeGroup { display: none; margin-top: 10px; }
                        .btns { display: flex; flex-direction: column; gap: 10px; }
                        button.btn { font-size: 14px; font-weight: bold; padding: 13px; border: none; border-radius: 8px; cursor: pointer; transition: 0.2s; width: 100%; box-shadow: 0 4px 12px rgba(0,0,0,0.2); font-family: inherit; }
                        button.btn:hover { transform: translateY(-1px); }
                        button.btn:disabled { opacity: 0.55; cursor: not-allowed; transform: none; }
                        .btn-start { background: var(--g); color: #070709; }
                        .btn-start:hover { background: #26ff93; box-shadow: 0 0 15px rgba(0,255,127,0.4); }
                        .btn-stop { background: var(--r); color: white; }
                        .btn-stop:hover { background: #ff6666; box-shadow: 0 0 15px rgba(255,74,74,0.4); }
                        .btn-spin { background: var(--v); color: white; }
                        .btn-spin:hover { background: var(--v2); box-shadow: 0 0 15px rgba(169,112,255,0.4); }
                        .btn-clear { background: #22222d; color: var(--dim); border: 1px solid #2d2d3d !important; }
                        .btn-clear:hover { background: #ff3b30; color: white; border-color: #ff3b30 !important; box-shadow: 0 0 15px rgba(255,59,48,0.3); }
                        .danger { margin-top: auto; padding-top: 16px; border-top: 1px solid var(--line); }
                        .animation-panel { min-width: 0; }
                        .animation-panel > .panel-title { flex-shrink: 0; }
                        .winner-box { background: var(--panel2); border: 2px solid #22222d; padding: 22px 20px; margin: 6px auto 16px; border-radius: 14px; width: 100%; max-width: 560px; font-size: 18px; font-weight: bold; color: var(--dim); text-align: center; transition: 0.3s; box-shadow: 0 4px 15px rgba(0,0,0,0.3); }
                        .winner-box.active { border-color: var(--v); color: white; box-shadow: 0 0 28px rgba(169,112,255,0.3); background: linear-gradient(180deg, rgba(169,112,255,0.12), var(--panel2)); }
                        .winner-box span { color: var(--g); font-size: 38px; display: block; margin-top: 8px; text-shadow: 0 0 14px rgba(0,255,127,0.5); font-family: 'Segoe UI Black', Arial, sans-serif; overflow-wrap: anywhere; }
                        .roulette-container { background: var(--panel2); border: 1px solid #1c1c26; padding: 26px 10px; margin: 0 auto; border-radius: 14px; width: 100%; max-width: 560px; position: relative; overflow: hidden; box-shadow: inset 0 0 20px rgba(0,0,0,0.6); }
                        .roulette-container::before, .roulette-container::after { content: ""; position: absolute; top: 0; bottom: 0; width: 70px; z-index: 5; pointer-events: none; }
                        .roulette-container::before { left: 0; background: linear-gradient(90deg, var(--panel2), transparent); }
                        .roulette-container::after { right: 0; background: linear-gradient(270deg, var(--panel2), transparent); }
                        .roulette-wrapper { width: 100%; overflow: hidden; position: relative; height: 130px; display: flex; align-items: center; }
                        .roulette-line { display: flex; position: absolute; left: 0; top: 0; height: 100%; will-change: transform; }
                        .user-card { width: 110px; min-width: 110px; height: 120px; margin: 0 5px; background: var(--field); border: 1px solid #22222d; border-radius: 10px; display: flex; flex-direction: column; align-items: center; justify-content: center; transition: 0.2s; }
                        .user-avatar { width: 46px; height: 46px; border-radius: 50%; background: var(--v); color: white; font-size: 20px; font-weight: bold; display: flex; align-items: center; justify-content: center; margin-bottom: 8px; box-shadow: 0 0 8px rgba(169,112,255,0.4); text-transform: uppercase; }
                        .user-name { font-size: 13px; color: var(--text); max-width: 95px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                        .roulette-pointer { position: absolute; top: 0; left: 50%; transform: translateX(-50%); width: 0; height: 0; border-left: 12px solid transparent; border-right: 12px solid transparent; border-top: 18px solid var(--gold); z-index: 10; filter: drop-shadow(0 0 6px rgba(255,213,0,0.6)); }
                        .wheel-zone { display: none; position: relative; width: min(100%, 720px); aspect-ratio: 1; flex-shrink: 0; margin: 22px auto; }
                        #wheelCanvas { display: block; width: 100%; height: 100%; }
                        canvas { border-radius: 50%; box-shadow: 0 0 30px rgba(0,0,0,0.8), 0 0 15px rgba(169,112,255,0.1); }
                        .pointer { position: absolute; top: -12px; left: 50%; transform: translateX(-50%); width: 0; height: 0; border-left: 18px solid transparent; border-right: 18px solid transparent; border-top: 30px solid var(--v); z-index: 10; filter: drop-shadow(0 0 8px rgba(169,112,255,0.6)); }
                        table { width: 100%; border-collapse: collapse; background: var(--panel2); border-radius: 10px; overflow: hidden; font-size: 13px; }
                        th, td { padding: 11px 10px; border-bottom: 1px solid var(--line); text-align: left; }
                        th { background: var(--field); color: var(--dim); font-weight: 600; text-transform: uppercase; font-size: 11px; letter-spacing: 0.5px; position: sticky; top: 0; }
                        td { color: var(--text); overflow-wrap: anywhere; }
                        td:first-child { color: var(--mute); }
                        td:last-child { color: var(--mute); white-space: nowrap; }
                        tr:hover td { background: rgba(169,112,255,0.05); }
                        .chat-placeholder { margin: auto; color: var(--mute); font-size: 14px; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
                        .chat-placeholder svg { width: 48px; height: 48px; fill: #3a3a48; }
                        .new-participant-row { animation: fadeInRow 0.6s ease-out forwards; }
                        @keyframes fadeInRow { from { opacity: 0; transform: translateY(-8px); background: rgba(169,112,255,0.15); } to { opacity: 1; transform: translateY(0); background: transparent; } }
                        #count, #countTop { transition: transform 0.2s ease; display: inline-block; }
                        .count-bump { transform: scale(1.3); color: var(--g); }
                        @media (max-width: 1100px) { .dashboard { grid-template-columns: 300px minmax(0, 1fr); height: auto; min-height: 0; } .dashboard > .panel-box:last-child { grid-column: 1 / -1; max-height: 420px; } }
                        @media (max-width: 760px) { body { padding: 10px; } .dashboard { grid-template-columns: minmax(0, 1fr); } .panel-box { padding: 16px; overflow: visible; } .animation-panel { grid-row: 1; } .winner-box span { font-size: 28px; } }
                    </style>
                </head>
                <body>
                    <div class="topbar">
                        <span class="brand">🎰 Twitch Розыгрыши</span>
                        <span class="crumbs">Канал <b>@` + esc(channel) + `</b> · комната <b>` + esc(displayRoomName) + `</b></span>
                        <span class="spacer"></span>
                        <span class="pill ` + (isCollecting ? 'on' : 'off') + `"><i></i>` + (isCollecting ? 'Идёт отбор участников' : 'Отбор остановлен') + `</span>
                        <a class="back" href="/">← Сменить комнату</a>
                    </div>
                    <div class="dashboard">
                        <div class="panel-box">
                            <div class="block">
                                <div class="block-title"><b>1</b>Настройки</div>
                                <form id="settingsForm" action="/update-settings/` + esc(channel) + `?room=` + esc(room) + `" method="POST">
                                    <div class="form-group">
                                        <label>Никнейм стримера</label>
                                        <input type="text" value="@` + esc(channel) + `" disabled>
                                    </div>
                                    <div class="form-group">
                                        <label>Ключевое слово для участия</label>
                                        <input type="text" name="command" value="` + esc(currentKeyword) + `" required autocomplete="off">
                                        <span class="hint">Зритель попадает в список, если пишет в чат только это слово.</span>
                                    </div>
                                    <div class="form-group">
                                        <label>Вариант розыгрыша</label>
                                        <select id="drawMode" name="drawMode" onchange="toggleDrawMode()">
                                            <option value="classic">📼 Розыгрыш — Рулетка</option>
                                            <option value="wheel_single">🎡 Колесо удачи (Один прокрут)</option>
                                            <option value="wheel_elimination">🎡 Колесо удачи (На выбывание)</option>
                                        </select>
                                    </div>
                                    <div class="form-group" id="wheelTimeGroup">
                                        <label>Время прокрутки колеса (сек)</label>
                                        <input type="number" id="spinTime" name="spinTime" value="` + currentSpinTime + `" min="2" max="90" step="1" required>
                                        <span class="hint">От 2 до 90 секунд.</span>
                                    </div>
                                    <div id="saveStatus" role="status" class="hint" style="margin-top: 0;">Изменения сохраняются автоматически</div>
                                </form>
                                <div id="wheelParticipantTools" style="display:none; margin-top: 14px;">
                                    <div class="tools">
                                        <div class="tools-title">Участники колеса</div>
                                        <form id="manualParticipantsForm" class="form-group" style="margin-bottom: 0;">
                                            <label for="manualNames">Добавить участников вручную</label>
                                            <textarea id="manualNames" rows="4" placeholder="Каждый участник с новой строки или через запятую" maxlength="30000" required></textarea>
                                            <button type="submit" id="addParticipantsBtn" class="btn btn-spin" style="margin-top:10px">Добавить в колесо</button>
                                            <div id="manualStatus" role="status" style="font-size:13px;color:#adadb8;margin-top:8px"></div>
                                        </form>
                                    </div>
                                    <details>
                                        <summary>Убрать участника из колеса</summary>
                                        <input id="removeSearch" placeholder="Поиск по имени" style="margin-top:10px" aria-label="Поиск участника">
                                        <select id="removeParticipantSelect" aria-label="Участник для удаления" style="margin-top:8px"></select>
                                        <button type="button" id="removeParticipantBtn" class="btn btn-clear" style="margin-top:8px">Убрать выбранного</button>
                                        <div id="removeStatus" role="status" style="font-size:13px;margin-top:8px"></div>
                                    </details>
                                </div>
                            </div>
                            <div class="block">
                                <div class="block-title"><b>2</b>Сбор участников</div>
                                <div class="stats-grid">
                                    <div class="stat-card">
                                        <div class="stat-value" id="countTop">` + rows.length + `</div>
                                        <div class="stat-label">УЧАСТНИКОВ</div>
                                    </div>
                                    <div class="stat-card">
                                        <div class="stat-value" style="color: ` + (isCollecting ? '#00ff7f' : '#ff4a4a') + `; text-shadow: 0 0 8px ` + (isCollecting ? 'rgba(0,255,127,0.3)' : 'rgba(255,74,74,0.3)') + `; font-size: 18px; line-height: 28px;">` + (isCollecting ? 'АКТИВЕН' : 'СТОП') + `</div>
                                        <div class="stat-label">СТАТУС БОТА</div>
                                    </div>
                                    <div class="stat-card wide">
                                        <div id="keywordDisplay" class="stat-value" style="color: #a970ff; text-shadow: 0 0 8px rgba(169,112,255,0.3);">#` + esc(currentKeyword) + `</div>
                                        <div class="stat-label">КЛЮЧ ЧАТА: ЭТО СЛОВО ПИШУТ ЗРИТЕЛИ</div>
                                    </div>
                                </div>
                                <div class="btns">
                                    <form action="/toggle-collection/` + esc(channel) + `?room=` + esc(room) + `" method="POST" style="display:contents;">
                                        <button type="submit" class="btn ` + (isCollecting ? 'btn-stop' : 'btn-start') + `">` + (isCollecting ? '🛑 ОСТАНОВИТЬ ОТБОР' : '🚀 НАЧАТЬ ОТБОР') + `</button>
                                    </form>
                                </div>
                                <span class="hint">Пока отбор идёт, участники добавляются сами.</span>
                            </div>
                            <div class="block">
                                <div class="block-title"><b>3</b>Розыгрыш</div>
                                <div class="btns">
                                    <button class="btn btn-spin" id="mainActionBtn" onclick="runDraw()">🎰 ЗАПУСТИТЬ РОЗЫГРЫШ</button>
                                    <button class="btn btn-spin" id="reDrawBtn" onclick="resetAndReDraw()" style="display:none; background: #ffd700; color: #070709; box-shadow: 0 4px 12px rgba(255,215,0,0.3);">🔄 ПЕРЕИГРАТЬ</button>
                                </div>
                            </div>
                            <div class="danger">
                                <form action="/clear/` + esc(channel) + `?room=` + esc(room) + `" method="POST" onsubmit="return confirm('Очистить комнату?')" style="display:contents;">
                                    <button type="submit" class="btn btn-clear">🗑 Очистить комнату</button>
                                </form>
                            </div>
                        </div>
                        <div class="panel-box animation-panel">
                            <div class="panel-title">🎬 АНИМАЦИЯ РОЗЫГРЫША</div>
                            <div class="winner-box" id="winnerOutput">Победитель еще не выбран</div>
                            <div class="roulette-container" id="rouletteZone">
                                <div class="roulette-pointer"></div>
                                <div class="roulette-wrapper">
                                    <div class="roulette-line" id="rouletteLine"></div>
                                </div>
                            </div>
                            <div class="wheel-zone" id="wheelZone">
                                <div class="pointer"></div>
                                <canvas id="wheelCanvas" width="1440" height="1440"></canvas>
                            </div>
                        </div>
                        <div class="panel-box">
                            <div class="panel-title">👥 УЧАСТНИКИ <span class="badge" id="countBadge"><span id="count">` + rows.length + `</span></span></div>
                            <div style="overflow-y: auto; flex: 1;">
                                <table id="participantsTable">
                                    <thead>
                                        <tr><th style="width: 50px;">#</th><th>НИКНЕЙМ</th><th>ВРЕМЯ</th></tr>
                                    </thead>
                                    <tbody>
                                        ` + tableRows + `
                                    </tbody>
                                </table>
                                <div class="chat-placeholder" id="emptyPlaceholder" style="display: ` + (rows.length === 0 ? 'flex' : 'none') + `; padding-top: 60px;">
                                    <svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>
                                    <div>Участники появятся здесь после написания ключевого слова в чате</div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <script>
                        function escapeHtml(text) {
                            return String(text).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
                        }
                        let participants = ` + jsonForScript(participantsNames) + `;
                        const room = ` + jsonForScript(room) + `;
                        const settingsForm = document.getElementById("settingsForm");
                        const spinTimeInput = document.getElementById("spinTime");
                        const saveStatus = document.getElementById("saveStatus");
                        let saveTimer;
                        let saveQueue = Promise.resolve();
                        let saveVersion = 0;
                        document.getElementById("drawMode").value = ` + jsonForScript(settings[channel].drawMode || 'classic') + `;
                        function scheduleSave(event) {
                            if (event) event.preventDefault();
                            clearTimeout(saveTimer);
                            const version = ++saveVersion;
                            saveStatus.textContent = "Сохранение...";
                            saveTimer = setTimeout(() => {
                                if (!settingsForm.reportValidity()) {
                                    saveStatus.textContent = "Укажите время от 2 до 90 секунд и ключевое слово";
                                    return;
                                }
                                const body = new URLSearchParams(new FormData(settingsForm));
                                // Disabled mode controls are excluded by FormData during a spin.
                                body.set("drawMode", document.getElementById("drawMode").value);
                                saveQueue = saveQueue.catch(() => {}).then(async () => {
                                    try {
                                        const response = await fetch(settingsForm.action, {
                                            method: "POST", headers: {"Accept": "application/json"}, body
                                        });
                                        if (!response.ok) throw new Error("save failed");
                                        const saved = await response.json();
                                        if (version !== saveVersion) return;
                                        document.getElementById("keywordDisplay").textContent = "#" + saved.command;
                                        saveStatus.textContent = "Сохранено";
                                    } catch (error) {
                                        if (version === saveVersion) saveStatus.textContent = "Не удалось сохранить. Измените настройку, чтобы повторить";
                                    }
                                });
                            }, 400);
                        }
                        settingsForm.addEventListener("input", scheduleSave);
                        settingsForm.addEventListener("change", scheduleSave);
                        settingsForm.addEventListener("submit", scheduleSave);
                        const canvas = document.getElementById("wheelCanvas");
                        const ctx = canvas.getContext("2d");
                        const wheelBitmap = document.createElement("canvas");
                        wheelBitmap.width = canvas.width;
                        wheelBitmap.height = canvas.height;
                        const bitmapCtx = wheelBitmap.getContext("2d");
                        let cachedRoster = "";
                        let addingParticipants = false;
                        let currentAngle = 0;
                        let eliminationParticipants = null;
                        let isDrawing = false;

                        function toggleDrawMode() {
                            if (isDrawing) return;
                            const mode = document.getElementById("drawMode").value;
                            const wheelZone = document.getElementById("wheelZone");
                            const rouletteZone = document.getElementById("rouletteZone");
                            const wheelTimeGroup = document.getElementById("wheelTimeGroup");
                            const btn = document.getElementById("mainActionBtn");
                            document.getElementById("wheelParticipantTools").style.display = mode.startsWith("wheel") ? "block" : "none";
                            refreshRemovalOptions();
                            if (mode === "classic") {
                                rouletteZone.style.display = "block";
                                wheelZone.style.display = "none";
                                wheelTimeGroup.style.display = "none";
                                btn.innerText = "🎰 ЗАПУСТИТЬ РОЗЫГРЫШ";
                                buildRouletteLine();
                            } else {
                                rouletteZone.style.display = "none";
                                wheelZone.style.display = "block";
                                wheelTimeGroup.style.display = "block";
                                btn.innerText = "🎡 ЗАПУСТИТЬ РОЗЫГРЫШ";
                                drawWheel();
                            }
                        }

                        function buildRouletteLine() {
                            const line = document.getElementById("rouletteLine");
                            line.innerHTML = "";
                            line.style.transition = "none";
                            line.style.transform = "translateX(0px)";
                            if (participants.length === 0) {
                                line.innerHTML = '<div style="padding: 50px; color:#adadb8; width:100%; text-align:center;">Лента пуста, ждем участников...</div>';
                                return;
                            }
                            // Keep a bounded, fully populated track, independent of roster size.
                            const list = Array.from({length: 90}, (_, index) => participants[index % participants.length]);
                            list.forEach(name => {
                                const card = document.createElement("div");
                                card.className = "user-card";
                                const avatar = document.createElement("div");
                                avatar.className = "user-avatar";
                                avatar.textContent = name.charAt(0);
                                const label = document.createElement("div");
                                label.className = "user-name";
                                label.textContent = name;
                                card.appendChild(avatar);
                                card.appendChild(label);
                                line.appendChild(card);
                            });
                        }

                        function drawWheel(roster = participants) {
                            const len = roster.length;
                            const size = 720, center = size / 2, radius = center - 6;
                            const rosterKey = JSON.stringify(roster);
                            if (cachedRoster !== rosterKey) {
                                bitmapCtx.setTransform(2, 0, 0, 2, 0, 0);
                                bitmapCtx.clearRect(0, 0, size, size);
                            if (len === 0) {
                                bitmapCtx.fillStyle = "#16161e";
                                bitmapCtx.beginPath(); bitmapCtx.arc(center, center, radius, 0, 2 * Math.PI); bitmapCtx.fill();
                                bitmapCtx.fillStyle = "#adadb8"; bitmapCtx.font = "20px Segoe UI"; bitmapCtx.textAlign = "center";
                                bitmapCtx.fillText("Колесо пустое", center, center);

                            }
                            const arc = (2 * Math.PI) / len;
                            const colors = ["#823fff", "#292338", "#a970ff", "#383047"];
                            for (let i = 0; i < len; i++) {
                                const angle = i * arc;
                                bitmapCtx.fillStyle = colors[i % colors.length];
                                bitmapCtx.beginPath(); bitmapCtx.moveTo(center, center); bitmapCtx.arc(center, center, radius, angle, angle + arc); bitmapCtx.closePath(); bitmapCtx.fill();
                                bitmapCtx.save(); bitmapCtx.fillStyle = "#ffffff"; bitmapCtx.translate(center, center); bitmapCtx.rotate(angle + arc / 2);
                                bitmapCtx.font = "600 18px Segoe UI"; bitmapCtx.textAlign = "right";
                                let text = roster[i]; if (text.length > 20) text = text.substring(0, 18) + "...";
                                bitmapCtx.fillText(text, radius - 24, 6, radius - 86);
                                bitmapCtx.restore();
                            }
                                cachedRoster = rosterKey;
                            }
                            ctx.setTransform(2, 0, 0, 2, 0, 0);
                            ctx.save();
                            ctx.translate(center, center);
                            ctx.rotate(currentAngle % (2 * Math.PI));
                            ctx.drawImage(wheelBitmap, -center, -center, size, size);
                            ctx.restore();
                            if (!len) return;
                            // A fixed, clean hub hides the crowded junction of sector tips.
                            ctx.beginPath(); ctx.arc(center, center, 44, 0, 2 * Math.PI);
                            ctx.fillStyle = "#17131f"; ctx.fill();
                            ctx.lineWidth = 4; ctx.strokeStyle = "#c5a3ff"; ctx.stroke();
                            ctx.beginPath(); ctx.arc(center, center, 11, 0, 2 * Math.PI);
                            ctx.fillStyle = "#a970ff"; ctx.fill();
                        }

                        function resetAndReDraw() {
                            if (isDrawing) return;
                            const line = document.getElementById("rouletteLine");
                            const winnerBox = document.getElementById("winnerOutput");
                            const reBtn = document.getElementById("reDrawBtn");
                            const mainBtn = document.getElementById("mainActionBtn");
                            if (document.getElementById("drawMode").value === "wheel_elimination") {
                                if (participants.length !== 1 || !eliminationParticipants) return;
                                participants = [...eliminationParticipants];
                                updateEliminationParticipants();
                                drawWheel();
                            }
                            line.style.transition = "none";
                            line.style.transform = "translateX(0px)";
                            winnerBox.className = "winner-box";
                            winnerBox.innerText = "Переигровка запущенна...";
                            reBtn.style.display = "none";
                            mainBtn.style.display = "block";
                            mainBtn.disabled = true;
                            isDrawing = true;
                            setTimeout(() => { isDrawing = false; mainBtn.disabled = false; runDraw(); }, 1200);
                        }
                        function updateEliminationParticipants() {
                            refreshRemovalOptions();
                            document.getElementById("count").innerText = participants.length;
                            document.getElementById("countTop").innerText = participants.length;
                            const tbody = document.querySelector("#participantsTable tbody");
                            tbody.innerHTML = "";
                            participants.forEach((name, index) => {
                                const tr = document.createElement("tr");
                                [index + 1, name, "—"].forEach(value => {
                                    const td = document.createElement("td");
                                    td.textContent = value;
                                    tr.appendChild(td);
                                });
                                tbody.appendChild(tr);
                            });
                        }
                        function runDraw() {
                            if (participants.length === 0) return alert("Участников ещё нет!");
                            const mode = document.getElementById("drawMode").value;
                            const winnerBox = document.getElementById("winnerOutput");
                            const mainBtn = document.getElementById("mainActionBtn");
                            const reBtn = document.getElementById("reDrawBtn");
                            if (isDrawing || addingParticipants || mainBtn.disabled) return;
                            isDrawing = true;
                            mainBtn.disabled = true;
                            reBtn.style.display = "none";
                            document.getElementById("drawMode").disabled = true;
                            if (mode === "wheel_elimination" && !eliminationParticipants) {
                                eliminationParticipants = [...participants];
                            }

                            if (mode === "classic") {
                                const rouletteSpinTime = 6000;
                                buildRouletteLine();
                                const line = document.getElementById("rouletteLine");
                                const winner = participants[Math.floor(Math.random() * participants.length)];
                                const target = line.children[84];
                                target.children[0].textContent = winner.charAt(0);
                                target.children[1].textContent = winner;
                                const centerOffset = line.parentElement.clientWidth / 2;
                                const finalTranslate = centerOffset - (target.offsetLeft + target.offsetWidth / 2);
                                let started = null;
                                let finished = false;
                                function animateRoulette(timestamp) {
                                    if (finished) return;
                                    if (started === null) started = timestamp;
                                    const progress = Math.min(1, (timestamp - started) / rouletteSpinTime);
                                    const eased = 1 - Math.pow(1 - progress, 3);
                                    line.style.transform = "translate3d(" + finalTranslate * eased + "px,0,0)";
                                    if (progress < 1) {
                                        requestAnimationFrame(animateRoulette);
                                        return;
                                    }
                                    finished = true;
                                    isDrawing = false;
                                    mainBtn.disabled = false;
                                    document.getElementById("drawMode").disabled = false;
                                    mainBtn.style.display = "none";
                                    reBtn.style.display = "block";
                                    winnerBox.className = "winner-box active";
                                    winnerBox.textContent = "ПОБЕДИТЕЛЬ: " + winner;
                                }
                                requestAnimationFrame(animateRoulette);
                            } else {
                                const wheelSpinTime = Math.min(90, Math.max(2, Number(spinTimeInput.value) || 5)) * 1000;
                                // Keep the exact same roster for the entire animation.
                                const roundParticipants = [...participants];
                                let startTime = null;
                                let roundFinished = false;
                                const startAngle = currentAngle;
                                const totalRotation = Math.PI * 2 * (wheelSpinTime / 1000 * 0.30 + Math.random() * 0.15);
                                function animate(timestamp) {
                                    if (roundFinished) return;
                                    if (startTime === null) startTime = timestamp;
                                    const progress = timestamp - startTime;
                                    const durationProgress = Math.min(progress / wheelSpinTime, 1);
                                    const easeOut = 1 - Math.pow(1 - durationProgress, 3);
                                    currentAngle = startAngle + easeOut * totalRotation;
                                    drawWheel(roundParticipants);
                                    if (progress < wheelSpinTime) {
                                        requestAnimationFrame(animate);
                                    } else {
                                        roundFinished = true;
                                        isDrawing = false;
                                        currentAngle %= 2 * Math.PI;
                                        mainBtn.disabled = false;
                                        document.getElementById("drawMode").disabled = false;
                                        mainBtn.style.display = "none";
                                        reBtn.style.display = "block"; 
                                        const arc = (2 * Math.PI) / participants.length;
                                        let normalizedAngle = (1.5 * Math.PI - currentAngle) % (2 * Math.PI);
                                        if (normalizedAngle < 0) normalizedAngle += 2 * Math.PI;
                                        const winnerIndex = Math.floor(normalizedAngle / arc) % participants.length;
                                        const winner = participants[winnerIndex];
                                        winnerBox.className = "winner-box active";
                                        if (mode === "wheel_elimination" && participants.length > 1) {
                                            winnerBox.innerHTML = "❌ ВЫБЫЛ ИЗ КОЛЕСА: <span>" + escapeHtml(winner) + "</span>";
                                            participants.splice(winnerIndex, 1);
                                            updateEliminationParticipants();
                                            drawWheel();
                                            if (participants.length === 1) {
                                                winnerBox.innerHTML += "<br>ФИНАЛЬНЫЙ ЧЕМПИОН: <span>" + escapeHtml(participants[0]) + "</span>";
                                            } else {
                                                mainBtn.style.display = "block";
                                                mainBtn.innerText = "СЛЕДУЮЩИЙ ПРОКРУТ";
                                                reBtn.style.display = "none";
                                            }
                                        } else {
                                            winnerBox.innerHTML = "🎉 ПОБЕДИТЕЛЬ: <span>" + escapeHtml(winner) + "</span> 🎉";
                                            if (mode === "wheel_elimination") {
                                                winnerBox.innerHTML = "🏆 ФИНАЛЬНЫЙ ЧЕМПИОН: <span>" + escapeHtml(winner) + "</span> 🏆";
                                            }
                                        }
                                    }
                                }
                                requestAnimationFrame(animate);
                            }
                        }

                        function refreshRemovalOptions() {
                            const select = document.getElementById("removeParticipantSelect");
                            const search = (document.getElementById("removeSearch").value || "").toLowerCase();
                            select.innerHTML = "";
                            participants.filter(name => name.toLowerCase().includes(search)).forEach(name => {
                                const option = document.createElement("option");
                                option.value = name;
                                option.textContent = name;
                                select.appendChild(option);
                            });
                        }
                        document.getElementById("removeSearch").addEventListener("input", refreshRemovalOptions);
                        document.getElementById("removeParticipantBtn").addEventListener("click", async () => {
                            const status = document.getElementById("removeStatus");
                            if (!document.getElementById("drawMode").value.startsWith("wheel")) return;
                            if (isDrawing || addingParticipants) { status.textContent = "Дождитесь остановки колеса"; return; }
                            const name = document.getElementById("removeParticipantSelect").value;
                            if (!name) return;
                            addingParticipants = true;
                            status.textContent = "Удаление...";
                            try {
                                const response = await fetch("/api/participants/" + encodeURIComponent(room) + "/remove", {
                                    method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({name})
                                });
                                const result = await response.json();
                                if (!response.ok) throw new Error(result.error || "Не удалось удалить участника");
                                participants = participants.filter(item => item !== name);
                                if (eliminationParticipants) eliminationParticipants = eliminationParticipants.filter(item => item !== name);
                                updateEliminationParticipants();
                                drawWheel();
                                document.getElementById("emptyPlaceholder").style.display = participants.length ? "none" : "flex";
                                document.getElementById("reDrawBtn").style.display = "none";
                                document.getElementById("mainActionBtn").style.display = "block";
                                document.getElementById("winnerOutput").textContent = "Состав обновлён";
                                status.textContent = "Участник удалён";
                            } catch (error) { status.textContent = error.message; }
                            finally { addingParticipants = false; }
                        });
                        document.getElementById("manualParticipantsForm").addEventListener("submit", async event => {
                            event.preventDefault();
                            if (!document.getElementById("drawMode").value.startsWith("wheel")) return;
                            const status = document.getElementById("manualStatus");
                            if (isDrawing || addingParticipants) {
                                status.textContent = "Дождитесь остановки колеса";
                                return;
                            }
                            const input = document.getElementById("manualNames");
                            const names = input.value.split(/[\\n,;]+/).map(name => name.trim()).filter(Boolean);
                            if (!names.length) return;
                            addingParticipants = true;
                            const button = document.getElementById("addParticipantsBtn");
                            button.disabled = true;
                            status.textContent = "Добавление...";
                            try {
                                const response = await fetch("/api/participants/" + encodeURIComponent(room), {
                                    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({names})
                                });
                                const result = await response.json();
                                if (!response.ok) throw new Error(result.error || "Не удалось добавить участников");
                                participants = result.participants;
                                eliminationParticipants = null;
                                updateEliminationParticipants();
                                document.getElementById("emptyPlaceholder").style.display = participants.length ? "none" : "flex";
                                document.getElementById("reDrawBtn").style.display = "none";
                                document.getElementById("mainActionBtn").style.display = "block";
                                document.getElementById("winnerOutput").textContent = "Состав обновлён. Можно запускать розыгрыш";
                                toggleDrawMode();
                                input.value = "";
                                status.textContent = "Участники добавлены. Повторы пропущены";
                            } catch (error) {
                                status.textContent = error.message;
                            } finally {
                                addingParticipants = false;
                                button.disabled = false;
                            }
                        });
                        setInterval(() => {
                            const mode = document.getElementById("drawMode").value;
                            if (isDrawing || addingParticipants || (mode === 'wheel_elimination' && eliminationParticipants)) return;
                            fetch("/api/participants/" + room).then(res => res.json()).then(data => {
                                if (isDrawing || addingParticipants || document.getElementById("drawMode").value !== mode) return;
                                if (data.length !== participants.length) {
                                    const isNewAdded = data.length > participants.length;
                                    participants = data;
                                    refreshRemovalOptions();
                                    const countEl = document.getElementById("count");
                                    const countTopEl = document.getElementById("countTop");
                                    const placeholder = document.getElementById("emptyPlaceholder");
                                    countEl.innerText = participants.length;
                                    countTopEl.innerText = participants.length;
                                    if(participants.length > 0) placeholder.style.display = "none";
                                    else placeholder.style.display = "flex";
                                    countEl.classList.add("count-bump");
                                    countTopEl.classList.add("count-bump");
                                    setTimeout(() => {
                                        countEl.classList.remove("count-bump");
                                        countTopEl.classList.remove("count-bump");
                                    }, 200);
                                    const tbody = document.querySelector("#participantsTable tbody");
                                    tbody.innerHTML = "";
                                    fetch("/api/participants-full/" + room).then(r => r.json()).then(fullList => {
                                        fullList.forEach((row, index) => {
                                            const tr = document.createElement("tr");
                                            if (isNewAdded && index < (data.length - participants.length)) {
                                                tr.className = "new-participant-row";
                                            }
                                            [index + 1, row.username, new Date(row.timestamp).toLocaleTimeString()].forEach(value => {
                                                const td = document.createElement("td");
                                                td.textContent = value;
                                                tr.appendChild(td);
                                            });
                                            tbody.appendChild(tr);
                                        });
                                    });
                                    if (mode === "classic") buildRouletteLine();
                                    if (mode.startsWith("wheel")) drawWheel();
                                }
                            });
                        }, 1000);
                        setTimeout(() => toggleDrawMode(), 200);
                    </script>
                </body>
                </html>
            `);
        })
        .catch(err => res.status(500).send(err.message));
});

app.post('/api/participants/:room', async (req, res) => {
    const names = req.body.names;
    if (!Array.isArray(names) || !names.length || names.length > 500 ||
        names.some(name => typeof name !== 'string' || !name.trim() || name.length > 60 || !/^[\p{L}\p{N}_ .@-]+$/u.test(name))) {
        return res.status(400).json({error: 'Введите до 500 имён (до 60 символов): буквы, цифры, пробел, _, -, точка или @'});
    }
    try {
        await db.query('INSERT INTO participants (room_id, username) SELECT $1, name FROM unnest($2::text[]) AS name ON CONFLICT DO NOTHING',
            [req.params.room, [...new Set(names.map(name => name.trim()))]]);
        const result = await db.query('SELECT username FROM participants WHERE room_id = $1 ORDER BY id DESC', [req.params.room]);
        res.json({participants: result.rows.map(row => row.username)});
    } catch (error) {
        res.status(503).json({error: 'Не удалось сохранить участников. Проверьте подключение к базе данных'});
    }
});

app.post('/api/participants/:room/remove', async (req, res) => {
    const name = req.body.name;
    if (typeof name !== 'string' || !name.trim() || name.length > 60) return res.status(400).json({error: 'Выберите участника'});
    try {
        await db.query('DELETE FROM participants WHERE room_id = $1 AND username = $2', [req.params.room, name]);
        res.json({ok: true});
    } catch (error) {
        res.status(503).json({error: 'Не удалось удалить участника. Проверьте подключение к базе данных'});
    }
});

app.get('/api/participants/:room' , (req, res) => {
    const room = req.params.room;
    db.query('SELECT username FROM participants WHERE room_id = $1 ORDER BY id DESC', [room])
        .then(result => res.json(result.rows.map(r => r.username)))
        .catch(() => res.json([]));
});

app.get('/api/participants-full/:room', (req, res) => {
    const room = req.params.room;
    db.query('SELECT username, timestamp FROM participants WHERE room_id = $1 ORDER BY id DESC', [room])
        .then(result => res.json(result.rows))
        .catch(() => res.json([]));
});

app.post('/toggle-collection/:channel', (req, res) => {
    const channel = req.params.channel.toLowerCase().trim();
    const room = req.query.room;
    if (!settings[channel]) settings[channel] = {};
    settings[channel][room] = !settings[channel][room];
    res.redirect('/streamer/' + channel + '?room=' + room);
});

app.post('/update-settings/:channel', (req, res) => {
    const channel = req.params.channel.toLowerCase().trim();
    const room = req.query.room;
    if (!settings[channel]) settings[channel] = {};
    const spinTime = Number(req.body.spinTime);
    if (req.body.spinTime !== undefined && (!Number.isInteger(spinTime) || spinTime < 2 || spinTime > 90)) {
        return res.status(400).json({ error: 'Время должно быть целым числом от 2 до 90 секунд' });
    }
    if (typeof req.body.command === 'string' && req.body.command.trim()) settings[channel].command = req.body.command.trim();
    if (req.body.spinTime !== undefined) settings[channel].spinTime = spinTime;
    if (['classic', 'wheel_single', 'wheel_elimination'].includes(req.body.drawMode)) settings[channel].drawMode = req.body.drawMode;
    if (req.get('Accept') === 'application/json') return res.json({ command: settings[channel].command || 'розыгрыш', spinTime: settings[channel].spinTime || 5 });
    res.redirect('/streamer/' + channel + '?room=' + room);
});

app.post('/clear/:channel', (req, res) => {
    const channel = req.params.channel.toLowerCase().trim();
    const room = req.query.room;
    db.query('DELETE FROM participants WHERE room_id = $1', [room])
        .then(() => res.redirect('/streamer/' + channel + '?room=' + room))
        .catch(() => res.redirect('/streamer/' + channel + '?room=' + room));
});

app.listen(PORT, '0.0.0.0', () => console.log(`Сервер запущен на порту ${PORT}`));
