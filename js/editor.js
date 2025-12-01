
// Povezivanje modula sa HTML
document.addEventListener('DOMContentLoaded', () => {
    const div = document.getElementById('divEditor');
    const poruke = document.getElementById('poruke');

    if (!div) {
        console.error("Ne mogu naći glavni editor (#divEditor).");
        if (poruke) poruke.textContent = "Greška: ne može se pronaći editor (dodaj div sa id='divEditor').";
        return;
    }

    try {
        const editor = EditorTeksta(div);
        window._EditorTekstaInstance = editor;

        function show(text) {
            if (!poruke) { alert(text); return; }
            if (typeof text === 'object') poruke.textContent = JSON.stringify(text, null, 2);
            else poruke.textContent = text;
        }

        // dugmad
        const btnBrojRijeci = document.getElementById('btnBrojRijeci');
        const btnUloge = document.getElementById('btnUloge');
        const btnPogresne = document.getElementById('btnPogresne');
        const btnBold = document.getElementById('btnBold');
        const btnItalic = document.getElementById('btnItalic');
        const btnUnderline = document.getElementById('btnUnderline');
        const btnLinijeUloge = document.getElementById('btnLinijeUloge');
        const btnScenarijUloge = document.getElementById('btnScenarijUloge');
        const btnGrupisiUloge = document.getElementById('btnGrupisiUloge');

        // Broj riječi
        if (btnBrojRijeci) btnBrojRijeci.addEventListener('click', () => {
            try {
                const r = editor.dajBrojRijeci();
                show(`Ukupno riječi: ${r.ukupno}, Bold: ${r.boldiranih}, Italic: ${r.italic}`);
            } catch (e) { show('Greška: ' + e.message); }
        });

        // Uloge
        if (btnUloge) btnUloge.addEventListener('click', () => {
            try {
                const roles = editor.dajUloge();
                show(roles.length ? ('Uloge (redoslijed pojavljivanja):\n' + roles.join(', ')) : '(Nema uloga pronađenih)');
            } catch (e) { show('Greška: ' + e.message); }
        });

        // Pogrešne uloge
        if (btnPogresne) btnPogresne.addEventListener('click', () => {
            try {
                const wrong = editor.pogresnaUloga();
                show(wrong.length ? ('Potencijalno pogrešne uloge:\n' + wrong.join(', ')) : '(Nema potencijalno pogrešnih uloga)');
            } catch (e) { show('Greška: ' + e.message); }
        });

        // Formatiranje teksta
        if (btnBold) btnBold.addEventListener('click', () => {
            try { show(editor.formatirajTekst('bold') ? 'Primijenjen bold.' : 'Nije odabrano ništa ili selekcija nije u editoru.'); }
            catch (e) { show('Greška: ' + e.message); }
        });
        if (btnItalic) btnItalic.addEventListener('click', () => {
            try { show(editor.formatirajTekst('italic') ? 'Primijenjen italic.' : 'Nije odabrano ništa ili selekcija nije u editoru.'); }
            catch (e) { show('Greška: ' + e.message); }
        });
        if (btnUnderline) btnUnderline.addEventListener('click', () => {
            try { show(editor.formatirajTekst('underline') ? 'Primijenjeno underline.' : 'Nije odabrano ništa ili selekcija nije u editoru.'); }
            catch (e) { show('Greška: ' + e.message); }
        });

        // Broj linija uloge
        if (btnLinijeUloge) btnLinijeUloge.addEventListener('click', () => {
            const uloga = prompt("Unesi ime uloge za prebrojavanje linija:");
            if (!uloga) return;
            try {
                const count = editor.brojLinijaTeksta(uloga);
                show(`Uloga "${uloga}" ima ${count} linija govora.`);
            } catch (e) { show('Greška: ' + e.message); }
        });

        // Scenarij uloge
        if (btnScenarijUloge) btnScenarijUloge.addEventListener('click', () => {
            const uloga = prompt("Unesi ime uloge za prikaz scenarija:");
            if (!uloga) return;
            try {
                const scen = editor.scenarijUloge(uloga);
                show(scen.length ? scen : `(Nema blokova za ulogu "${uloga}")`);
            } catch (e) { show('Greška: ' + e.message); }
        });

        // Grupisanje uloga
        if (btnGrupisiUloge) btnGrupisiUloge.addEventListener('click', () => {
            try {
                const groups = editor.grupisiUloge();
                show(groups.length ? groups : '(Nema segmenta za grupisanje)');
            } catch (e) { show('Greška: ' + e.message); }
        });

    } catch (e) {
        console.error(e.message);
        if (poruke) poruke.textContent = e.message;
    }
});
