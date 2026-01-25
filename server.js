const express = require("express");
const cors = require("cors");
const { Op } = require("sequelize");

const {
    sequelize,
    Scenario,
    Line,
    Delta,
    Checkpoint
} = require("./models");

const app = express();
app.use(express.json());
app.use(cors());

//lock
const lineLocks = {};
const lineLockedBy = {};
const characterLocks = {};

// inicijalziacija baze kao za s3
async function init() {
    await sequelize.sync({ force: true });

    const scenario = await Scenario.create({
        id: 1,
        title: "Potraga za izgubljenim ključem"
    });

    const lines = [
        {
            lineId: 1,
            nextLineId: 2,
            text: "NARATOR: Sunce ALICIA je polako zalazilo nad starim gradom."
        },
        {
            lineId: 2,
            nextLineId: 3,
            text: "ALICE: Jesi li siguran da je ključ ostao u biblioteci?"
        },
        {
            lineId: 3,
            nextLineId: 4,
            text: "BOB: To je posljednje mjesto gdje sam ga vidio prije nego što je pala noć."
        },
        {
            lineId: 4,
            nextLineId: 5,
            text: "ALICE: Moramo požuriti prije nego što čuvar zaključa glavna vrata."
        },
        {
            lineId: 5,
            nextLineId: 6,
            text: "BOB: Čekaj, čuješ li taj zvuk iza polica?"
        },
        {
            lineId: 6,
            nextLineId: null,
            text: "NARATOR: Iz sjene se polako pojavila nepoznata figura."
        }
    ];

    for (const l of lines) {
        await Line.create({
            scenarioId: scenario.id,
            lineId: l.lineId,
            text: l.text,
            nextLineId: l.nextLineId
        });
    }

    console.log("Baza inicijalizovana sa scenario-1.json");
}
init();

//create scenatrio
app.post("/api/scenarios", async (req, res) => {
    const { title } = req.body;

    if (!title || title.trim() === "") {
        return res.status(400).json({ message: "Naslov scenarija je obavezan" });
    }

    const scenario = await Scenario.create({ title });

    res.status(200).json({
        id: scenario.id,
        title: scenario.title
    });
});

app.get("/api/scenarios/:scenarioId", async (req, res) => {
    const scenario = await Scenario.findByPk(req.params.scenarioId);
    if (!scenario) return res.status(404).json({ message: "Scenario ne postoji" });

    const lines = await Line.findAll({
        where: { scenarioId: scenario.id },
        order: [["lineId", "ASC"]]
    });

    res.json({
        id: scenario.id,
        title: scenario.title,
        content: lines.map(l => ({
            lineId: l.lineId,
            text: l.text,
            nextLineId: l.nextLineId
        }))
    });
});

//lock line
app.post("/api/scenarios/:scenarioId/lines/:lineId/lock", (req, res) => {
    const { userId } = req.body;
    const lineId = Number(req.params.lineId);

    if (lineLockedBy[lineId] && lineLockedBy[lineId] !== userId) {
        return res.status(409).json({ message: "Linija je vec zakljucana" });
    }

    if (lineLocks[userId] && lineLocks[userId] !== lineId) {
        delete lineLockedBy[lineLocks[userId]];
    }

    lineLocks[userId] = lineId;
    lineLockedBy[lineId] = userId;

    res.json({ message: "Linija uspjesno zakljucana" });
});

//upade i prelamanje linije
app.put("/api/scenarios/:scenarioId/lines/:lineId", async (req, res) => {
    const { userId, newText } = req.body;
    const scenarioId = Number(req.params.scenarioId);
    let lineId = Number(req.params.lineId);

    // PROVJERA LOCKA
    if (lineLockedBy[lineId] !== userId) {
        return res.status(409).json({ message: "Linija je vec zakljucana" });
    }

    const words = newText[0].split(" ");
    const chunks = [];

    while (words.length) {
        chunks.push(words.splice(0, 20).join(" "));
    }


    await Line.destroy({
        where: {
            scenarioId,
            lineId: { [Op.gte]: lineId }
        }
    });


    for (let i = 0; i < chunks.length; i++) {

        await Line.create({
            scenarioId,
            lineId: lineId,
            text: chunks[i],
            nextLineId: chunks[i + 1] ? lineId + 1 : null
        });

        await Delta.create({
            scenarioId,
            type: "line_update",
            lineId: lineId,
            nextLineId: chunks[i + 1] ? lineId + 1 : null,
            content: chunks[i],
            timestamp: Math.floor(Date.now() / 1000)
        });

        lineId++;
    }

    res.json({ message: "Linija uspjesno azurirana" });
});

//update lika 
app.post("/api/scenarios/:scenarioId/characters/update", async (req, res) => {
    const { userId, oldName, newName } = req.body;
    const scenarioId = Number(req.params.scenarioId);

    const lock = characterLocks[scenarioId];
    if (!lock || lock.userId !== userId || lock.characterName !== oldName) {
        return res.status(409).json({ message: "Nemas pravo izmjene" });
    }

    const lines = await Line.findAll({ where: { scenarioId } });
    const regex = new RegExp(`\\b${oldName}\\b`, "g");

    let replaced = false;

    for (let line of lines) {
        if (regex.test(line.text)) {
            line.text = line.text.replace(regex, newName);
            replaced = true;
            await line.save();
        }
    }

    await Delta.create({
        scenarioId,
        type: "char_rename",
        oldName,
        newName,
        timestamp: Math.floor(Date.now() / 1000)
    });

    delete characterLocks[scenarioId];
    res.json({ message: "Ime uspjesno promijenjeno" });
});

//get deltas
app.get("/api/scenarios/:scenarioId/deltas", async (req, res) => {
    const since = Number(req.query.since);

    const deltas = await Delta.findAll({
        where: {
            scenarioId: req.params.scenarioId,
            timestamp: { [Op.gt]: since }
        }
    });

    res.json({ deltas });
});

//ruta
app.post("/api/scenarios/:scenarioId/checkpoint", async (req, res) => {
    await Checkpoint.create({
        scenarioId: req.params.scenarioId,
        timestamp: Math.floor(Date.now() / 1000)
    });
    res.json({ message: "Checkpoint je uspjesno kreiran!" });
});

app.get("/api/scenarios/:scenarioId/checkpoints", async (req, res) => {
    const scenario = await Scenario.findByPk(req.params.scenarioId);
    if (!scenario) return res.status(404).json({ message: "Scenario ne postoji!" });

    const cps = await Checkpoint.findAll({
        where: { scenarioId: scenario.id },
        attributes: ["id", "timestamp"]
    });

    res.json(cps);
});

//restore
app.get("/api/scenarios/:scenarioId/restore/:checkpointId", async (req, res) => {
    const scenarioId = Number(req.params.scenarioId);
    const checkpointId = Number(req.params.checkpointId);

    const scenario = await Scenario.findByPk(scenarioId);
    if (!scenario) {
        return res.status(404).json({ message: "Scenario ne postoji!" });
    }

    const checkpoint = await Checkpoint.findOne({
        where: { id: checkpointId, scenarioId }
    });

    if (!checkpoint) {
        return res.status(404).json({ message: "Checkpoint ne postoji!" });
    }

    const checkpointTime = checkpoint.timestamp;

    const stanje = {};

    const deltas = await Delta.findAll({
        where: {
            scenarioId,
            timestamp: { [Op.lte]: checkpointTime }
        },
        order: [["timestamp", "ASC"]]
    });

    for (const d of deltas) {

        if (d.type === "line_update") {
            stanje[d.lineId] = {
                lineId: d.lineId,
                text: d.content,
                nextLineId: d.nextLineId
            };
        }

        if (d.type === "char_rename") {
            const regex = new RegExp(`\\b${d.oldName}\\b`, "g");
            for (const key in stanje) {
                stanje[key].text =
                    stanje[key].text.replace(regex, d.newName);
            }
        }
    }

    const content = Object.values(stanje).sort(
        (a, b) => a.lineId - b.lineId
    );

    res.json({
        id: scenario.id,
        title: scenario.title,
        content
    });
});


app.listen(3000, () => {
    console.log("Server radi na portu 3000");
});