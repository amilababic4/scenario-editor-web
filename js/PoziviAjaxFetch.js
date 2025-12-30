const PoziviAjax = (function () {

    const API = "http://localhost:3000/api";

    function handleResponse(res, callback) {
        res.text().then(text => {
            let data = null;
            try {
                data = text ? JSON.parse(text) : null;
            } catch (e) {
                data = null;
            }
            callback(res.status, data);
        }).catch(() => callback(res.status, null));
    }

    function handleError(callback) {
        callback(0, { message: "Greška u komunikaciji sa serverom" });
    }

    return {

        // ======================
        // SCENARIJI
        // ======================

        postScenario(title, callback) {
            fetch(`${API}/scenarios`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title })
            })
                .then(res => handleResponse(res, callback))
                .catch(() => handleError(callback));
        },

        getScenario(scenarioId, callback) {
            fetch(`${API}/scenarios/${scenarioId}`)
                .then(res => handleResponse(res, (status, data) => {
                    if (data?.content && Array.isArray(data.content)) {
                        data.content.sort((a, b) => a.lineId - b.lineId);
                    }
                    callback(status, data);
                }))
                .catch(() => handleError(callback));
        },

        // ======================
        // LINIJE
        // ======================

        lockLine(scenarioId, lineId, userId, callback) {
            fetch(`${API}/scenarios/${scenarioId}/lines/${lineId}/lock`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId })
            })
                .then(res => handleResponse(res, callback))
                .catch(() => handleError(callback));
        },

        updateLine(scenarioId, lineId, userId, newText, callback) {
            // Backend očekuje ARRAY stringova
            if (!Array.isArray(newText)) {
                newText = String(newText).split("\n");
            }

            fetch(`${API}/scenarios/${scenarioId}/lines/${lineId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId, newText })
            })
                .then(res => handleResponse(res, callback))
                .catch(() => handleError(callback));
        },

        // ======================
        // ULOGE (CHARACTERS)
        // ======================

        lockCharacter(scenarioId, characterName, userId, callback) {
            fetch(`${API}/scenarios/${scenarioId}/characters/lock`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    characterName: characterName.trim().toUpperCase(),
                    userId
                })
            })
                .then(res => handleResponse(res, callback))
                .catch(() => handleError(callback));
        },

        updateCharacter(scenarioId, userId, oldName, newName, callback) {
            fetch(`${API}/scenarios/${scenarioId}/characters/update`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    userId,
                    oldName: oldName.trim().toUpperCase(),
                    newName: newName.trim().toUpperCase()
                })
            })
                .then(res => handleResponse(res, callback))
                .catch(() => handleError(callback));
        },

        // ======================
        // DELTE (REALTIME)
        // ======================

        getDeltas(scenarioId, since, callback) {
            fetch(`${API}/scenarios/${scenarioId}/deltas?since=${since}`)
                .then(res => handleResponse(res, callback))
                .catch(() => handleError(callback));
        }
    };

})();
