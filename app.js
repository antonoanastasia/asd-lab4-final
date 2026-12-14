"use strict";

/* =========================================================
   app.js – Κρατήσεις αιθουσών μελέτης
   Ένα αρχείο για όλες τις σελίδες. Κάθε σελίδα έχει στο <body>
   ένα data-page ("anazitisi", "kratisi" ή "kratiseis") και
   τρέχει μόνο ο κώδικας που την αφορά (ενότητα 7).

   Με server (python3 server.py): οι αίθουσες και οι κρατήσεις
   έρχονται από το API και οι κρατήσεις αποθηκεύονται στη βάση.
   Χωρίς server (π.χ. GitHub Pages): λειτουργία επίδειξης με τα
   ψεύτικα δεδομένα αυτού του αρχείου, χωρίς αποθήκευση.

   Λογαριασμοί (Εργαστήριο 4): το account.js φορτώνεται ΠΡΙΝ από
   αυτό το αρχείο και δίνει το currentUser (ποιος είναι συνδεδεμένος)
   και τη loginLink() (σύνδεσμος σύνδεσης που θυμάται τη σελίδα).

   Ό,τι έρχεται από τον χρήστη ή τον server μπαίνει στη σελίδα
   με textContent, ποτέ με innerHTML.
   ========================================================= */

/* ---------- 1. Δεδομένα ----------
   Οι αίθουσες υπάρχουν και στο server.py (ROOMS).
   Αν αλλάξετε κάτι εδώ, αλλάξτε το και εκεί. */

const AITHOUSES = [
  { id: "A1", name: "A1", floor: "Ισόγειο",    seats: 4,  features: "Πίνακας, πρίζες" },
  { id: "A2", name: "A2", floor: "Ισόγειο",    seats: 6,  features: "Οθόνη, πρίζες" },
  { id: "B1", name: "B1", floor: "1ος όροφος", seats: 2,  features: "Ήσυχος χώρος" },
  { id: "B2", name: "B2", floor: "1ος όροφος", seats: 8,  features: "Οθόνη, πίνακας" },
  { id: "B3", name: "B3", floor: "1ος όροφος", seats: 4,  features: "Πρόσβαση με αμαξίδιο" },
  { id: "C1", name: "Γ1", floor: "2ος όροφος", seats: 10, features: "Προβολικό" },
  { id: "C2", name: "Γ2", floor: "2ος όροφος", seats: 2,  features: "Πρίζες" }
];

// Κάθε κράτηση διαρκεί μία ώρα. Έναρξη από τις 09:00 έως τις 16:00.
const ORES = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"];

// Μόνο για τη λειτουργία επίδειξης: αίθουσες που φαίνονται πιασμένες κάθε μέρα.
const KRATISEIS_EPIDEIXIS = [
  { code: "ΚΡ-1001", room: "B2", time: "10:00", name: "Δοκιμαστική κράτηση" },
  { code: "ΚΡ-1002", room: "A1", time: "12:00", name: "Δοκιμαστική κράτηση" },
  { code: "ΚΡ-1003", room: "C1", time: "14:00", name: "Δοκιμαστική κράτηση" }
];

/* ---------- 2. Βοηθητικές συναρτήσεις ---------- */

// "2026-12-15" -> "15/12/2026"
function imerominiaGiaEmfanisi(iso) {
  const [e, m, i] = iso.split("-");
  return `${i}/${m}/${e}`;
}

// Σημερινή τοπική ημερομηνία ως "ΕΕΕΕ-ΜΜ-ΗΗ"
function simeraIso(protheti) {
  const d = new Date();
  d.setDate(d.getDate() + (protheti || 0));
  return d.getFullYear() + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");
}

// Ίδιοι κανόνες με το check_date_time του server.py. Επιστρέφει μήνυμα ή "".
function elegxosImeras(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "Επιλέξτε ημερομηνία.";
  const [e, m, i] = iso.split("-").map(Number);
  const d = new Date(e, m - 1, i);
  if (d.getMonth() !== m - 1) return "Η ημερομηνία δεν υπάρχει.";
  if (iso < simeraIso()) return "Η ημερομηνία έχει περάσει. Διαλέξτε σημερινή ή μελλοντική ημέρα.";
  if (d.getDay() === 0) return "Η βιβλιοθήκη είναι κλειστή την Κυριακή.";
  return "";
}

function vresAithousa(id) {
  return AITHOUSES.find((a) => a.id === id);
}

// Δείχνει ή καθαρίζει το σφάλμα ενός πεδίου (κείμενο κάτω από το πεδίο + aria-invalid).
function sfalmaPediou(pedio, minima) {
  const p = document.getElementById(pedio.id + "-sfalma");
  p.textContent = minima;
  if (minima) pedio.setAttribute("aria-invalid", "true");
  else pedio.removeAttribute("aria-invalid");
}

// Δείχνει ένα μήνυμα σε ένα στοιχείο <p>. eidos: "epitixia" ή "lathos".
function deixeMinima(stoixeio, keimeno, eidos) {
  stoixeio.textContent = keimeno;
  stoixeio.classList.remove("epitixia", "lathos");
  if (eidos) stoixeio.classList.add(eidos);
}

/* ---------- 3. Επικοινωνία με τον server ---------- */

// Στέλνει αίτημα στον server και επιστρέφει { ok, status, data, server }.
// server: false όταν δεν απάντησε server με JSON (π.χ. GitHub Pages ή server κλειστός).
async function steileAitima(method, url, body) {
  const epiloges = { method };
  if (body !== undefined) {
    epiloges.headers = { "Content-Type": "application/json" };
    epiloges.body = JSON.stringify(body);
  }
  try {
    const apantisi = await fetch(url, epiloges);
    const eidos = apantisi.headers.get("Content-Type") || "";
    if (!eidos.includes("application/json")) {
      return { ok: false, status: apantisi.status, data: {}, server: false };
    }
    return { ok: apantisi.ok, status: apantisi.status, data: await apantisi.json(), server: true };
  } catch (e) {
    return { ok: false, status: 0, data: { error: "Ο server δεν απαντά. Δοκιμάστε ξανά σε λίγο." }, server: false };
  }
}

function deixeEpideixi() {
  document.getElementById("epideixi").hidden = false;
}

/* ---------- 4. Σελίδα αναζήτησης (index.html) ---------- */

function selidaAnazitisis() {
  const forma = document.getElementById("forma-anazitisis");
  const pedioImeras = document.getElementById("imera");
  const pedioOras = document.getElementById("ora");
  const pedioAtomon = document.getElementById("atoma");
  const apotelesmata = document.getElementById("apotelesmata");

  pedioImeras.min = simeraIso();

  // Αν ήρθαμε με «Πίσω» από την κράτηση, ξαναγεμίζουμε την προηγούμενη αναζήτηση.
  const params = new URLSearchParams(location.search);
  pedioImeras.value = params.get("date") || simeraIso(1);
  if (ORES.includes(params.get("time"))) pedioOras.value = params.get("time");
  if (params.get("people")) pedioAtomon.value = params.get("people");

  forma.addEventListener("submit", (e) => {
    e.preventDefault();
    anazitisi();
  });

  if (params.get("date")) anazitisi();

  async function anazitisi() {
    const date = pedioImeras.value;
    const time = pedioOras.value;
    const atoma = Number(pedioAtomon.value);

    const lathos = elegxosImeras(date);
    sfalmaPediou(pedioImeras, lathos);
    if (lathos) {
      apotelesmata.hidden = true;
      pedioImeras.focus();
      return;
    }

    // Οι αίθουσες έρχονται από τον server. Χωρίς server, από τα δεδομένα του app.js.
    let aithouses;
    const apantisi = await steileAitima("GET", "api/rooms?" + new URLSearchParams({ date, time }).toString());
    if (apantisi.ok) {
      aithouses = apantisi.data;
    } else if (apantisi.server) {
      sfalmaPediou(pedioImeras, apantisi.data.error || "Κάτι πήγε στραβά.");
      apotelesmata.hidden = true;
      pedioImeras.focus();
      return;
    } else {
      deixeEpideixi();
      aithouses = AITHOUSES.map((a) => ({
        ...a,
        free: !KRATISEIS_EPIDEIXIS.some((k) => k.room === a.id && k.time === time)
      }));
    }

    const katalliles = aithouses.filter((a) => a.seats >= atoma);
    const eleftheres = katalliles.filter((a) => a.free).length;
    ftiakseKartes(katalliles, { date, time, atoma });

    const keimenoAtomon = atoma === 1 ? "1 άτομο" : `${atoma} άτομα`;
    const keimenoImeras = `${imerominiaGiaEmfanisi(date)} στις ${time}`;
    document.getElementById("titlos-apotelesmaton").textContent = eleftheres === 1
      ? `1 διαθέσιμη αίθουσα για ${keimenoAtomon}, ${keimenoImeras}`
      : `${eleftheres} διαθέσιμες αίθουσες για ${keimenoAtomon}, ${keimenoImeras}`;
    document.getElementById("keno").hidden = eleftheres > 0;

    history.replaceState(null, "", "?" + new URLSearchParams({ date, time, people: atoma }).toString());
    apotelesmata.hidden = false;
    document.getElementById("titlos-apotelesmaton").focus();
  }
}

// Φτιάχνει τις κάρτες των αιθουσών στη λίστα των αποτελεσμάτων.
function ftiakseKartes(aithouses, epilogi) {
  const lista = document.getElementById("lista-aithouson");
  lista.textContent = "";

  aithouses.forEach((a) => {
    const li = document.createElement("li");
    li.className = "karta";

    const titlos = document.createElement("h3");
    titlos.textContent = `Αίθουσα ${a.name}`;

    const etiketa = document.createElement("p");
    etiketa.className = a.free ? "etiketa etiketa-eleftheri" : "etiketa etiketa-piasmeni";
    etiketa.textContent = a.free ? "Διαθέσιμη" : "Κατειλημμένη";

    const theseis = document.createElement("p");
    theseis.textContent = `${a.floor} · ${a.seats} θέσεις`;

    const paroxes = document.createElement("p");
    paroxes.textContent = a.features;

    li.append(titlos, etiketa, theseis, paroxes);

    if (a.free) {
      const link = document.createElement("a");
      link.className = "koumpi";
      link.href = "kratisi.html?" + new URLSearchParams({
        room: a.id, date: epilogi.date, time: epilogi.time, people: epilogi.atoma
      }).toString();
      link.textContent = "Κράτηση";
      link.setAttribute("aria-label", `Κράτηση αίθουσας ${a.name}`);
      li.appendChild(link);
    }
    lista.appendChild(li);
  });
}

/* ---------- 5. Σελίδα κράτησης (kratisi.html) ---------- */

function selidaKratisis() {
  const params = new URLSearchParams(location.search);
  const room = params.get("room") || "";
  const date = params.get("date") || "";
  const time = params.get("time") || "";
  const aithousa = vresAithousa(room);

  // Το «Πίσω» γυρίζει στην ίδια αναζήτηση
  document.getElementById("piso").href = "index.html?" +
    new URLSearchParams({ date, time, people: params.get("people") || "1" }).toString();

  // Έλεγχος της επιλογής που ήρθε από τη διεύθυνση
  let lathosEpilogis = "";
  if (!aithousa) lathosEpilogis = "Δεν έχει επιλεγεί έγκυρη αίθουσα.";
  else if (elegxosImeras(date)) lathosEpilogis = elegxosImeras(date);
  else if (!ORES.includes(time)) lathosEpilogis = "Η ώρα δεν είναι έγκυρη.";

  if (lathosEpilogis) {
    const p = document.getElementById("lathos-epilogis");
    p.textContent = lathosEpilogis + " Κάντε νέα αναζήτηση.";
    p.hidden = false;
    document.getElementById("tmima-formas").hidden = true;
    document.getElementById("epilogi").textContent = "—";
    return;
  }

  const perigrafi = `Αίθουσα ${aithousa.name} (${aithousa.floor}), ${imerominiaGiaEmfanisi(date)}, ${time}`;
  document.getElementById("epilogi").textContent = perigrafi;

  const forma = document.getElementById("forma-kratisis");
  const koumpi = document.getElementById("koumpi-kratisis");
  const stoixeiaXristi = document.getElementById("stoixeia-xristi");
  const minimaServer = document.getElementById("minima-server");
  let xristis = null;

  // Ο χρήστης έρχεται από το account.js. Χωρίς σύνδεση, το κουμπί μένει απενεργοποιημένο.
  currentUser.then((user) => {
    xristis = user;
    if (user) {
      stoixeiaXristi.textContent = `Η κράτηση γίνεται στο όνομα: ${user.name} (${user.email}).`;
      stoixeiaXristi.hidden = false;
      koumpi.disabled = false;
    } else {
      document.getElementById("link-syndesis").href = loginLink();
      document.getElementById("xreiazetai-syndesi").hidden = false;
      koumpi.disabled = true;
    }
  });

  forma.addEventListener("submit", async (e) => {
    e.preventDefault();
    minimaServer.textContent = "";
    if (!xristis) {
      location.href = loginLink();
      return;
    }

    // Στέλνουμε μόνο αίθουσα, ημερομηνία, ώρα (και σκοπό).
    // Όνομα και email τα παίρνει ο server από τον λογαριασμό.
    const purpose = document.getElementById("skopos").value;
    const apantisi = await steileAitima("POST", "api/bookings", { room, date, time, purpose });
    if (apantisi.status === 401) {
      // Η σύνδεση έληξε (π.χ. ο server ξεκίνησε με άλλο SECRET_KEY): ξανά σύνδεση, και επιστροφή εδώ.
      location.href = loginLink();
      return;
    }
    if (!apantisi.ok) {
      if (!apantisi.server) deixeEpideixi();
      // 400 ή 409: το μήνυμα του server κάτω από τη φόρμα
      minimaServer.textContent = apantisi.data.error || "Η κράτηση δεν γίνεται χωρίς server.";
      return;
    }

    document.getElementById("epivevaiosi-keimeno").textContent =
      `Η κράτηση για ${xristis.name} καταχωρίστηκε: ${perigrafi}. Κωδικός: ${apantisi.data.code}.`;
    document.getElementById("tmima-formas").hidden = true;
    document.getElementById("epivevaiosi").hidden = false;
    document.title = "Η κράτηση ολοκληρώθηκε – Κρατήσεις αιθουσών μελέτης";
    document.getElementById("epivevaiosi-titlos").focus();
  });
}

/* ---------- 6. Σελίδα «Οι κρατήσεις μου» (kratiseis.html) ---------- */

// Φέρνει τις κρατήσεις του συνδεδεμένου χρήστη και ξαναγεμίζει τον πίνακα.
// Καλέστε την ξανά όταν αλλάξει κάτι, π.χ. μετά από ακύρωση.
async function fortoseKratiseis() {
  const soma = document.getElementById("soma-pinaka");
  const minima = document.getElementById("minima-pinaka");
  if (!soma) return; // δεν είμαστε στη σελίδα kratiseis.html

  let kratiseis;
  const apantisi = await steileAitima("GET", "api/my-bookings");
  if (apantisi.ok) {
    kratiseis = apantisi.data;
  } else if (apantisi.status === 401) {
    deixeOtiXreiazetaiSyndesi();
    return;
  } else if (apantisi.server) {
    soma.textContent = "";
    deixeMinima(minima, apantisi.data.error || "Οι κρατήσεις δεν φορτώθηκαν.", "lathos");
    return;
  } else {
    deixeEpideixi();
    kratiseis = KRATISEIS_EPIDEIXIS.map((k) => ({ ...k, date: simeraIso(1) }));
  }

  soma.textContent = "";
  deixeMinima(minima, kratiseis.length ? "" : "Δεν έχετε κρατήσεις ακόμη.");
  kratiseis.forEach((k) => {
    const tr = document.createElement("tr");
    [k.code, k.room, imerominiaGiaEmfanisi(k.date), k.time].forEach((timi) => {
      const td = document.createElement("td");
      td.textContent = timi;
      tr.appendChild(td);
    });

    // Κουμπί «Ακύρωση» σε κάθε γραμμή: ο server ελέγχει ότι η κράτηση είναι δική μας.
    const tdKoumpi = document.createElement("td");
    const koumpi = document.createElement("button");
    koumpi.type = "button";
    koumpi.className = "koumpi koumpi-kindynos koumpi-mikro";
    koumpi.textContent = "Ακύρωση";
    koumpi.setAttribute("aria-label", `Ακύρωση κράτησης ${k.code}`);
    koumpi.addEventListener("click", () => akyrosiKratisis(k.code));
    tdKoumpi.appendChild(koumpi);
    tr.appendChild(tdKoumpi);

    soma.appendChild(tr);
  });
}

// Χωρίς σύνδεση: μήνυμα με σύνδεσμο σύνδεσης, και κρύβουμε πίνακα και φόρμα αλλαγής.
function deixeOtiXreiazetaiSyndesi() {
  const minima = document.getElementById("minima-pinaka");
  deixeMinima(minima, "Συνδεθείτε για να δείτε τις κρατήσεις σας. ");
  const link = document.createElement("a");
  link.href = loginLink();
  link.textContent = "Σύνδεση ή εγγραφή";
  minima.appendChild(link);
  document.getElementById("pinakas-kratiseon").hidden = true;
  document.getElementById("tmima-allagis").hidden = true;
}

// DELETE /api/bookings/<code>, μετά από επιβεβαίωση. Χωρίς σώμα: την ταυτότητα τη δίνει η σύνδεση.
async function akyrosiKratisis(kodikos) {
  const minima = document.getElementById("minima-akyrosis");
  if (!confirm(`Να ακυρωθεί η κράτηση ${kodikos};`)) return;

  // encodeURIComponent: ο κωδικός έχει ελληνικά (ΚΡ-4821) και μπαίνει μέσα στη διεύθυνση.
  const apantisi = await steileAitima("DELETE", "api/bookings/" + encodeURIComponent(kodikos));
  if (apantisi.ok) {
    deixeMinima(minima, apantisi.data.message || "Η κράτηση ακυρώθηκε.", "epitixia");
    fortoseKratiseis();
  } else if (apantisi.status === 401) {
    location.href = loginLink();
  } else if (apantisi.server) {
    // 403 ή 404: το μήνυμα του server
    deixeMinima(minima, apantisi.data.error || "Κάτι πήγε στραβά.", "lathos");
  } else {
    deixeEpideixi();
    deixeMinima(minima, "Η ακύρωση δεν γίνεται στη λειτουργία επίδειξης.", "lathos");
  }
}

/* ---------- 7. Εκκίνηση ---------- */

if (document.body.dataset.page === "anazitisi") selidaAnazitisis();
if (document.body.dataset.page === "kratisi") selidaKratisis();
if (document.body.dataset.page === "kratiseis") fortoseKratiseis();

/* ---------- 8. Νέες λειτουργίες ----------

   Προσθέστε τον κώδικά σας από εδώ και κάτω.
   Το app.js φορτώνεται σε όλες τις σελίδες: ελέγξτε ότι υπάρχει
   το στοιχείο πριν του βάλετε addEventListener, π.χ.
     const forma = document.getElementById("...");
     if (forma) { forma.addEventListener("submit", ...); }
   Μπορείτε να χρησιμοποιήσετε τις steileAitima, deixeMinima
   και fortoseKratiseis. */

/* Αλλαγή ημέρας ή ώρας (kratiseis.html). Χωρίς email: ο server ελέγχει τον κάτοχο από τη σύνδεση. */
const formaAllagis = document.getElementById("forma-allagis");
if (formaAllagis) {
  const pedioNeasImeras = document.getElementById("allagi-imera");
  pedioNeasImeras.min = simeraIso();

  formaAllagis.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pedioKodikou = document.getElementById("allagi-kodikos");
    const pedioOras = document.getElementById("allagi-ora");
    const minima = document.getElementById("minima-allagis");
    deixeMinima(minima, "");

    const kodikos = pedioKodikou.value.trim();
    const date = pedioNeasImeras.value;
    const time = pedioOras.value;

    const lathosKodikou = kodikos ? "" : "Συμπληρώστε τον κωδικό κράτησης.";
    const lathosImeras = elegxosImeras(date);
    sfalmaPediou(pedioKodikou, lathosKodikou);
    sfalmaPediou(pedioNeasImeras, lathosImeras);
    if (lathosKodikou) { pedioKodikou.focus(); return; }
    if (lathosImeras) { pedioNeasImeras.focus(); return; }

    const apantisi = await steileAitima("PUT", "api/bookings/" + encodeURIComponent(kodikos), { date, time });
    if (apantisi.ok) {
      deixeMinima(minima, apantisi.data.message || "Η κράτηση άλλαξε.", "epitixia");
      formaAllagis.reset();
      fortoseKratiseis();
    } else if (apantisi.server) {
      // 400, 401, 403, 404 ή 409: το μήνυμα του server
      deixeMinima(minima, apantisi.data.error || "Κάτι πήγε στραβά.", "lathos");
    } else {
      deixeEpideixi();
      deixeMinima(minima, apantisi.data.error || "Η αλλαγή δεν γίνεται στη λειτουργία επίδειξης.", "lathos");
    }
  });
}
