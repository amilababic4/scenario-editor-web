const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
const cors = require("cors");
app.use(cors());

const DATA_DIR = path.join(__dirname, 'data');
const SCENARIOS_DIR = path.join(DATA_DIR, 'scenarios');
const DELTAS_FILE = path.join(DATA_DIR, 'deltas.json');

// RAM lockovi (DOZVOLJENO po zadatku)
const lineLocks = {};        // userId -> { scenarioId, lineId }
const characterLocks = {};  // scenarioId -> { characterName: userId }

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(SCENARIOS_DIR)) fs.mkdirSync(SCENARIOS_DIR);
if (!fs.existsSync(DELTAS_FILE)) fs.writeFileSync(DELTAS_FILE, '[]');

//pomocne funk
function scenarioPath(id) {
    return path.join(SCENARIOS_DIR, `scenario-${id}.json`);
}

function loadScenario(id) {
    const p = scenarioPath(id);
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function saveScenario(scenario) {
    fs.writeFileSync(scenarioPath(scenario.id), JSON.stringify(scenario, null, 2));
}

function loadDeltas() {
    return JSON.parse(fs.readFileSync(DELTAS_FILE, 'utf8'));
}

function saveDeltas(deltas) {
    fs.writeFileSync(DELTAS_FILE, JSON.stringify(deltas, null, 2));
}

function now() {
    return Math.floor(Date.now() / 1000);
}

//novi scenario

app.post('/api/scenarios', (req, res) => {
    const title = req.body.title?.trim() || "Neimenovani scenarij";

    const ids = fs.readdirSync(SCENARIOS_DIR)
        .map(f => parseInt(f.match(/\d+/)))
        .filter(Boolean);

    const id = ids.length ? Math.max(...ids) + 1 : 1;

    const scenario = {
        id,
        title,
        content: [{ lineId: 1, nextLineId: null, text: "" }]
    };

    saveScenario(scenario);
    res.status(200).json(scenario);
});


app.post('/api/scenarios/:scenarioId/lines/:lineId/lock', (req, res) => {
    const { userId } = req.body;
    const scenarioId = Number(req.params.scenarioId);
    const lineId = Number(req.params.lineId);

    const scenario = loadScenario(scenarioId);
    if (!scenario) return res.status(404).json({ message: "Scenario ne postoji!" });

    const line = scenario.content.find(l => l.lineId === lineId);
    if (!line) return res.status(404).json({ message: "Linija ne postoji!" });

    // Ako je zaključana od drugog
    for (const uid in lineLocks) {
        if (lineLocks[uid].scenarioId === scenarioId &&
            lineLocks[uid].lineId === lineId &&
            Number(uid) !== userId) {
            return res.status(409).json({ message: "Linija je vec zakljucana!" });
        }
    }

    // Otključaj prethodnu
    delete lineLocks[userId];

    lineLocks[userId] = { scenarioId, lineId };
    res.json({ message: "Linija je uspjesno zakljucana!" });
});


//helper za prelamanja

function wrapText(text) {
    const words = text.match(/[A-Za-zÀ-ž]+(?:[-'][A-Za-zÀ-ž]+)*/g) || [];
    const lines = [];
    for (let i = 0; i < words.length; i += 20) {
        lines.push(words.slice(i, i + 20).join(' '));
    }
    return lines.length ? lines : [""];
}

app.put('/api/scenarios/:scenarioId/lines/:lineId', (req, res) => {
    const { userId, newText } = req.body;
    if (!Array.isArray(newText) || newText.length === 0)
        return res.status(400).json({ message: "Niz new_text ne smije biti prazan!" });

    const scenarioId = Number(req.params.scenarioId);
    const lineId = Number(req.params.lineId);

    const scenario = loadScenario(scenarioId);
    if (!scenario) return res.status(404).json({ message: "Scenario ne postoji!" });

    const idx = scenario.content.findIndex(l => l.lineId === lineId);
    if (idx === -1) return res.status(404).json({ message: "Linija ne postoji!" });

    const lock = lineLocks[userId];
    if (!lock || lock.lineId !== lineId || lock.scenarioId !== scenarioId)
        return res.status(409).json({ message: "Linija je vec zakljucana!" });

    delete lineLocks[userId];

    const originalNext = scenario.content[idx].nextLineId;
    let nextId = Math.max(...scenario.content.map(l => l.lineId)) + 1;

    const newLines = [];
    newText.forEach(t => wrapText(t).forEach(w =>
        newLines.push({ lineId: nextId++, nextLineId: null, text: w })
    ));

    scenario.content[idx].text = newLines.shift().text;
    scenario.content[idx].nextLineId = newLines.length ? newLines[0].lineId : originalNext;

    for (let i = 0; i < newLines.length; i++) {
        newLines[i].nextLineId = newLines[i + 1]?.lineId || originalNext;
    }

    scenario.content.splice(idx + 1, 0, ...newLines);
    saveScenario(scenario);

    const deltas = loadDeltas();
    deltas.push({
        scenarioId,
        type: "line_update",
        lineId,
        nextLineId: scenario.content[idx].nextLineId,
        content: scenario.content[idx].text,
        timestamp: now()
    });
    saveDeltas(deltas);

    res.json({ message: "Linija je uspjesno azurirana!" });
});


app.post('/api/scenarios/:scenarioId/characters/lock', (req, res) => {
    const { userId, characterName } = req.body;
    const scenarioId = Number(req.params.scenarioId);

    if (!loadScenario(scenarioId))
        return res.status(404).json({ message: "Scenario ne postoji!" });

    characterLocks[scenarioId] ??= {};
    if (characterLocks[scenarioId][characterName])
        return res.status(409).json({ message: "Konflikt! Ime lika je vec zakljucano!" });

    characterLocks[scenarioId][characterName] = userId;
    res.json({ message: "Ime lika je uspjesno zakljucano!" });
});

app.post('/api/scenarios/:scenarioId/characters/update', (req, res) => {
    const { userId, oldName, newName } = req.body;
    const scenarioId = Number(req.params.scenarioId);

    const scenario = loadScenario(scenarioId);
    if (!scenario) return res.status(404).json({ message: "Scenario ne postoji!" });

    if (characterLocks[scenarioId]?.[oldName] !== userId)
        return res.status(409).json({ message: "Konflikt!" });

    scenario.content.forEach(l => {
        l.text = l.text.replaceAll(oldName, newName);
    });

    delete characterLocks[scenarioId][oldName];
    saveScenario(scenario);

    const deltas = loadDeltas();
    deltas.push({ scenarioId, type: "char_rename", oldName, newName, timestamp: now() });
    saveDeltas(deltas);

    res.json({ message: "Ime lika je uspjesno promijenjeno!" });
});


app.get('/api/scenarios/:scenarioId/deltas', (req, res) => {
    const scenarioId = Number(req.params.scenarioId);
    if (!loadScenario(scenarioId))
        return res.status(404).json({ message: "Scenario ne postoji!" });

    const since = Number(req.query.since || 0);
    const deltas = loadDeltas()
        .filter(d => d.scenarioId === scenarioId && d.timestamp > since)
        .sort((a, b) => a.timestamp - b.timestamp);

    res.json({ deltas });
});


app.get('/api/scenarios/:scenarioId', (req, res) => {
    const scenario = loadScenario(Number(req.params.scenarioId));
    if (!scenario) return res.status(404).json({ message: "Scenario ne postoji!" });
    res.json(scenario);
});


app.listen(3000, () => console.log("API radi na http://localhost:3000"));



