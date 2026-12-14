"""Κρατήσεις αιθουσών μελέτης – server.py (τέλος Εργαστηρίου 4: λογαριασμοί χρηστών)

Πώς δουλεύει:
1. Ο Flask σερβίρει τις σελίδες της λίστας PUBLIC_FILES και ΜΟΝΟ αυτές.
2. Χρήστες και κρατήσεις αποθηκεύονται στη βάση SQLite bookings.db (πίνακες users και bookings).
3. Ο κωδικός αποθηκεύεται μόνο ως hash. Ο server θυμάται ποιος είναι συνδεδεμένος
   με υπογεγραμμένο cookie (session), που υπογράφεται με το SECRET_KEY.
4. Κράτηση, αλλαγή και ακύρωση γίνονται μόνο με σύνδεση, και αλλαγή/ακύρωση μόνο από τον κάτοχο.

Το συμβόλαιο του API είναι στο README.md.

Εκκίνηση:
    export SECRET_KEY="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
    pip install -r requirements.txt
    python3 server.py
"""

import os
import random
import re
import secrets
import sqlite3
from datetime import date, datetime
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "bookings.db"

# Τα μόνα αρχεία που επιτρέπεται να δει ο browser. Όχι server.py, όχι bookings.db.
PUBLIC_FILES = {
    "index.html", "kratisi.html", "kratiseis.html", "style.css", "app.js",
    "login.html", "register.html", "account.js",
}

# ---------- Αίθουσες (ίδιες με τη λίστα AITHOUSES στο app.js) ----------

ROOMS = [
    {"id": "A1", "name": "A1", "floor": "Ισόγειο",    "seats": 4,  "features": "Πίνακας, πρίζες"},
    {"id": "A2", "name": "A2", "floor": "Ισόγειο",    "seats": 6,  "features": "Οθόνη, πρίζες"},
    {"id": "B1", "name": "B1", "floor": "1ος όροφος", "seats": 2,  "features": "Ήσυχος χώρος"},
    {"id": "B2", "name": "B2", "floor": "1ος όροφος", "seats": 8,  "features": "Οθόνη, πίνακας"},
    {"id": "B3", "name": "B3", "floor": "1ος όροφος", "seats": 4,  "features": "Πρόσβαση με αμαξίδιο"},
    {"id": "C1", "name": "Γ1", "floor": "2ος όροφος", "seats": 10, "features": "Προβολικό"},
    {"id": "C2", "name": "Γ2", "floor": "2ος όροφος", "seats": 2,  "features": "Πρίζες"},
]
ROOM_IDS = {r["id"] for r in ROOMS}

# Κάθε κράτηση διαρκεί μία ώρα. Έναρξη από τις 09:00 έως τις 16:00.
TIMES = [f"{h:02d}:00" for h in range(9, 17)]

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MIN_PASSWORD = 8

app = Flask(__name__, static_folder=None)
app.json.ensure_ascii = False                  # τα ελληνικά να φαίνονται κανονικά στο JSON
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024   # όχι τεράστια αιτήματα

# Το κλειδί που υπογράφει το cookie της σύνδεσης. Έρχεται από το τερματικό (export SECRET_KEY=...),
# ΠΟΤΕ από αρχείο του repository. Αν λείπει, φτιάχνουμε προσωρινό: δουλεύει, αλλά σε κάθε
# επανεκκίνηση του server αλλάζει, και όλοι αποσυνδέονται.
app.secret_key = os.environ.get("SECRET_KEY")
if not app.secret_key:
    print("ΠΡΟΣΟΧΗ: δεν ορίστηκε SECRET_KEY. Σε κάθε επανεκκίνηση του server θα αποσυνδέεστε.")
    app.secret_key = secrets.token_hex(32)
app.config["SESSION_COOKIE_HTTPONLY"] = True    # το JavaScript της σελίδας δεν διαβάζει το cookie
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"   # δεν στέλνεται σε αιτήματα από ξένα sites


# ---------- Βάση δεδομένων ----------

def get_db():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")      # η SQLite ελέγχει τα REFERENCES μόνο με αυτό
    return db


def create_tables():
    """Δημιουργεί τους πίνακες αν δεν υπάρχουν, και κάνει το migration της στήλης user_id."""
    with get_db() as db:
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                name          TEXT NOT NULL,
                email         TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created       TEXT NOT NULL
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS bookings (
                id      INTEGER PRIMARY KEY AUTOINCREMENT,
                code    TEXT NOT NULL UNIQUE,
                room    TEXT NOT NULL,
                date    TEXT NOT NULL,
                time    TEXT NOT NULL,
                name    TEXT NOT NULL,
                email   TEXT NOT NULL,
                purpose TEXT NOT NULL DEFAULT '',
                user_id INTEGER REFERENCES users(id),
                UNIQUE(room, date, time)
            )
            """
        )
        # Migration: η βάση του Εργαστηρίου 3 έχει ήδη πίνακα bookings, χωρίς user_id.
        # Το CREATE TABLE IF NOT EXISTS δεν τον αλλάζει, οπότε προσθέτουμε τη στήλη με ALTER TABLE.
        # Οι παλιές κρατήσεις μένουν, με user_id = NULL (χωρίς κάτοχο).
        columns = [row["name"] for row in db.execute("PRAGMA table_info(bookings)")]
        if "user_id" not in columns:
            db.execute("ALTER TABLE bookings ADD COLUMN user_id INTEGER REFERENCES users(id)")


def new_code(db):
    """Νέος κωδικός κράτησης, π.χ. ΚΡ-4821, που δεν υπάρχει ήδη."""
    while True:
        code = f"ΚΡ-{random.randint(1000, 9999)}"
        if db.execute("SELECT 1 FROM bookings WHERE code = ?", (code,)).fetchone() is None:
            return code


# ---------- Χρήστες και session ----------

def current_user():
    """Ο χρήστης του session (sqlite3.Row με id, name, email) ή None αν κανείς δεν είναι συνδεδεμένος."""
    user_id = session.get("user_id")
    if user_id is None:
        return None
    with get_db() as db:
        user = db.execute("SELECT id, name, email FROM users WHERE id = ?", (user_id,)).fetchone()
    if user is None:          # π.χ. σβήστηκε η βάση: το παλιό cookie δεν αντιστοιχεί σε χρήστη
        session.clear()
    return user


def user_json(user):
    """Τα στοιχεία του χρήστη που επιστρέφονται στον browser. Ποτέ το password_hash."""
    return {"id": user["id"], "name": user["name"], "email": user["email"]}


def need_login():
    return jsonify({"error": "Χρειάζεται σύνδεση."}), 401


def json_body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else None


# ---------- Έλεγχοι ----------

def check_date_time(d, t):
    """Επιστρέφει μήνυμα λάθους, ή None αν η ημερομηνία και η ώρα είναι έγκυρες."""
    if not isinstance(d, str) or not DATE_RE.match(d):
        return "Η ημερομηνία πρέπει να έχει τη μορφή ΕΕΕΕ-ΜΜ-ΗΗ."
    try:
        dt = datetime.strptime(d, "%Y-%m-%d").date()
    except ValueError:
        return "Η ημερομηνία δεν υπάρχει."
    if dt < date.today():
        return "Η ημερομηνία έχει περάσει. Διαλέξτε σημερινή ή μελλοντική ημέρα."
    if dt.weekday() == 6:
        return "Η βιβλιοθήκη είναι κλειστή την Κυριακή."
    if t not in TIMES:
        return "Η ώρα πρέπει να είναι από 09:00 έως 16:00, ακριβώς στην ώρα."
    return None


# ---------- Σελίδες ----------

@app.get("/")
def home():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/<path:filename>")
def public_file(filename):
    if filename not in PUBLIC_FILES:
        abort(404)
    return send_from_directory(BASE_DIR, filename)


# ---------- Λογαριασμοί ----------

@app.post("/api/register")
def register():
    data = json_body()
    if data is None:
        return jsonify({"error": "Τα στοιχεία πρέπει να σταλούν ως JSON."}), 400

    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()     # πάντα με μικρά γράμματα
    password = data.get("password", "")

    if not name or len(name) > 100:
        return jsonify({"error": "Συμπληρώστε ονοματεπώνυμο (έως 100 χαρακτήρες)."}), 400
    if not EMAIL_RE.match(email) or len(email) > 254:
        return jsonify({"error": "Γράψτε ένα έγκυρο email, π.χ. it2xxxx@hua.gr."}), 400
    if not isinstance(password, str) or len(password) < MIN_PASSWORD or len(password) > 200:
        return jsonify({"error": f"Ο κωδικός πρέπει να έχει τουλάχιστον {MIN_PASSWORD} χαρακτήρες."}), 400

    with get_db() as db:
        try:
            # Αποθηκεύεται μόνο το hash του κωδικού, ποτέ ο ίδιος ο κωδικός.
            cur = db.execute(
                "INSERT INTO users (name, email, password_hash, created) VALUES (?, ?, ?, ?)",
                (name, email, generate_password_hash(password), datetime.now().isoformat(timespec="seconds")),
            )
        except sqlite3.IntegrityError:
            # email UNIQUE: υπάρχει ήδη λογαριασμός με αυτό το email
            return jsonify({"error": "Υπάρχει ήδη λογαριασμός με αυτό το email."}), 409
        user_id = cur.lastrowid

    session.clear()
    session["user_id"] = user_id          # μετά την εγγραφή ο χρήστης είναι συνδεδεμένος
    return jsonify({"id": user_id, "name": name, "email": email}), 201


@app.post("/api/login")
def login():
    data = json_body()
    if data is None:
        return jsonify({"error": "Τα στοιχεία πρέπει να σταλούν ως JSON."}), 400

    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")

    with get_db() as db:
        user = db.execute(
            "SELECT id, name, email, password_hash FROM users WHERE email = ?", (email,)
        ).fetchone()

    # Το ίδιο μήνυμα για λάθος email και για λάθος κωδικό: δεν αποκαλύπτουμε ποια email υπάρχουν.
    if user is None or not isinstance(password, str) or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Λάθος email ή κωδικός."}), 401

    session.clear()
    session["user_id"] = user["id"]
    return jsonify(user_json(user)), 200


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify({"message": "Αποσυνδεθήκατε."}), 200


@app.get("/api/me")
def me():
    user = current_user()
    if user is None:
        return need_login()
    return jsonify(user_json(user)), 200


# ---------- Αίθουσες ----------

@app.get("/api/rooms")
def list_rooms():
    d = request.args.get("date", "")
    t = request.args.get("time", "")
    error = check_date_time(d, t)
    if error:
        return jsonify({"error": error}), 400

    with get_db() as db:
        rows = db.execute("SELECT room FROM bookings WHERE date = ? AND time = ?", (d, t)).fetchall()
    taken = {row["room"] for row in rows}
    return jsonify([{**r, "free": r["id"] not in taken} for r in ROOMS])


# ---------- Κρατήσεις ----------
# Το GET /api/bookings (όλες οι κρατήσεις με ονόματα) καταργήθηκε στο Εργαστήριο 4.

@app.get("/api/my-bookings")
def my_bookings():
    user = current_user()
    if user is None:
        return need_login()
    with get_db() as db:
        rows = db.execute(
            "SELECT code, room, date, time FROM bookings WHERE user_id = ? ORDER BY date, time, room",
            (user["id"],),
        ).fetchall()
    return jsonify([dict(row) for row in rows]), 200


@app.post("/api/bookings")
def create_booking():
    user = current_user()
    if user is None:
        return need_login()

    data = json_body()
    if data is None:
        return jsonify({"error": "Τα στοιχεία πρέπει να σταλούν ως JSON."}), 400

    room = str(data.get("room", "")).strip()
    d = str(data.get("date", "")).strip()
    t = str(data.get("time", "")).strip()
    purpose = str(data.get("purpose", "")).strip()

    # Ο server ελέγχει ξανά ό,τι έλεγξε η φόρμα: δεν εμπιστεύεται τον browser.
    if room not in ROOM_IDS:
        return jsonify({"error": "Η αίθουσα δεν υπάρχει."}), 400
    error = check_date_time(d, t)
    if error:
        return jsonify({"error": error}), 400
    if len(purpose) > 100:
        return jsonify({"error": "Ο σκοπός είναι έως 100 χαρακτήρες."}), 400

    with get_db() as db:
        code = new_code(db)
        try:
            # Όνομα και email από τον λογαριασμό, όχι από το JSON: κανείς δεν κλείνει στο όνομα άλλου.
            db.execute(
                "INSERT INTO bookings (code, room, date, time, name, email, purpose, user_id) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (code, room, d, t, user["name"], user["email"], purpose, user["id"]),
            )
        except sqlite3.IntegrityError:
            # UNIQUE(room, date, time): κάποιος άλλος την έκλεισε πρώτος
            return jsonify({"error": "Η αίθουσα μόλις κρατήθηκε από κάποιον άλλο. Διαλέξτε άλλη ώρα."}), 409

    return jsonify({"code": code, "room": room, "date": d, "time": t, "name": user["name"]}), 201


def own_booking(db, code, user):
    """Βρίσκει την κράτηση και ελέγχει τον κάτοχο. Επιστρέφει (row, None) ή (None, απάντηση σφάλματος)."""
    row = db.execute("SELECT room, user_id FROM bookings WHERE code = ?", (code,)).fetchone()
    if row is None:
        return None, (jsonify({"error": "Δεν υπάρχει κράτηση με αυτόν τον κωδικό."}), 404)
    if row["user_id"] != user["id"]:
        return None, (jsonify({"error": "Αυτή η κράτηση δεν είναι δική σας."}), 403)
    return row, None


@app.put("/api/bookings/<code>")
def change_booking(code):
    user = current_user()
    if user is None:
        return need_login()

    data = json_body()
    if data is None:
        return jsonify({"error": "Τα στοιχεία πρέπει να σταλούν ως JSON."}), 400

    code = code.strip()
    d = str(data.get("date", "")).strip()
    t = str(data.get("time", "")).strip()

    # Ίδιοι έλεγχοι με το POST
    error = check_date_time(d, t)
    if error:
        return jsonify({"error": error}), 400

    with get_db() as db:
        row, error_response = own_booking(db, code, user)
        if error_response:
            return error_response
        try:
            db.execute("UPDATE bookings SET date = ?, time = ? WHERE code = ?", (d, t, code))
        except sqlite3.IntegrityError:
            # UNIQUE(room, date, time): η αίθουσα είναι ήδη κρατημένη τη νέα ώρα
            return jsonify({"error": "Η αίθουσα είναι ήδη κρατημένη τη νέα ημέρα και ώρα. Διαλέξτε άλλη."}), 409

    return jsonify({
        "message": f"Η κράτηση {code} άλλαξε σε {d} στις {t}.",
        "code": code, "room": row["room"], "date": d, "time": t,
    }), 200


@app.delete("/api/bookings/<code>")
def cancel_booking(code):
    # Δεν χρειάζεται σώμα (JSON): την ταυτότητα την αποδεικνύει η σύνδεση, όχι το email.
    user = current_user()
    if user is None:
        return need_login()

    code = code.strip()
    with get_db() as db:
        _, error_response = own_booking(db, code, user)
        if error_response:
            return error_response
        db.execute("DELETE FROM bookings WHERE code = ?", (code,))

    return jsonify({"message": f"Η κράτηση {code} ακυρώθηκε."}), 200


# ---------- Σφάλματα ----------

@app.errorhandler(404)
def not_found(e):
    if request.path.startswith("/api/"):
        return jsonify({"error": "Δεν υπάρχει αυτή η διεύθυνση του API."}), 404
    return "404 – Η σελίδα δεν βρέθηκε.", 404


@app.errorhandler(405)
def not_allowed(e):
    return jsonify({"error": "Αυτή η μέθοδος δεν επιτρέπεται εδώ."}), 405


# Οι πίνακες (και το migration) ετοιμάζονται μόλις φορτωθεί το αρχείο, ώστε να γίνονται
# και όταν τον server τον ξεκινά άλλο πρόγραμμα (π.χ. PythonAnywhere), όχι μόνο το python3 server.py.
create_tables()

if __name__ == "__main__":
    # debug=True: ο server ξαναφορτώνει μόνος του όταν αλλάζει το server.py.
    # Μόνο για το εργαστήριο, όχι για πραγματική χρήση.
    app.run(host="0.0.0.0", port=8000, debug=True)
