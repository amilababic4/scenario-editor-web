document.addEventListener("DOMContentLoaded", () => {

    // ======================
    // OSNOVNI ELEMENTI
    // ======================
    const div = document.getElementById("divEditor");
    const poruke = document.getElementById("poruke");

    if (!div) {
        console.error("Ne mogu naći #divEditor");
        if (poruke) poruke.textContent = "Greška: editor ne postoji.";
        return;
    }

    function show(x) {
        if (!poruke) return;
        poruke.textContent =
            typeof x === "object" ? JSON.stringify(x, null, 2) : x;
    }

    // ======================
    // INICIJALIZACIJA EDITORA
    // ======================
    let editor;
    try {
        editor = EditorTeksta(div);
        window._EditorTekstaInstance = editor;
    } catch (e) {
        show("Greška pri inicijalizaciji editora: " + e.message);
        return;
    }

    // ======================
    // POMOĆ: reanaliza nakon AJAX učitavanja
    // ======================
    function reanalizirajEditor() {
        const txt = div.innerText;
        div.innerText = "";
        div.innerText = txt;
    }

    // ======================
    // DUGMAD EDITORA
    // ======================
    const btnBrojRijeci = document.getElementById("btnBrojRijeci");
    const btnUloge = document.getElementById("btnUloge");
    const btnPogresne = document.getElementById("btnPogresne");
    const btnBold = document.getElementById("btnBold");
    const btnItalic = document.getElementById("btnItalic");
    const btnUnderline = document.getElementById("btnUnderline");
    const btnLinijeUloge = document.getElementById("btnLinijeUloge");
    const btnScenarijUloge = document.getElementById("btnScenarijUloge");
    const btnGrupisiUloge = document.getElementById("btnGrupisiUloge");

    if (btnBrojRijeci) btnBrojRijeci.onclick = () => {
        try {
            const r = editor.dajBrojRijeci();
            show(`Ukupno riječi: ${r.ukupno}, Bold: ${r.boldiranih}, Italic: ${r.italic}`);
        } catch (e) { show(e.message); }
    };

    if (btnUloge) btnUloge.onclick = () => {
        try {
            const roles = editor.dajUloge();
            show(roles.length ? roles.join(", ") : "(Nema uloga)");
        } catch (e) { show(e.message); }
    };

    if (btnPogresne) btnPogresne.onclick = () => {
        try {
            const wrong = editor.pogresnaUloga();
            show(wrong.length ? wrong.join(", ") : "(Nema pogrešnih)");
        } catch (e) { show(e.message); }
    };

    if (btnBold) btnBold.onclick = () => editor.formatirajTekst("bold");
    if (btnItalic) btnItalic.onclick = () => editor.formatirajTekst("italic");
    if (btnUnderline) btnUnderline.onclick = () => editor.formatirajTekst("underline");

    if (btnLinijeUloge) btnLinijeUloge.onclick = () => {
        const u = prompt("Ime uloge:");
        if (!u) return;
        try { show(editor.brojLinijaTeksta(u)); }
        catch (e) { show(e.message); }
    };

    if (btnScenarijUloge) btnScenarijUloge.onclick = () => {
        const u = prompt("Ime uloge:");
        if (!u) return;
        try { show(editor.scenarijUloge(u)); }
        catch (e) { show(e.message); }
    };

    if (btnGrupisiUloge) btnGrupisiUloge.onclick = () => {
        try { show(editor.grupisiUloge()); }
        catch (e) { show(e.message); }
    };

    // ======================
    // AJAX POLJA
    // ======================
    const tScenarioId = document.getElementById("tScenarioId");
    const tLineId = document.getElementById("tLineId");
    const tUserId = document.getElementById("tUserId");
    const tScenarioTitle = document.getElementById("tScenarioTitle");
    const tCharacter = document.getElementById("tCharacter");
    const tNewCharacter = document.getElementById("tNewCharacter");

    // ======================
    // AJAX DUGMAD
    // ======================

    function jeValidnoImeUloge(ime) {
        const trimmed = ime.trim();
        if (trimmed.length === 0) return false;
        return /^[A-ZČĆŽŠĐ ]+$/.test(trimmed);
    }

    function imaGovorIspodUloge(imeUloge) {
        const linije = div.innerText.split("\n").map(l => l.trim());

        for (let i = 0; i < linije.length - 1; i++) {
            if (linije[i] === imeUloge.trim()) {
                const sljedeca = linije[i + 1];
                if (
                    sljedeca !== "" &&
                    !/^[A-ZČĆŽŠĐ ]+$/.test(sljedeca)
                ) {
                    return true;
                }
            }
        }
        return false;
    }

    document.getElementById("btnCreate").onclick = () => {
        PoziviAjax.postScenario(tScenarioTitle.value, (status, data) => {
            show(`[${status}] Kreiran scenarij ID=${data?.id}`);
            if (data?.id) tScenarioId.value = data.id;
        });
    };

    document.getElementById("btnLoad").onclick = () => {
        PoziviAjax.getScenario(Number(tScenarioId.value), (status, data) => {
            if (status !== 200) return show(data?.message);
            div.innerText = data.content.map(l => l.text).join("\n");
            reanalizirajEditor();
            show("Scenarij učitan.");
        });
    };

    document.getElementById("btnLockLine").onclick = () => {
        PoziviAjax.lockLine(
            Number(tScenarioId.value),
            Number(tLineId.value),
            Number(tUserId.value),
            (s, d) => show(`[${s}] ${d?.message}`)
        );
    };

    document.getElementById("btnUpdateLine").onclick = () => {
        const tekst = div.innerText.split("\n");
        PoziviAjax.updateLine(
            Number(tScenarioId.value),
            Number(tLineId.value),
            Number(tUserId.value),
            tekst,
            (s, d) => show(`[${s}] ${d?.message}`)
        );
    };

    document.getElementById("btnLockChar").onclick = () => {
        const role = tCharacter.value.trim();

        if (!jeValidnoImeUloge(role)) {
            show("Ime uloge mora biti pisano ISKLJUČIVO velikim slovima.");
            return;
        }

        if (!imaGovorIspodUloge(role)) {
            show("Ispod imena uloge mora postojati barem jedna linija govora.");
            return;
        }

        PoziviAjax.lockCharacter(
            Number(tScenarioId.value),
            role,
            Number(tUserId.value),
            (s, d) => show(`[${s}] ${d?.message}`)
        );
    };


    document.getElementById("btnRenameChar").onclick = () => {
        const oldName = tCharacter.value.trim();
        const newName = tNewCharacter.value.trim();

        if (!jeValidnoImeUloge(oldName) || !jeValidnoImeUloge(newName)) {
            show("Staro i novo ime uloge moraju biti pisani velikim slovima.");
            return;
        }

        if (!imaGovorIspodUloge(oldName)) {
            show("Ne postoji validna uloga s tim imenom u scenariju.");
            return;
        }

        PoziviAjax.updateCharacter(
            Number(tScenarioId.value),
            Number(tUserId.value),
            oldName,
            newName,
            (s, d) => show(`[${s}] ${d?.message}`)
        );
    };

});