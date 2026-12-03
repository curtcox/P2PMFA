# Verifiable releases

The static app has no compilation step. A release packages its committed app and site files,
redirect Worker, deployment configs, protocol files, disclosures and dependency lockfile.
Tests and `.assetsignore` files are excluded. Private files outside those paths and untracked
files are never included. Changes to Wrangler's exclusion rules require a packaging review.

```sh
npm run release:build
```

This writes `dist/release/p2pmfa-release.tar`, `manifest.json` and `SHA256SUMS`.
The archive contains the manifest too. Each manifest entry names a path, byte length and
SHA-256. Its source section names the full commit, tree and Git object format (this repository
uses SHA-256 object ids). The archive has sorted names, fixed permissions, zero timestamps and
no owner names. It needs Python 3's standard library and Git, with no downloaded packaging tools.

The builder reads Git objects from **HEAD**, not working files. Commit changes before packaging
them. A dirty checkout produces the committed version. To reproduce a different commit, add
`-- --commit FULL_COMMIT_ID` to the build command.

## Check a downloaded archive

Get the expected full commit id through a source you trust, check out the public repository,
then rebuild and compare every archive byte:

```sh
npm run release:verify -- /path/to/downloaded/p2pmfa-release.tar --commit FULL_COMMIT_ID
```

Do not take the expected commit only from an untrusted archive. Verification never extracts
the downloaded file. A changed payload, manifest or archive header fails the comparison.
`SHA256SUMS` helps catch download damage, but checksums alone do not authenticate a publisher.

A source archive is evidence of specific file bytes. It does not prove that a deployed server
currently serves them, that the code is safe, or that a browser has loaded the expected version.
The fixed app origin remains `https://app.p2pmfa.org`; do not run the identity app from an
archive host or move existing pair keys to another origin.

## CI files and signed HashBin publication

After every successful verification job, CI saves the archive, manifest and checksums as the
`p2pmfa-release` artifact for 90 days. A release from a pull request is a test artifact;
it is never automatically published to HashBin. Each checkout checks that the fetched ref
still names the triggering commit. If the branch advanced, rerun CI on the current commit.

The optional `publish` job runs after verification on `main` pushes and manual CI runs.
It downloads that run's artifact and reproduces it before any paid service call.
It uses `curtcox/dba-actions` pinned to commit
`47acb871472cef632840fcdbd28ea2469beb5a7b`. `setup-dba` exchanges GitHub's job identity
for a short-lived device-bound credential; no publishing secret is stored in this repo.
`hashbin-publish` uploads the archive, asks DBA to sign its SHA-256 with the verified workflow
identity, and attaches the statement on HashBin. Source claims come from the workload
credential, not from a publisher-supplied commit string. The artifact manifest and signed
statement should name the same full commit id.

Owner setup, once:

1. Link the publishing HashBin account to the DBA account that will own the policy.
2. Create a DBA GitHub workload trust policy for this repository's numeric id, restricted to
   `refs/heads/main` and this workflow (`curtcox/P2PMFA/.github/workflows/ci.yml@refs/heads/main`).
   Permit audience `hashbin.org` and action `hashbin:content:write`. Keep fork PRs and bearer
   credentials disabled. Set spending/credential limits in the policy and publishing account.
3. Fund those two accounts. Publication buys **one month** of retention, plus HashBin's
   **one cent** for the provenance statement; DBA also charges for workload exchange and
   provenance signing. Check their current prices and budget caps before enabling it.
4. Set repository variable `P2PMFA_HASHBIN_POLICY` to the policy's `wtp_…` id, then run CI
   on `main`. A policy id is not a secret. Removing that variable disables future publication.

No policy is created or enabled by this code. Production deploy settings are independent.
Failed runs can leave a paid upload without its statement if signing or attachment fails;
check the failed step before retrying. Publication is not transactional. Retention expires
unless someone extends it on HashBin; it is not permanent hosting.

The job summary links the content page and statement id. The `p2pmfa-publication` CI artifact
keeps a JSON receipt with the commit, archive SHA-256, content id, URL, statement id and run URL.
Download the archive from that content page, inspect its public “Where it came from” statement,
and compare its commit and hash with a trusted CI run and an independent rebuild as above.
Publishing source does not make a code-safety or external-audit claim. No identity-app data,
pair keys, response notes or opening keys are part of this operation.
