#!/usr/bin/env python3
"""Independent FK2 signed-link tokens (spec/link-v1.md), reusing the presence-v1 primitives."""
import json
import sys
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, utils
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from evidence_ref import decode, encode
from presence_ref import compact, context_bytes, derive, public

PREFIX = "P2PMFA-LINK1."
LABEL = b"p2pmfa-link-v1"
MAX_LIFETIME = 31_622_400


def seal(secret, signer, context, cid, issued, expires, salt, iv):
    assert len(cid) == 94 and 0 <= issued < expires <= issued + MAX_LIFETIME
    plain = compact([cid, issued, expires]).ljust(128).encode("ascii")
    assert len(plain) == 128
    aad = context_bytes(context, LABEL)
    r, s = utils.decode_dss_signature(signer.sign(aad + plain, ec.ECDSA(hashes.SHA256(), deterministic_signing=True)))
    ct = AESGCM(derive(secret, salt, aad)).encrypt(iv, plain + r.to_bytes(32, "big") + s.to_bytes(32, "big"), aad)
    return PREFIX + encode(salt + iv + ct)


def open_token(secret, raw_public, context, token, cid, now):
    assert token.startswith(PREFIX)
    raw = decode(token[len(PREFIX):], 252)
    aad = context_bytes(context, LABEL)
    signed = AESGCM(derive(secret, raw[:32], aad)).decrypt(raw[32:44], raw[44:], aad)
    plain, signature = signed[:128], signed[128:]
    key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw_public)
    key.verify(utils.encode_dss_signature(int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:], "big")), aad + plain, ec.ECDSA(hashes.SHA256()))
    value = json.loads(plain)
    assert compact(value).ljust(128).encode() == plain and len(value) == 3
    assert type(value[1]) is int and type(value[2]) is int and 0 <= value[1] < value[2] <= value[1] + MAX_LIFETIME
    assert value[0] == cid and value[1] <= now + 300 and now < value[2]
    return value


def build_vectors():
    a = ec.derive_private_key(1, ec.SECP256R1())
    b = ec.derive_private_key(2, ec.SECP256R1())
    secret = bytes(range(32))
    # A 1,000-byte document: six size bytes, then 86 characters of digest ending in A, Q, g or w.
    cid = "AAAAAAPo" + "".join("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[(i * 7) % 64] for i in range(85)) + "A"
    assert len(cid) == 94
    issued = 1796212800
    result = []
    for index, (signer, direction) in enumerate([(a, "a2b"), (b, "b2a")]):
        ctx = {"pairId": encode(bytes(range(16))), "epoch": 3, "direction": direction}
        salt, iv = bytes(range(40 + index, 72 + index)), bytes(range(120 + index, 132 + index))
        token = seal(secret, signer, ctx, cid, issued, issued + 30 * 86400, salt, iv)
        assert len(token) == 349 and open_token(secret, public(signer), ctx, token, cid, issued) == [cid, issued, issued + 30 * 86400]
        result.append({"context": ctx, "publicKey": encode(public(signer)), "issued": issued, "expires": issued + 30 * 86400, "token": token})
    return {"comment": "Public fixtures only. ECDSA deterministic signing is used only for repeatable reference vectors.",
            "secret": secret.hex(), "cid": cid, "vectors": result}


def main(args):
    if len(args) != 2 or args[0] not in ("--check", "--write"):
        return 2
    text = json.dumps(build_vectors(), indent=2) + "\n"
    if args[0] == "--write":
        Path(args[1]).write_text(text)
    elif Path(args[1]).read_text() != text:
        print("Signed-link vectors do not match", file=sys.stderr)
        return 1
    print(f"{args[1]} matches the independent signed-link reference")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
