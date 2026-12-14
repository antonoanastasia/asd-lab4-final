"use strict";

/* =========================================================
   account.js – Λογαριασμοί χρηστών (Εργαστήριο 4)
   Φορτώνεται σε ΟΛΕΣ τις σελίδες, ΠΡΙΝ από το app.js.

   1. currentUser: ποιος είναι συνδεδεμένος (ένα GET /api/me ανά σελίδα).
   2. Το μενού: «Σύνδεση» ή το όνομα του χρήστη με κουμπί «Αποσύνδεση».
   3. loginLink(): σύνδεσμος σύνδεσης που θυμάται την τρέχουσα σελίδα (?next=).
   4. Οι φόρμες των σελίδων login.html και register.html.

   Τη σύνδεση την κρατά ο browser με ένα cookie (session), οπότε
   τα fetch προς τον ίδιο server δεν χρειάζονται τίποτα επιπλέον.
   Ό,τι έρχεται από τον server μπαίνει με textContent, ποτέ με innerHTML.
   ========================================================= */

/* ---------- 1. Ποιος είναι συνδεδεμένος ---------- */

// Promise με τον χρήστη { id, name, email }, ή null αν κανείς δεν είναι συνδεδεμένος
// (ή αν ο server δεν απαντά, π.χ. στο GitHub Pages). Το app.js τη χρησιμοποιεί με currentUser.then(...).
const currentUser = fetch("api/me")
  .then((apantisi) => {
    const eidos = apantisi.headers.get("Content-Type") || "";
    return apantisi.ok && eidos.includes("application/json") ? apantisi.json() : null;
  })
  .catch(() => null);

/* ---------- 2. Σύνδεσμοι σύνδεσης ---------- */

// "login.html?next=kratisi.html%3Froom%3DA2..." : μετά τη σύνδεση επιστρέφουμε εδώ.
function loginLink() {
  const selida = location.pathname.split("/").pop() || "index.html";
  return "login.html?" + new URLSearchParams({ next: selida + location.search }).toString();
}

// Πού πάμε μετά από σύνδεση ή εγγραφή. ΜΟΝΟ σελίδα του ίδιου site, π.χ. "kratisi.html?room=A2&...".
// Αλλιώς κάποιος θα έστελνε σύνδεσμο login.html?next=https://ψεύτικο-site και θα πήγαινε εκεί τον χρήστη.
function epomeniSelida() {
  const next = new URLSearchParams(location.search).get("next") || "";
  return /^[a-z0-9_-]+\.html(\?[^#]*)?$/i.test(next) ? next : "index.html";
}

/* ---------- 3. Το μενού ---------- */

currentUser.then((user) => {
  const li = document.getElementById("account");
  if (!li) return;
  li.textContent = "";

  if (user) {
    const onoma = document.createElement("span");
    onoma.className = "onoma-xristi";
    onoma.textContent = user.name;

    const koumpi = document.createElement("button");
    koumpi.type = "button";
    koumpi.className = "koumpi-menou";
    koumpi.textContent = "Αποσύνδεση";
    koumpi.addEventListener("click", async () => {
      try {
        await fetch("api/logout", { method: "POST" });
      } catch (e) {
        // ακόμα κι αν ο server δεν απαντά, πηγαίνουμε στην αρχική
      }
      location.href = "index.html";
    });

    li.append(onoma, koumpi);
  } else {
    const link = document.createElement("a");
    const selida = document.body.dataset.page;
    if (selida === "syndesi" || selida === "eggrafi") {
      // Ήδη στη σύνδεση ή την εγγραφή: κρατάμε το ίδιο ?next=, χωρίς να το ξαναβάλουμε μέσα του.
      link.href = "login.html" + location.search;
      if (selida === "syndesi") link.setAttribute("aria-current", "page");
    } else {
      link.href = loginLink();
    }
    link.textContent = "Σύνδεση";
    li.appendChild(link);
  }
});

/* ---------- 4. Φόρμες σύνδεσης και εγγραφής ---------- */

// POST με JSON. Επιστρέφει { ok, status, data }. Χωρίς server: data.error με μήνυμα.
async function steileStoixeiaLogariasmou(url, stoixeia) {
  try {
    const apantisi = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stoixeia)
    });
    const eidos = apantisi.headers.get("Content-Type") || "";
    const data = eidos.includes("application/json") ? await apantisi.json() : {};
    return { ok: apantisi.ok, status: apantisi.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: {} };
  }
}

// Μήνυμα κάτω από ένα πεδίο (κείμενο + aria-invalid). Κενό μήνυμα = καθαρισμός.
function lathosPediouLogariasmou(pedio, minima) {
  document.getElementById(pedio.id + "-sfalma").textContent = minima;
  if (minima) pedio.setAttribute("aria-invalid", "true");
  else pedio.removeAttribute("aria-invalid");
}

// Ελέγχει τα πεδία με τη σειρά, δείχνει τα μηνύματα και βάζει το focus στο πρώτο λάθος.
// elegxoi: [[pedio, minima], ...]. Επιστρέφει true αν όλα είναι σωστά.
function elegxosPedion(elegxoi) {
  elegxoi.forEach(([pedio, minima]) => lathosPediouLogariasmou(pedio, minima));
  const proto = elegxoi.find(([, minima]) => minima);
  if (proto) proto[0].focus();
  return !proto;
}

const EMAIL_MORFI = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ELACHISTOS_KODIKOS = 8;   // ίδιο με το MIN_PASSWORD του server.py

// Σελίδα σύνδεσης (login.html)
const formaSyndesis = document.getElementById("forma-syndesis");
if (formaSyndesis) {
  // Ο σύνδεσμος «Εγγραφή» κρατά το ?next=, για να επιστρέψουμε στη σωστή σελίδα και μετά την εγγραφή.
  document.getElementById("link-eggrafis").href = "register.html" + location.search;

  formaSyndesis.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pedioEmail = document.getElementById("syndesi-email");
    const pedioKodikou = document.getElementById("syndesi-kodikos");
    const minima = document.getElementById("minima-syndesis");
    minima.textContent = "";

    const email = pedioEmail.value.trim();
    const password = pedioKodikou.value;
    const swsta = elegxosPedion([
      [pedioEmail, email ? "" : "Συμπληρώστε το email σας."],
      [pedioKodikou, password ? "" : "Συμπληρώστε τον κωδικό σας."]
    ]);
    if (!swsta) return;

    const apantisi = await steileStoixeiaLogariasmou("api/login", { email, password });
    if (apantisi.ok) {
      location.href = epomeniSelida();
    } else {
      // 401: «Λάθος email ή κωδικός.» – το μήνυμα του server
      minima.textContent = apantisi.data.error || "Ο server δεν απαντά. Δοκιμάστε ξανά σε λίγο.";
      pedioKodikou.value = "";
      pedioKodikou.focus();
    }
  });
}

// Σελίδα εγγραφής (register.html)
const formaEggrafis = document.getElementById("forma-eggrafis");
if (formaEggrafis) {
  document.getElementById("link-syndesis-eggrafi").href = "login.html" + location.search;

  formaEggrafis.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pedioOnomatos = document.getElementById("eggrafi-onoma");
    const pedioEmail = document.getElementById("eggrafi-email");
    const pedioKodikou = document.getElementById("eggrafi-kodikos");
    const minima = document.getElementById("minima-eggrafis");
    minima.textContent = "";

    const name = pedioOnomatos.value.trim();
    const email = pedioEmail.value.trim();
    const password = pedioKodikou.value;
    const swsta = elegxosPedion([
      [pedioOnomatos, name ? "" : "Συμπληρώστε ονοματεπώνυμο."],
      [pedioEmail, !email ? "Συμπληρώστε email."
        : (EMAIL_MORFI.test(email) ? "" : "Το email δεν είναι έγκυρο, π.χ. it2xxxx@hua.gr.")],
      [pedioKodikou, password.length >= ELACHISTOS_KODIKOS ? ""
        : `Ο κωδικός πρέπει να έχει τουλάχιστον ${ELACHISTOS_KODIKOS} χαρακτήρες.`]
    ]);
    if (!swsta) return;

    const apantisi = await steileStoixeiaLogariasmou("api/register", { name, email, password });
    if (apantisi.ok) {
      // 201: ο server μάς έχει ήδη συνδέσει
      location.href = epomeniSelida();
    } else {
      // 400 ή 409 (το email υπάρχει): το μήνυμα του server
      minima.textContent = apantisi.data.error || "Ο server δεν απαντά. Δοκιμάστε ξανά σε λίγο.";
    }
  });
}
