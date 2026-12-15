# Publish an encrypted response-note file

From **Save encrypted notes**, choose **Publish an encrypted file address**. First save both
the encrypted notes and their separate opening key using the existing offline export. Keep
that original key safe: publishing cannot recover it. This screen supports encrypted files
up to 16 KiB, the pinned DBA frame's request-body limit. Larger exports still work offline.

## Prepare and connect

Choose the encrypted notes file and its matching opening key, then enter your DBA circle
gate ID. **Check these files and prepare locally** authenticates the file using the existing
AES-GCM evidence format. It does not show or save the opened text. File choices clear after
reading them; the opening key never enters the publishing ledger, grants, URL or provider
requests. The encrypted file's exact bytes are preserved.

The local ledger holds at most twenty records and does not automatically evict them. Preparing
the same ciphertext again, including in another tab, returns its existing intent. An uncertain
record stays uncertain. A different circle cannot silently create another intent for that file.
Saved prepared records can be selected without choosing the key again; they were authenticated
when first prepared. Their original HashBin account and DBA circle account stay pinned.

Link your own HashBin account to DBA, and set up an active circle with at least two other
approvers and a minimum fifteen-second wait. Each helper must accept. Read the separate
publishing disclosure and consent on this screen. Connecting alone does not publish anything.
On DBA's approval page, copy the displayed narrowed grants into **Edit the grants**. The app
checks the returned grants and reads the circle's current aggregate policy, without its roster.

The writing grant is limited to one exact operation: SHA-512 content address and byte length
in HashBin's 256t format, random operation ID, one month, a one-cent HashBin publishing cap,
and `text/plain` transport for the JSON bundle. It allows one use and requires the chosen
circle, a minimum wait, deny timeout and no reused approval or owner alternative. The separate
operation receipt grant and exact-circle policy-read grant each have a one-cent monthly cap.
Publishing allows six exact-operation receipt reads in total. Recovery separately requests
twenty reads, so the pinned frame asks for fresh read-only approval instead of reusing the
broader publishing credential. The app rejects missing or wider allowances.
DBA enrollment and authorization have separate fees shown on its own approval page.

## Publish and share

Choose **Publish this encrypted file with approvals and a wait** separately. Before the POST,
the app rereads the live circle policy and commits a durable, atomic claim as unconfirmed.
Concurrent tabs cannot claim it twice. Stops, missing storage, stale or changed policy and
account changes prevent a new dispatch. HashBin independently binds the operation and original
account, checks the content address before storage or debit, and permanently claims dispatch.

Success requires an authenticated original-charge receipt, an independent receipt GET, public
metadata, and byte-for-byte readback of the encrypted file. The confirmed address and original
charge remain visible offline. No service receipt proves that another person opened the notes.

Give the confirmed address to the recipient you choose. Give the opening key another way,
such as in person or on a call you made to a number you already know. They can save the
encrypted file from that address, then use **Open encrypted notes** with its key, offline and
without pairing. Encryption does not prove who wrote the notes or whether they are true.

Anyone with the address can download the ciphertext; someone with both ciphertext and key
can read it. Copies may outlive the paid retention. The app cannot recall them. Your original
response notes remain separately readable in this browser.

## Uncertainty and stopping

If the reply is lost, do not upload again. Reload and use **Connect to check this saved file**,
then separately **Check the saved receipt without uploading**. This connection requests only
`hashbin:uploads:read` for the original exact operation, with no writing grant or circle read.
It works even when the current circle policy is unavailable or has a pending change. A changed
HashBin account is refused. Missing or incomplete service receipts stay unconfirmed. Readback
rate limits also stay unconfirmed; they do not trigger more bandwidth spending or another POST.

Navigation, hiding, lock and sharing stop disconnect the frame and suppress late results.
Stopping cannot undo a paid dispatch or shorten a service wait. The pinned frame keeps one
credential per app origin: HashBin connection stops local background alerts before replacing
permissions. Reconnect those routes afterwards and remove old SubEtha endpoints to stop rent.
These grants protect this credential's publishing path. The separate local-only
[account-bound checkpoint](phase2-integration.md#hashbin-account-bound-publishing-checkpoint)
closes alternate publishing/retention paths on a bound account. The app's
[binding setup and release review](account-circle.md) also pass local service acceptance;
production activation remains.

## Validation and remaining work

Unit checks cover local authentication, key/plaintext exclusion, content addressing, separate
practice/evidence consent, exact receipts, tampering, lost success and narrow recovery grants.
Chromium checks join the screen to real WebCrypto/IndexedDB with simulated frame/provider
traffic: separate actions, reload/offline proof, duplicate preparation, two-tab claims, stop,
wrong keys, size bounds, policy/account substitution, failed writes and navigation/hide during
opening. The pinned local service checkpoint also publishes encrypted invented notes through
real HashBin/DBA quorum and wait, independently opens the retrieved ciphertext, recovers a lost
success without another debit, and rejects repeat operations and rate-limited readback.

`npm run test:evidence-publish:browser` joins the actual screens and immutable DBA frames to
the pinned local services, following real account-binding setup. It downloads both files
through the export screen, prepares locally, reviews and narrows the exact real owner grants,
checks helper quorum plus the minimum server wait, loses one successful paid reply, reloads
and obtains fresh read-only approval. Independent receipt/ciphertext readback recovers the
original charge without another upload. Stopping preserves offline proof, and the downloaded
ciphertext opens offline with the original key. Requests and ledger are checked for key and
plaintext exclusion. The full `test:phase2:browser` command includes this scenario. See
[local service reproduction](phase2-integration.md).

Actual device/file behavior and production account-binding acceptance remain. HashBin keeps
account-circle setup off in production until its owner turns on `CIRCLE_ACTIVATION`. No production note or
provider account is used by these tests.
