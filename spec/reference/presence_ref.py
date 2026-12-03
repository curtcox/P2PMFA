#!/usr/bin/env python3
"""Independent A4 signed/encrypted message and signing-key offer vectors."""
import hashlib
import hmac
import json
import sys
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from evidence_ref import decode, encode


def compact(value):
    return json.dumps(value, ensure_ascii=True, separators=(",", ":"))


def context_bytes(context, label=b"p2pmfa-presence-v1"):
    assert type(context["epoch"]) is int and 0 <= context["epoch"] < 2**53
    return label + decode(context["pairId"], 16) + context["epoch"].to_bytes(8, "big") + bytes([("a2b", "b2a").index(context["direction"])])


def derive(secret, salt, info):
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=info).derive(secret)


def public(key):
    return key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def offer(secret, context, raw):
    key = derive(secret, b"", context_bytes(context, b"p2pmfa-presence-key-v1"))
    value = [decode(context["pairId"], 16).hex(), context["epoch"], context["direction"], encode(raw), encode(hmac.digest(key, raw, "sha256"))]
    return "P2PMFA-A4KEY1." + encode(compact(value).encode())


def seal(secret, signer, context, event, salt, iv):
    plain = compact(event).ljust(512).encode("ascii")
    assert len(plain) == 512
    aad = context_bytes(context)
    signature = signer.sign(aad + plain, ec.ECDSA(hashes.SHA256(), deterministic_signing=True))
    r, s = utils.decode_dss_signature(signature)
    raw_sig = r.to_bytes(32, "big") + s.to_bytes(32, "big")
    ciphertext = AESGCM(derive(secret, salt, aad)).encrypt(iv, plain + raw_sig, aad)
    return {"type": "p2pmfa-presence", "version": 1, "salt": encode(salt), "iv": encode(iv), "ciphertext": encode(ciphertext)}


def open_message(secret, raw_public, context, envelope, now):
    assert set(envelope) == {"type", "version", "salt", "iv", "ciphertext"}
    assert envelope["type"] == "p2pmfa-presence" and envelope["version"] == 1
    aad = context_bytes(context)
    signed = AESGCM(derive(secret, decode(envelope["salt"], 32), aad)).decrypt(decode(envelope["iv"], 12), decode(envelope["ciphertext"], 592), aad)
    plain, signature = signed[:512], signed[512:]
    key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw_public)
    key.verify(utils.encode_dss_signature(int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:], "big")), aad + plain, ec.ECDSA(hashes.SHA256()))
    event = json.loads(plain)
    assert compact(event).ljust(512).encode() == plain and len(event) == 9
    assert event[0] in ("question", "answer") and event[4] in ("money", "secret", "pickup", "other") and type(event[8]) is bool
    decode(event[1], 16)
    assert type(event[2]) is int and type(event[3]) is int and 0 <= event[2] < event[3] <= event[2] + 120
    assert event[2] <= now + 30 and event[3] > now
    if event[0] == "question":
        assert event[5:8] == [None, None, None]
    else:
        assert event[5] in ("yes", "not-me")
        decode(event[6], 16)
        decode(event[7], 32)
    return event


def build_vectors():
    a = ec.derive_private_key(1, ec.SECP256R1())
    b = ec.derive_private_key(2, ec.SECP256R1())
    secret = bytes(range(32))
    context = {"pairId": encode(bytes(range(16))), "epoch": 3, "direction": "a2b"}
    question = ["question", encode(bytes(range(80, 96))), 1796212800, 1796212920, "money", None, None, None, False]
    digest = encode(hashlib.sha256(context_bytes(context) + compact(question).encode()).digest())
    answer = ["answer", encode(bytes(range(81, 97))), 1796212801, 1796212920, "money", "not-me", question[1], digest, False]
    words = Path(__file__).parents[1].joinpath("wordlist.txt").read_text().splitlines()
    confirm = hashlib.sha256(b"p2pmfa-presence-confirm-v1" + bytes(range(16)) + (3).to_bytes(8, "big") + public(a) + public(b)).digest()
    result = []
    for index, (signer, event, direction) in enumerate([(a, question, "a2b"), (b, answer, "b2a")]):
        ctx = {**context, "direction": direction}
        salt, iv = bytes(range(32 + index, 64 + index)), bytes(range(100 + index, 112 + index))
        envelope = seal(secret, signer, ctx, event, salt, iv)
        assert open_message(secret, public(signer), ctx, envelope, event[2]) == event
        result.append({"secret": secret.hex(), "context": ctx, "publicKey": encode(public(signer)), "event": event,
                       "key": derive(secret, salt, context_bytes(ctx)).hex(), "envelope": envelope,
                       "offer": offer(secret, ctx, public(signer))})
    return {"comment": "Public fixtures only. ECDSA deterministic signing is used only for repeatable reference vectors.",
            "confirmation": [words[x] for x in confirm[:3]], "questionDigest": digest, "vectors": result}


def main(args):
    if len(args) != 2 or args[0] not in ("--check", "--write"):
        return 2
    text = json.dumps(build_vectors(), indent=2) + "\n"
    if args[0] == "--write":
        Path(args[1]).write_text(text)
    elif Path(args[1]).read_text() != text:
        print("Signed presence vectors do not match", file=sys.stderr)
        return 1
    print(f"{args[1]} matches the independent presence reference")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
