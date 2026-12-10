"""Build the read-only example index from the annotated Korean corpus."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import unicodedata

SCHEMA = """
PRAGMA application_id = 1296649291;
PRAGMA user_version = 1;
CREATE TABLE metadata (revision TEXT NOT NULL);
CREATE TABLE sentences (
    id INTEGER PRIMARY KEY, text TEXT NOT NULL, source TEXT NOT NULL, level TEXT,
    en TEXT, en_original INTEGER, ru TEXT, ru_original INTEGER,
    tokens TEXT NOT NULL, word_count INTEGER NOT NULL
);
CREATE TABLE surface_index (
    term TEXT NOT NULL, sentence_id INTEGER NOT NULL, PRIMARY KEY (term, sentence_id)
) WITHOUT ROWID;
CREATE TABLE lemma_index (
    term TEXT NOT NULL, sentence_id INTEGER NOT NULL, PRIMARY KEY (term, sentence_id)
) WITHOUT ROWID;
"""


def build(source, destination, revision):
    with sqlite3.connect(destination) as db, source.open(encoding="utf-8") as lines:
        db.executescript(SCHEMA)
        db.execute("INSERT INTO metadata VALUES (?)", (revision,))
        for line in lines:
            row = json.loads(line)
            text = row["korean"]
            offsets = [0]
            for character in text:
                offsets.append(offsets[-1] + (2 if ord(character) > 0xFFFF else 1))
            tokens = [
                [unicodedata.normalize("NFC", t["lemma"]), t["pos"], offsets[t["start"]], offsets[t["end"]]]
                for t in row["tokens"]
            ]
            translations = []
            for language in ("en", "ru"):
                value = row["translation"].get(language) or {}
                translations.extend((value.get("text"), value.get("is_original")))
            sentence_id = row["id"]
            db.execute("INSERT INTO sentences VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", (
                sentence_id, text, row["source"], row["level"], *translations,
                json.dumps(tokens, ensure_ascii=False, separators=(",", ":")), row["word_count"],
            ))
            surface = set(re.findall(r"[^\W_]+", unicodedata.normalize("NFC", text)))
            lemmas = {token[0] for token in tokens}
            for table, terms in (("surface_index", surface), ("lemma_index", lemmas)):
                db.executemany(f"INSERT INTO {table} VALUES (?, ?)", ((term, sentence_id) for term in sorted(terms)))
        db.commit()
        db.execute("VACUUM")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--revision", required=True)
    args = parser.parse_args()
    temporary = args.destination.with_suffix(args.destination.suffix + ".tmp")
    with temporary.open("xb"):
        pass
    try:
        build(args.source, temporary, args.revision)
        with temporary.open("rb") as file:
            digest = hashlib.file_digest(file, "sha256").hexdigest()
        temporary.replace(args.destination)
    finally:
        temporary.unlink(missing_ok=True)
    print(json.dumps({"revision": args.revision, "size": args.destination.stat().st_size, "sha256": digest}))


if __name__ == "__main__":
    main()
