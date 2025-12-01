let EditorTeksta = function (divRef) {
    // validacija ulaznog elementa
    if (!divRef) throw new Error("Pogresan tip elementa!");
    if (divRef.tagName !== "DIV") throw new Error("Pogresan tip elementa!");
    if (divRef.getAttribute("contenteditable") !== "true") {
        throw new Error("Neispravan DIV, ne posjeduje contenteditable atribut!");
    }

    // regex za 'riječ' (mora sadržavati najmanje jedno slovo; '-' i "'" unutar riječi su dozvoljeni)
    const wordRegex = /[A-Za-zÀ-ž]+(?:[-'][A-Za-zÀ-ž]+)*/g;

    // helper: dobije vidljivi tekst linija (koristi innerText)
    function innerTextLines(root) {
        const txt = root.innerText.replace(/\r/g, "");
        return txt.split('\n').map(l => l.replace(/\t/g, ' ').replace(/\u00A0/g, ' '));
    }

    // serializiraj HTML u tekst sa markerima za bold/italic (za detekciju potpuno formatiranih riječi)
    function serializeWithMarkers(root) {
        let html = root.innerHTML;
        // <br> u novi red
        html = html.replace(/<br\s*\/?>/gi, '\n');
        // zatvoreni block tagovi pretvori u novi red
        html = html.replace(/<\/(div|p|li|h[1-6]|section|article)>/gi, '\n');
        // markeri za bold/italic
        html = html.replace(/<(\/)?(b|strong)[^>]*>/gi, (m, slash) => slash ? ' [[/B]] ' : ' [[B]] ');
        html = html.replace(/<(\/)?(i|em)[^>]*>/gi, (m, slash) => slash ? ' [[/I]] ' : ' [[I]] ');
        // ukloni sve ostale tagove
        html = html.replace(/<[^>]+>/g, '');
        // decode osnovnih entiteta
        return html.replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&');
    }

    // Levenshtein distance (row optimized)
    function levenshtein(a, b) {
        a = a || ''; b = b || '';
        const m = a.length, n = b.length;
        if (m === 0) return n;
        if (n === 0) return m;
        let prev = new Array(n + 1);
        for (let j = 0; j <= n; j++) prev[j] = j;
        for (let i = 1; i <= m; i++) {
            let cur = new Array(n + 1);
            cur[0] = i;
            for (let j = 1; j <= n; j++) {
                const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
            }
            prev = cur;
        }
        return prev[n];
    }

    // Parsiraj tekst u scene i linije (tipovi: role, bracket, speech, action, blank)
    function parseScenes(root) {
        const lines = innerTextLines(root);
        const scenes = [];
        let currentScene = { title: null, lines: [] };

        function isSceneTitle(line) {
            if (!line) return false;
            const l = line.trim();
            if (!/^((INT|EXT)\.)/i.test(l)) return false;
            return /-\s*(DAY|NIGHT|AFTERNOON|MORNING|EVENING)\s*$/i.test(l);
        }
        function isBracketLine(line) {
            if (!line) return false;
            const t = line.trim();
            return /^\(.*\)$/.test(t);
        }
        function isAllCapsRole(line) {
            if (!line) return false;
            const t = line.trim();
            if (t.length === 0) return false;
            // must contain at least one uppercase letter from local alphabet
            if (!/[A-ZČĆŽŠĐ]/.test(t)) return false;
            // only uppercase letters and spaces allowed
            return /^[A-ZČĆŽŠĐ\s]+$/.test(t);
        }

        for (let i = 0; i < lines.length; i++) {
            const raw = lines[i];
            if (isSceneTitle(raw)) {
                if (currentScene.title !== null || currentScene.lines.length) scenes.push(currentScene);
                currentScene = { title: raw.trim(), lines: [] };
                continue;
            }
            let type = 'action';
            if (/^\s*$/.test(raw)) type = 'blank';
            else if (isBracketLine(raw)) type = 'bracket';
            else if (isAllCapsRole(raw)) type = 'role';
            else type = 'speech';
            currentScene.lines.push({ raw, type });
        }
        if (currentScene.title !== null || currentScene.lines.length) scenes.push(currentScene);
        if (scenes.length === 0) scenes.push({ title: null, lines: innerTextLines(root).map(r => ({ raw: r, type: /^\s*$/.test(r) ? 'blank' : /^\(.*\)$/.test(r) ? 'bracket' : 'speech' })) });
        return scenes;
    }

    // extractBlocks: dohvata blokove govora (role + naredne speech linije)
    // linije u zagradama ne raskidaju blok, ali se ne računaju kao govorne linije.
    function extractBlocks(scene) {
        const L = scene.lines;
        const blocks = [];
        let i = 0;
        while (i < L.length) {
            const entry = L[i];
            if (entry.type === 'role') {
                const roleName = entry.raw.trim();
                const lines = [];
                let j = i + 1;
                while (j < L.length) {
                    const e = L[j];
                    // prazna linija ili akcija ili novo ime uloge prekidaju blok
                    if (e.type === 'blank' || e.type === 'action' || e.type === 'role') break;
                    // bracket linija ne prekida blok, ali ne ulazi u 'lines' (ne računa se kao govor)
                    if (e.type === 'bracket') { j++; continue; }
                    // speech linija -> sakupljaj
                    if (e.type === 'speech') {
                        lines.push(e.raw);
                        j++;
                        continue;
                    }
                    // qualquer fallback
                    j++;
                }
                if (lines.length > 0) {
                    blocks.push({ role: roleName, lines: lines.slice(), startLineIndex: i });
                }
                // nastavi pretraživanje od j (ili i+1 ako nije ništa bilo)
                i = j;
            } else {
                i++;
            }
        }
        return blocks;
    }

    // metode

    let dajBrojRijeci = function () {
        // regex za 'riječ' (mora sadržavati najmanje jedno slovo; '-' i "'" unutar riječi su dozvoljeni)
        const wordRegex = /[A-Za-zÀ-ž]+(?:[-'][A-Za-zÀ-ž]+)*/g;

        // dobije DocumentFragment koji ćemo pregledati: selekcija unutar editor-a ili cijeli div
        let fragment;
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            function isInsideEditor(node) {
                while (node) {
                    if (node === divRef) return true;
                    node = node.parentNode;
                }
                return false;
            }
            if (!sel.isCollapsed && isInsideEditor(sel.anchorNode) && isInsideEditor(sel.focusNode)) {
                fragment = range.cloneContents();
            }
        }
        if (!fragment) {
            fragment = divRef.cloneNode(true);
        }

        // normaliziraj fragment tekst (zamijeni &nbsp; sa pravim znakom, itd.)
        // (kad koristimo cloneContents/cloneNode, entiteti su već dekodirani u text-nodovima)
        // Prođemo kroz sve text-nodove i zabilježimo za svaki char da li je u bold/italic
        const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT, null, false);
        let combined = "";                // svi tekstovi spojeni
        const boldFlags = [];             // boolean per char
        const italicFlags = [];           // boolean per char

        while (walker.nextNode()) {
            const tn = walker.currentNode;
            let txt = tn.nodeValue;
            if (!txt) continue;
            // zamijeni NBSP sa space da regex radi predvidljivo
            txt = txt.replace(/\u00A0/g, ' ');
            // odredi formatting za ovaj text-node provjerom ancestora (u fragmentu)
            let node = tn.parentElement;
            let isBold = false, isItalic = false;
            while (node && node !== fragment) {
                const tag = node.tagName ? node.tagName.toUpperCase() : '';
                if (!isBold && (tag === 'B' || tag === 'STRONG')) isBold = true;
                if (!isItalic && (tag === 'I' || tag === 'EM')) isItalic = true;
                node = node.parentElement;
            }
            // dodaj tekst i flagove po znaku
            for (let i = 0; i < txt.length; i++) {
                combined += txt[i];
                boldFlags.push(isBold);
                italicFlags.push(isItalic);
            }
        }

        // Sada pronađemo sve riječi u 'combined' i za svaku provjerimo jesu li svi relevantni znakovi formatirani
        let ukupno = 0, bold = 0, italic = 0;
        let m;
        while ((m = wordRegex.exec(combined)) !== null) {
            const start = m.index;
            const len = m[0].length;
            ukupno++;
            // provjeri da li su *svi* znaci riječi označeni kao bold
            let allBold = true, allItalic = true;
            for (let k = start; k < start + len; k++) {
                // zaštita: ako su flagovi kraći (ne bi trebali biti), tretiraj kao false
                if (!boldFlags[k]) allBold = false;
                if (!italicFlags[k]) allItalic = false;
                if (!allBold && !allItalic) break;
            }
            if (allBold) bold++;
            if (allItalic) italic++;
        }

        return { ukupno, boldiranih: bold, italic };
    };
    let dajUloge = function () {
        const scenes = parseScenes(divRef);
        const roles = [];
        const seen = new Set();

        for (const scene of scenes) {
            for (let i = 0; i < scene.lines.length; i++) {
                const l = scene.lines[i];

                if (l.type === 'role') {

                    // nađi speech ispod, preskači blank i bracket
                    let k = i + 1;
                    let foundSpeech = false;

                    while (k < scene.lines.length) {
                        const t = scene.lines[k].type;
                        if (t === 'blank' || t === 'bracket') { k++; continue; }
                        if (t === 'speech') { foundSpeech = true; }
                        break;
                    }

                    if (foundSpeech) {
                        let name = l.raw.trim().replace(/:$/, "");

                        if (!seen.has(name)) {
                            seen.add(name);
                            roles.push(name);
                        }
                    }
                }
            }
        }

        return roles;
    };

    let pogresnaUloga = function () {
        const scenes = parseScenes(divRef);
        const counts = new Map();
        const order = []; // redoslijed prvog pojavljivanja (za output ordering)

        // Helper koji normalizira ime uloge na isti način kao u dajUloge:
        function normName(raw) {
            return raw.trim().replace(/:$/, ""); // ukloni eventualni završni ':'
        }

        // Prvo prođemo i skupimo counts i order (samo validne uloge koje imaju speech nakon)
        for (const scene of scenes) {
            for (let i = 0; i < scene.lines.length; i++) {
                const l = scene.lines[i];
                if (l.type !== 'role') continue;

                // nađi speech ispod (preskoči blank i bracket)
                let k = i + 1;
                let foundSpeech = false;
                while (k < scene.lines.length) {
                    const t = scene.lines[k].type;
                    if (t === 'blank' || t === 'bracket') { k++; continue; }
                    if (t === 'speech') { foundSpeech = true; }
                    break;
                }

                if (!foundSpeech) continue;

                const name = normName(l.raw);
                counts.set(name, (counts.get(name) || 0) + 1);
                if (!order.includes(name)) order.push(name);
            }
        }

        // Ako nema dovoljno uloga - vrati prazno
        if (counts.size === 0) return [];

        const names = Array.from(counts.keys());
        const flagged = new Set();

        // uspoređujemo svako ime A s drugim imenom B
        for (let i = 0; i < names.length; i++) {
            const A = names[i];
            const countA = counts.get(A) || 0;
            for (let j = 0; j < names.length; j++) {
                if (i === j) continue;
                const B = names[j];
                const countB = counts.get(B) || 0;

                // odredi dopuštenu razliku (limit) prema duljini imena
                const limit = (A.length > 5 && B.length > 5) ? 2 : 1;
                const dist = levenshtein(A, B);

                if (dist <= limit) {
                    // provjeri da li B zadovoljava uvjet "znatno češće":
                    // najmanje 4 puta ukupno i najmanje 3 pojavljivanja više od A
                    if (countB >= 4 && (countB - countA) >= 3) {
                        flagged.add(A);
                        // jednom kad je A označen, možemo prekinuti traženje drugih B za A
                        break;
                    }
                }
            }
        }

        // vratiti kao niz, pazeći da redoslijed bude po prvom pojavljivanju u tekstu
        const result = [];
        for (const name of order) {
            if (flagged.has(name)) result.push(name);
        }
        return result;
    };


    let brojLinijaTeksta = function (uloga) {
        if (typeof uloga !== 'string') return 0;

        // normalizuj ime uloge kao u dajUloge()
        const target = uloga.trim().replace(/:$/, "").toLowerCase();

        const scenes = parseScenes(divRef);
        let total = 0;

        for (const scene of scenes) {
            for (let i = 0; i < scene.lines.length; i++) {
                const l = scene.lines[i];

                // tražimo liniju tipa 'role'
                if (l.type === 'role') {
                    let name = l.raw.trim().replace(/:$/, "").toLowerCase();
                    if (name !== target) continue;

                    // kada nađemo traženu ulogu → prebroj govor odmah ispod
                    let k = i + 1;
                    while (k < scene.lines.length) {
                        const curr = scene.lines[k];

                        if (curr.type === 'blank' || curr.type === 'bracket') {
                            k++;
                            continue;
                        }

                        if (curr.type === 'speech') {
                            total++;
                            k++;
                            continue;
                        }

                        // bilo šta drugo prekida blok govora te uloge
                        break;
                    }
                }
            }
        }

        return total;
    };

    let scenarijUloge = function (uloga) {
        if (typeof uloga !== 'string') return [];
        const target = uloga.trim().toUpperCase();
        const scenes = parseScenes(divRef);
        const results = [];

        for (const scene of scenes) {
            const lines = scene.lines;

            // formiramo blokove: uloga + njen govor (speech linije)
            const blocks = []; // { roleOriginal, lines, startLine, endLine }
            let i = 0;
            while (i < lines.length) {
                const line = lines[i];
                if (line.type === 'role') {
                    const roleOriginal = line.raw.trim();
                    const roleNormalized = roleOriginal.toUpperCase();

                    // tražimo govor ispod
                    let j = i + 1;
                    const speechLines = [];
                    while (j < lines.length) {
                        const curr = lines[j];
                        if (curr.type === 'blank' || curr.type === 'bracket') {
                            j++;
                            continue;
                        }
                        if (curr.type === 'speech') {
                            speechLines.push(curr.raw);
                            j++;
                            continue;
                        }
                        break; // akcija ili novo ime uloge prekida blok
                    }

                    if (speechLines.length > 0) {
                        blocks.push({
                            roleOriginal,
                            roleNormalized,
                            lines: speechLines,
                            startLine: i,
                            endLine: j - 1
                        });
                        i = j;
                        continue;
                    }
                }
                i++;
            }

            // sada prolazimo kroz blokove i filtriramo samo ciljne uloge
            for (let b = 0; b < blocks.length; b++) {
                const block = blocks[b];
                if (block.roleNormalized !== target) continue;

                // prethodni: tražimo blok unutar istog dijalog-segmenta
                let prethodni = null;
                for (let k = b - 1; k >= 0; k--) {
                    // ako postoji akcija između blokova, prethodni je null
                    let akcijaIzmedju = false;
                    for (let m = blocks[k].endLine + 1; m < block.startLine; m++) {
                        if (lines[m].type === 'action') {
                            akcijaIzmedju = true;
                            break;
                        }
                    }
                    if (akcijaIzmedju) break;

                    prethodni = {
                        uloga: blocks[k].roleOriginal,
                        linije: blocks[k].lines.join('\n')
                    };
                    break;
                }

                // sljedeci: tražimo blok unutar istog dijalog-segmenta
                let sljedeci = null;
                for (let k = b + 1; k < blocks.length; k++) {
                    // ako postoji akcija između blokova, sljedeci je null
                    let akcijaIzmedju = false;
                    for (let m = block.endLine + 1; m < blocks[k].startLine; m++) {
                        if (lines[m].type === 'action') {
                            akcijaIzmedju = true;
                            break;
                        }
                    }
                    if (akcijaIzmedju) break;

                    sljedeci = {
                        uloga: blocks[k].roleOriginal,
                        linije: blocks[k].lines.join('\n')
                    };
                    break;
                }

                results.push({
                    scena: scene.title,
                    pozicijaUTekstu: b + 1,
                    prethodni: prethodni,
                    trenutni: {
                        uloga: block.roleOriginal,
                        linije: block.lines.join('\n')
                    },
                    sljedeci: sljedeci
                });
            }
        }

        return results;
    };


    // Pravilo: dialog-segment prekida se akcijskim segmentom (type === 'action') ili naslovom scene.
    // Prazne linije i bracket ne prekidaju segment. U segment se ubacuju uloge koje imaju barem jedan blok govora u tom segmentu.
    let grupisiUloge = function () {
        const scenes = parseScenes(divRef);
        const groups = [];

        for (const scene of scenes) {
            const L = scene.lines;
            let currentSegment = null;

            for (let i = 0; i < L.length; i++) {
                const entry = L[i];

                // Prepoznaj linije koje su akcija ili sadrže 'AKCIJA' kao prekid segmenta
                if (entry.type === 'action' || (entry.raw && entry.raw.trim().toUpperCase().startsWith('AKCIJA'))) {
                    if (currentSegment && currentSegment.rolesOrder.length > 0) {
                        groups.push({
                            scena: scene.title,
                            segment: groups.filter(g => g.scena === scene.title).length + 1,
                            uloge: currentSegment.rolesOrder.slice()
                        });
                    }
                    currentSegment = null;
                    continue;
                }

                // Ako naiđemo na ulogu, provjerimo ima li repliku
                if (entry.type === 'role') {
                    let k = i + 1;
                    let hasSpeech = false;
                    while (k < L.length) {
                        if (L[k].type === 'blank' || L[k].type === 'bracket') { k++; continue; }
                        if (L[k].type === 'speech') { hasSpeech = true; break; }
                        break;
                    }
                    if (!hasSpeech) continue;

                    if (!currentSegment) currentSegment = { rolesOrder: [], rolesSet: new Set() };

                    const roleName = entry.raw.trim();
                    if (!currentSegment.rolesSet.has(roleName)) {
                        currentSegment.rolesOrder.push(roleName);
                        currentSegment.rolesSet.add(roleName);
                    }

                    // Preskoči linije pripadajuće ovom bloku
                    let j = k + 1;
                    while (j < L.length) {
                        if (L[j].type === 'blank' || L[j].type === 'action' || L[j].type === 'role') break;
                        j++;
                    }
                    i = j - 1;
                }
            }

            // Na kraju scene, ako imamo aktivan segment, spremi ga
            if (currentSegment && currentSegment.rolesOrder.length > 0) {
                groups.push({
                    scena: scene.title,
                    segment: groups.filter(g => g.scena === scene.title).length + 1,
                    uloge: currentSegment.rolesOrder.slice()
                });
            }
        }

        // Segmenti unutar scene počinju od 1
        const perSceneCount = {};
        for (const g of groups) {
            const key = g.scena || '__no_title__';
            perSceneCount[key] = (perSceneCount[key] || 0) + 1;
            g.segment = perSceneCount[key];
        }

        return groups;
    };


    let formatirajTekst = function (komanda) {
        if (["bold", "italic", "underline"].indexOf(komanda) === -1) return false;

        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return false;
        if (sel.isCollapsed) return false;

        // Provjeri da li svi range-ovi pripadaju divRef
        for (let i = 0; i < sel.rangeCount; i++) {
            const r = sel.getRangeAt(i);
            const anc = r.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
                ? r.commonAncestorContainer
                : r.commonAncestorContainer.parentElement;
            if (!divRef.contains(anc)) return false;
        }

        // Mapiraj komandu
        const cmd = komanda === "bold" ? "bold"
            : komanda === "italic" ? "italic"
                : "underline";

        // Pozovi execCommand (ne provjeravamo return value)
        document.execCommand(cmd, false, null);

        // Normalizacija: flatten double tags i ukloni prazne
        divRef.querySelectorAll("b b, strong strong").forEach(n => {
            const parent = n.parentNode;
            while (n.firstChild) parent.insertBefore(n.firstChild, n);
            parent.removeChild(n);
        });
        divRef.querySelectorAll("i i, em em").forEach(n => {
            const parent = n.parentNode;
            while (n.firstChild) parent.insertBefore(n.firstChild, n);
            n.remove();
        });
        divRef.querySelectorAll("b, strong, i, em, u").forEach(n => {
            if (!n.textContent.trim()) n.remove();
        });
        divRef.normalize();

        return true;
    };

    return {
        dajBrojRijeci: dajBrojRijeci,
        dajUloge: dajUloge,
        pogresnaUloga: pogresnaUloga,
        brojLinijaTeksta: brojLinijaTeksta,
        scenarijUloge: scenarijUloge,
        grupisiUloge: grupisiUloge,
        formatirajTekst: formatirajTekst
    };
};

