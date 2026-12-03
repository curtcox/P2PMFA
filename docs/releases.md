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
