# Response evidence file v1

This format encrypts a UTF-8 response-note export. It is separate from the pairing protocol.
It does not use, export or derive anything from pair secrets. It is not a signature: anyone
with the opening key can create a replacement file. It does not prove who wrote a note or
when an event happened.

Use WebCrypto AES-256-GCM in the browser and `cryptography` AESGCM in the Python reference.
For each export generate a fresh, independent 32-byte key and 12-byte IV with the platform
cryptographic random generator. Use the exact ASCII bytes `p2pmfa-response-evidence-v1`
as additional authenticated data (no trailing newline). The authentication tag is 128 bits
and is appended to the ciphertext, as both libraries return it. No password or KDF is used.

The encrypted JSON file has exactly these fields:

```json
{"type":"p2pmfa-response-evidence","version":1,"alg":"A256GCM","iv":"…","ciphertext":"…"}
```

The separate, secret key JSON file has exactly these fields:

```json
{"type":"p2pmfa-response-key","version":1,"key":"…"}
```

Byte strings use canonical, unpadded base64url. JSON field order and whitespace do not matter.
Readers reject missing or additional fields, unsupported type/version/algorithm, noncanonical
encoding, wrong key/IV lengths, a ciphertext shorter than the tag, failed authentication and
invalid UTF-8. Maximum plaintext is 1 MiB, bundle file 2 MiB, key file 256 bytes. Limits apply
before cryptographic operations; file readers also check size before reading a selected file.
JSON duplicate member names follow the standard JavaScript parser's last-value behavior.

Keep both files to open the notes. Send the encrypted file and its key through separate
channels; anyone with both can read the notes. Losing the key makes recovery impossible.
Download folders, backups and sharing tools may retain copies of either file. Deleting
local notes or locking the app cannot revoke an exported key. Encryption hides the text,
but reveals its approximate length. Local originals remain readable in browser storage.
Opening a file never replaces those originals. Decrypted text must be rendered as text,
never executed as HTML. The app uploads neither file.

`reference/evidence_ref.py` independently generates `evidence-vectors.json` with fixed
test-only keys and IVs; never use those values for real notes. `npm run vectors` checks
both the identity and evidence vectors. The JavaScript tests decrypt Python's vectors.
The Python tool also opens exported files without this app:

```sh
python3 spec/reference/evidence_ref.py --open encrypted.json key.json notes.txt
```

The command creates a new plaintext file and refuses to overwrite an existing file. Treat
that output like an unencrypted export. This format still needs external security review.
