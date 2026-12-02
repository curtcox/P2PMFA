#!/usr/bin/env python3
"""Reference implementation of the P2PMFA v0 protocol (spec/protocol-v0.md).

Written separately from the browser code (app/js/core/) so that the two can check each other
through spec/test-vectors.json. Uses the `cryptography` package for X25519, HKDF and HMAC.

    python3 spec/reference/p2pmfa_ref.py --write spec/test-vectors.json   regenerate the vectors
    python3 spec/reference/p2pmfa_ref.py --check spec/test-vectors.json   recompute and compare
"""
import hashlib
import hmac
import json
import os
import sys

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

HERE = os.path.dirname(os.path.abspath(__file__))
WORDLIST_PATH = os.path.join(HERE, "..", "wordlist.txt")
WORDLIST_SHA256 = "6a46068a2f0b7210f883a01377d202cceeaa297a621f472dc21ded945f6447a2"
CODE_PERIOD_SECONDS = 300
KINDS = ["money", "secret", "pickup", "other"]
GRID_ROWS = "ABCDEF"
GRID_COLS = 6


def load_words():
    raw = open(WORDLIST_PATH, "rb").read()
    if hashlib.sha256(raw).hexdigest() != WORDLIST_SHA256:
        raise SystemExit("wordlist.txt does not match the hash in the spec")
    words = raw.decode("ascii").split("\n")[:-1]
    assert len(words) == 256 and len(set(words)) == 256
    return words


WORDS = load_words()


def to_words(data):
    return [WORDS[b] for b in data]


def from_words(words):
    return bytes(WORDS.index(w) for w in words)


def label(text):
    return text.encode("ascii")


def sha256(*parts):
    return hashlib.sha256(b"".join(parts)).digest()


def hkdf(ikm, salt, info, length):
    return HKDF(algorithm=hashes.SHA256(), length=length, salt=salt, info=label(info)).derive(ikm)


def sub(key, info, length):
    """A subkey of a 32-byte secret. Salt is absent (HKDF uses 32 zero bytes)."""
    return hkdf(key, None, info, length)


def hmac256(key, *parts):
    return hmac.new(key, b"".join(parts), hashlib.sha256).digest()


def public_key(private_bytes):
    priv = X25519PrivateKey.from_private_bytes(private_bytes)
    return priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def x25519(private_bytes, peer_public):
    shared = X25519PrivateKey.from_private_bytes(private_bytes).exchange(X25519PublicKey.from_public_bytes(peer_public))
    if shared == bytes(32):
        raise ValueError("low-order public key")
    return shared


def commitment(pub_a, nonce_a):
    return sha256(label("p2pmfa-v0 commit"), pub_a, nonce_a)


def transcript(pub_a, nonce_a, pub_b, nonce_b):
    return sha256(label("p2pmfa-v0 transcript"), pub_a, nonce_a, pub_b, nonce_b)


def pair_secret(shared, transcript_hash):
    return hkdf(shared, transcript_hash, "p2pmfa-v0 pair secret", 32)


def pair_id(k0):
    return sub(k0, "p2pmfa-v0 pair id", 16)


def ratchet(k):
    return sub(k, "p2pmfa-v0 ratchet", 32)


def confirm_words(k):
    return to_words(sub(k, "p2pmfa-v0 confirm", 3))


def direction_key(k, direction):
    assert direction in ("a2b", "b2a")
    return sub(k, "p2pmfa-v0 dir " + direction, 32)


def window(unix_seconds):
    return unix_seconds // CODE_PERIOD_SECONDS


def code_words(dir_key, w):
    return to_words(hmac256(dir_key, label("p2pmfa-v0 code"), w.to_bytes(8, "big"))[:3])


def challenge_kind(challenge):
    return KINDS[challenge[0] >> 6]


def make_challenge(kind, random2):
    return bytes([(KINDS.index(kind) << 6) | (random2[0] & 0x3F), random2[1]])


def response_words(dir_key, challenge):
    assert len(challenge) == 2
    return to_words(hmac256(dir_key, label("p2pmfa-v0 response"), challenge)[:3])


def grid_id(grid_secret):
    return hmac256(grid_secret, label("p2pmfa-v0 grid id"))[:4].hex()


def grid_cell(grid_secret, row, col):
    return to_words(hmac256(grid_secret, label("p2pmfa-v0 grid"), bytes([row, col]))[:2])


def build_vectors():
    priv_a = bytes(range(1, 33))
    priv_b = bytes(range(101, 133))
    nonce_a = bytes([0xA0 + (i % 16) for i in range(16)])
    nonce_b = bytes([0xB0 + (i % 16) for i in range(16)])
    pub_a, pub_b = public_key(priv_a), public_key(priv_b)
    shared = x25519(priv_a, pub_b)
    assert shared == x25519(priv_b, pub_a)
    t = transcript(pub_a, nonce_a, pub_b, nonce_b)
    k0 = pair_secret(shared, t)
    epochs = []
    k = k0
    for e in range(3):
        a2b, b2a = direction_key(k, "a2b"), direction_key(k, "b2a")
        epochs.append({
            "epoch": e,
            "pair_secret": k.hex(),
            "confirm_words": confirm_words(k),
            "a2b_key": a2b.hex(),
            "b2a_key": b2a.hex(),
            "codes": [
                {"unix_seconds": s, "window": window(s), "a2b": code_words(a2b, window(s)), "b2a": code_words(b2a, window(s))}
                for s in (0, 1764633600, 1764633899, 1764633900, 4102444800)
            ],
            "responses": [
                {"challenge": c.hex(), "challenge_words": to_words(c), "kind": challenge_kind(c),
                 "a_proves_to_b": response_words(a2b, c), "b_proves_to_a": response_words(b2a, c)}
                for c in (make_challenge(kind, bytes([0x15 * (i + 1), 0x2B * (i + 1)])) for i, kind in enumerate(KINDS))
            ],
        })
        k = ratchet(k)
    grid_secret = bytes(range(200, 232))
    return {
        "comment": "Generated by spec/reference/p2pmfa_ref.py. Byte strings are lowercase hex. See spec/protocol-v0.md.",
        "version": 0,
        "wordlist_sha256": WORDLIST_SHA256,
        "code_period_seconds": CODE_PERIOD_SECONDS,
        "pairing": {
            "a_private": priv_a.hex(), "a_public": pub_a.hex(), "a_nonce": nonce_a.hex(),
            "b_private": priv_b.hex(), "b_public": pub_b.hex(), "b_nonce": nonce_b.hex(),
            "commitment": commitment(pub_a, nonce_a).hex(),
            "shared": shared.hex(),
            "transcript": t.hex(),
            "pair_id": pair_id(k0).hex(),
        },
        "epochs": epochs,
        "grid": {
            "secret": grid_secret.hex(),
            "id": grid_id(grid_secret),
            "cells": {f"{GRID_ROWS[r]}{c + 1}": grid_cell(grid_secret, r, c) for r in range(len(GRID_ROWS)) for c in range(GRID_COLS)},
        },
        "words": {"bytes": "00017f80feff", "words": to_words(bytes.fromhex("00017f80feff"))},
    }


def main(argv):
    if len(argv) != 2 or argv[0] not in ("--write", "--check"):
        print(__doc__)
        return 2
    vectors = build_vectors()
    text = json.dumps(vectors, indent=2) + "\n"
    if argv[0] == "--write":
        open(argv[1], "w").write(text)
        print(f"wrote {argv[1]}")
        return 0
    if open(argv[1]).read() != text:
        print(f"{argv[1]} does not match the reference implementation", file=sys.stderr)
        return 1
    print(f"{argv[1]} matches the reference implementation")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
