# Quick Update v1.0.0 security review

**Reviewed December 13, 2026. Public distribution remains on hold pending final installer verification and clean Windows testing.**

## Owner decisions — December 13, 2026

- Approved the first-party MIT license for Quick Update v1.0.0.
- Accepted the documented residual `tar` and `glob` build-tool risks for v1.0.0 only, conditional on the build mitigations below. The findings remain open. Changes to the toolchain, build inputs, or risk exposure require a new review.
- Authorized unsigned v1.0.0 distribution once the fresh installer passes final verification and clean Windows testing. Disclose Unknown Publisher and SmartScreen limitations and respect Windows security controls and device policy.

## Scope and evidence

The review covers the Windows x64 desktop application, the Electron runtime, the local and release build environments, and the path from source to a GitHub Release asset. Inputs include the npm lockfile, the dependency and advisory metadata, the packaging code, the application code and the Windows artifacts. The older Squirrel installer predates the Electron update. An npm audit covers npm dependencies within its selected scope. Shipped Electron includes Chromium, Node.js and native components, and Squirrel ships native installer tools, so the production audit alone cannot establish their security. [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security)

- Full audit, exit 1. **19 dependency entries** with **1 high, 18 moderate, 0 critical**. The entries represent **23 distinct advisories** across two packages. The table lists each advisory once. The dependency paths below include npm's inherited findings.
- Production audit, exit 0. **0 findings**.
- Electron 43.9.2, Forge 8.0.1 and Packager 20.3.1 are locked. The earlier critical tar advisory is outside the current locked version's affected range. Electron 43 is scheduled to reach end of life on January 5, 2027. Recheck runtime support and fixes when approving the final build. [Original tar advisory](https://github.com/advisories/GHSA-23hp-3jrh-7fpw) · [Electron release schedule](https://releases.electronjs.org/schedule)

## Affected dependency paths, exposure and controls

### T — tar 7.5.24

- **Paths.** The Forge CLI reaches Forge Core and Core Utils, and Forge CLI, Core and other Forge plugins and makers consume the shared types and utilities. Both `@electron-forge/core-utils@8.0.1` and `@electron-forge/shared-types@8.0.1` declare `@electron/rebuild@4.2.1` (requested as `^4.2.0`) → `node-gyp@12.4.0` → `tar@7.5.24` (requested as `^7.5.4`). The lockfile resolves one affected tar copy.
- **Shipped and reachable.** The shipped app ASAR does not contain tar or node-gyp. The production dependency graph and inspected Windows packages contain no native Node add-ons requiring a rebuild. The normal Quick Update launch, lint and test paths do not call node-gyp header extraction. Forge's packaging workflow checks for native add-ons and could reach it if an add-on or build configuration changes. node-gyp's local and downloaded header extraction uses the async API. It verifies downloaded checksums after extraction, so that verification does not protect the extraction step. Host Node 24.13.1 has native zstd.
- **Fix.** The advisory table gives the first fixed upstream release. Resolving all currently reported tar issues requires at least 8.0.2. No compatible fixed tar version was found within node-gyp 12.4.0's declared range. npm lists node-gyp 13.2.0 with `tar ^8.0.2`, while the current Electron Rebuild release requires node-gyp 12.x. Use a compatible upstream Electron Rebuild/Forge release that takes the fixed node-gyp line, then rerun packaging and audits. The available registry versions do not establish compatibility for a forced override.
- **Mitigation and residual risk.** The current Windows build uses the locked toolchain and has no native add-ons or user-supplied archives in its ordinary packaging inputs. A compromised build input, cache, host or future native add-on could change that exposure. The v1.0.0 acceptance requires a clean Windows build workspace, a dedicated standard user, trusted registries and release inputs, isolated caches, and no signing or release secrets in dependency install or package steps. Verify external archives before processing them and stop for re-review if a native rebuild or untrusted archive becomes necessary. Compatible upstream fixes remain the preferred remediation.

### G — glob 7.2.3

| Entry point | Locked path to the affected copy | Reachability |
| --- | --- | --- |
| ESLint | `eslint@8.57.1 → file-entry-cache@6.0.1 → flat-cache@3.2.0 → rimraf@3.0.2 → glob@7.2.3` | Lint runs. The repository's lint script leaves ESLint caching off. The advisory condition was not observed. |
| TypeScript lint integration | `@typescript-eslint/eslint-plugin@5.62.0 → @typescript-eslint/parser@5.62.0 / @typescript-eslint/utils@5.62.0 / @typescript-eslint/type-utils@5.62.0 → ESLint`. The type-utils package also reaches utils. | These packages use the same ESLint chain through peer dependencies. |
| Windows Squirrel maker | `@electron-forge/maker-squirrel@8.0.1 → electron-winstaller@5.4.4 → @electron/asar@3.4.1 → glob@7.2.3` and `electron-winstaller@5.4.4 → temp@0.9.4 → rimraf@2.6.3 → glob@7.2.3`. | Windows installer creation loads this tooling. The reviewed Squirrel path reads package metadata from the local ASAR using `extractFile`. Traversal with the reported ignore conditions was not observed. |
| Linux makers | `@electron-forge/maker-deb@8.0.1 → electron-installer-debian@4.0.0` and `@electron-forge/maker-rpm@8.0.1 → electron-installer-redhat@4.0.0`, each through `electron-installer-common@0.10.4 → glob@7.2.3` or `electron-installer-common@0.10.4 → @electron/asar@3.4.1 → glob@7.2.3`. | These are Linux-maker paths outside the Windows release workflow. |

- **Shipped.** The affected glob is absent from the inspected app ASAR and the production dependency graph. Packager and its Universal path use `@electron/asar@4.3.4 → glob@14.0.7`, beyond the advisory's affected range.
- **Fix.** Glob 14.0.6 is the first fixed release named by the advisory. The legacy consumers above pin glob 7 through semver ranges or transitively through rimraf. No compatible glob 7 fix was identified. Upgrade the affected parent toolchains when they support the fixed line. For lint, coordinate ESLint and TypeScript ESLint compatibility. For Squirrel, use a compatible maker/winstaller update. Avoid npm's proposed breaking maker downgrade and forced overrides.
- **Mitigation and residual risk.** GitHub's published range includes glob 7.2.3. Installed glob 7 uses a different ignore implementation from the advisory's example, so the exact trigger in these paths remains unconfirmed. Use a release checkout and staging directory without braces, keep secrets and user session files outside the workspace, and inventory the package after generation. Unexpected contents or a reachable unsafe traversal block the release and require re-review. The v1.0.0 deferral is conditional on these mitigations.

## Individual advisories

The package/path column refers to the versioned paths above. The corresponding section supplies each row's distribution status, reachable build path, mitigations and compatibility limits. “First fixed” means the advisory's upstream version, which may require changing the parent dependency. The dispositions describe recommended remediation. Owner acceptance of residual risk is limited to v1.0.0 and the documented mitigations.

| Package and path | Severity | Advisory | Conditions and impact | First fixed | Recommended disposition |
| --- | --- | --- | --- | --- | --- | --- |
| glob 7.2.3 (G) | moderate | [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) / CVE-2026-144291 | Absolute ignore patterns can fail under a brace-containing working directory or root, allowing excluded files into a traversal. Applicability of the modern advisory's exact implementation to glob 7 is unconfirmed. | 14.0.6 | Fix |
| tar 7.5.24 (T) | high | [GHSA-25mm-r35j-6hgm](https://github.com/advisories/GHSA-25mm-r35j-6hgm) / CVE-2026-140252 | A synchronous extraction that encounters a failed entry may never complete. The reviewed node-gyp path uses asynchronous extraction. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4) / CVE-2026-140244 | An untrusted archive with nested symlinks can create links outside the intended extraction directory. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-jmj2-9c5q-vw73](https://github.com/advisories/GHSA-jmj2-9c5q-vw73) / CVE-2026-140245 | Untrusted archive symlinks can defeat containment when extraction encounters certain entry-path endings. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-hqgx-p3r3-2cfg](https://github.com/advisories/GHSA-hqgx-p3r3-2cfg) / CVE-2026-140246 | On non-Windows hosts, inconsistent separator interpretation can let archive symlinks escape containment. The release target and build host for this review are Windows. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-gvrf-jx37-rjv5](https://github.com/advisories/GHSA-gvrf-jx37-rjv5) / CVE-2026-140247 | Archive links that traverse an earlier symlink can escape a lexical containment check. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-6wwr-g865-f46r](https://github.com/advisories/GHSA-6wwr-g865-f46r) / CVE-2026-140248 | Nested archive symlinks can resolve outside the extraction root. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-4pf9-5fpx-xmr6](https://github.com/advisories/GHSA-4pf9-5fpx-xmr6) / CVE-2026-140249 | A chain of archive symlinks can produce links that resolve outside the extraction directory. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-3wwj-8j6r-q339](https://github.com/advisories/GHSA-3wwj-8j6r-q339) / CVE-2026-140250 | Chained archive symlinks can evade symlink containment checks. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-98v3-7xjr-fg83](https://github.com/advisories/GHSA-98v3-7xjr-fg83) / CVE-2026-140251 | Async extraction may hang when an archive entry and its link target compete for related path reservations. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-wpwg-r92p-fjjh](https://github.com/advisories/GHSA-wpwg-r92p-fjjh) / CVE-2026-140234 | Malformed name fields containing NUL bytes can be interpreted inconsistently and can crash async parsing. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-rgjp-p5j7-w36x](https://github.com/advisories/GHSA-rgjp-p5j7-w36x) / CVE-2026-140235 | Malformed PAX extended-header records can be parsed inconsistently and forge entry metadata. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-qv2w-fc3h-pm27](https://github.com/advisories/GHSA-qv2w-fc3h-pm27) / CVE-2026-140236 | Malformed archive metadata can desynchronize entry boundaries and produce inconsistent interpretations across parsers. | 8.0.0 | Fix |
| tar 7.5.24 (T) | moderate | [GHSA-p96f-8xj2-g85p](https://github.com/advisories/GHSA-p96f-8xj2-g85p) / CVE-2026-140237 | Malformed PAX metadata can move otherwise hidden bytes across an entry boundary, exposing misleading file content to downstream consumers. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-mpg7-vg3p-wc3m](https://github.com/advisories/GHSA-mpg7-vg3p-wc3m) / CVE-2026-140238 | Forged archive metadata can influence the output path. A subsequent build or install step that uses overwritten files increases the impact on Windows. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-ffhw-4r4q-5cwv](https://github.com/advisories/GHSA-ffhw-4r4q-5cwv) / CVE-2026-140239 | Archive-wide PAX metadata can supply unexpected link targets to consumers that rely on strict parsing; impact depends on downstream handling. | 8.0.0 | Fix |
| tar 7.5.24 (T) | high | [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp) / CVE-2026-140240 | Untrusted archives with costly path reservations can exhaust memory or CPU during extraction. | 8.0.2 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-72fp-85cc-g945](https://github.com/advisories/GHSA-72fp-85cc-g945) / CVE-2026-140241 | Malformed zstd input may crash a host without native zstd support. The verified build host exposes native zstd. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-xm6h-2993-3ch9](https://github.com/advisories/GHSA-xm6h-2993-3ch9) / CVE-2026-140230 | Path reservations for deeply nested symlink targets can exhaust memory in async extraction. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-9hmx-4f52-v64x](https://github.com/advisories/GHSA-9hmx-4f52-v64x) / CVE-2026-140231 | Decompression and queued entries can consume memory despite ratio limits. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-9239-v992-p74f](https://github.com/advisories/GHSA-9239-v992-p74f) / CVE-2026-140229 | Untrusted compressed archives can defeat the intended memory bound and exhaust the process. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-5qxq-cgm8-6j7r](https://github.com/advisories/GHSA-5qxq-cgm8-6j7r) / CVE-2026-140119 | Deep symlink targets can exhaust heap during async path reservation. | 8.0.0 | Defer with mitigation |
| tar 7.5.24 (T) | high | [GHSA-343g-5v7x-x325](https://github.com/advisories/GHSA-343g-5v7x-x325) / CVE-2026-140118 | Unbounded symlink target paths can exhaust memory during async path reservation. | 8.0.0 | Defer with mitigation |

## Runtime and privacy

Existing controls include a sandboxed renderer, context isolation, disabled Node integration, trusted-window and main-frame IPC validation, popup, navigation and permission restrictions, bounded screenshot and clipboard input, a production CSP with a hashed inline initializer and network restrictions, and ASAR integrity and load-only-ASAR fuses. Preserve these controls in the final artifact. The build machine is a separate trust boundary and is outside the renderer sandbox.

The privacy documentation covers local unencrypted notes and screenshot files, clipboard retention, user-initiated sharing and Clear All. Clear All removes the active session's files and keeps the appearance preference. A clean Windows uninstall/reinstall test is still needed to establish uninstall data retention.

The public history contains a non-no-reply author address on 11 commits. The effective local author and committer identities match the project's personal owner records. A limited scan of 147 tracked historical blobs found a placeholder in the old `.env.example` and no common token or private-key patterns. This scan has limited coverage. Configure the personal GitHub no-reply address for future repository commits and consider GitHub's private-address push protection. Any decision on historical exposure belongs to the owner. [GitHub commit email guidance](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address)

## Unsigned Windows distribution for v1.0.0

The December 6 candidate's Setup executable, packaged Quick Update executable and Squirrel Update executable report `NotSigned`. The existing Setup SHA-256 is `bb36b331b3689a9b936f4b8bc8312129ffc90303745763066fc18213e34fd0d2`. This identifies the older candidate and must not be reused for a rebuilt artifact.

Windows may show **Unknown publisher** or a SmartScreen reputation warning. Some device policies block unsigned executables. Follow the device's security controls. Publish the final SHA-256 beside the executable on the same official GitHub release, and have users stop on any mismatch. Checksums provide integrity against the published value. Authenticode gives users an additional way to verify the publisher. Windows can warn for newly signed files without reputation. [Microsoft SmartScreen guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)

For a signed release, use a trusted Authenticode signing identity in an isolated signing stage and timestamp signatures. Sign the packaged executable after packager resource/fuse changes and before Squirrel embeds it. Sign the outer Setup after the final resource edit in Forge's postMake hook. Verify the final app, Squirrel helper and Setup signature status and generate new hashes after signing. v1 does not configure an automatic update feed or updater, so updates use GitHub Releases and manual installation. [Electron Forge signing guide](https://www.electronforge.io/guides/code-signing/code-signing-windows)

## Stage 07 verification

- On Windows x64 with Node.js 24.13.1 and npm 11.8.0, npm ci, lint and typecheck exited 0. The automated suite passed 31 of 31 tests. The Electron manifest, lockfile, installed package, runtime binary and packaged smoke test all reported 43.9.2.
- Forge built an unpacked Windows x64 test application in a temporary directory. The first-party license and third-party notices were present alongside Electron and Chromium notices. The app launched with the production CSP, renderer Node globals absent and the expected fuses. Session and window-pin IPC worked, and the app closed cleanly.
- Full and production audits returned the results above. The original installer remains the December 6 artifact. Fresh installation and uninstall testing remain release gates.

## Release-readiness checklist

- [x] First-party MIT license prepared for Sithika Weerasinghe, with third-party notices retained separately.
- [x] Review the full and production npm audits and document every remaining advisory and affected path.
- [x] Owner accepted the documented tar and glob build-tool risks for v1.0.0, subject to the specified build mitigations.
- [x] Owner authorized unsigned v1.0.0 distribution after final installer verification and clean Windows testing, with disclosure of Windows policy limitations.
- [ ] Build a fresh Windows x64 installer from the approved source and record the commit and toolchain. Verify the app version, Electron version, signatures or unsigned status, first-party and third-party notices, and Squirrel manifest/package consistency. Generate the final SHA-256 and verify it against the exact installer proposed for publication.
- [ ] Test the exact installer as a standard user on clean Windows x64. Observe Windows warnings under default policy and test install, Start-menu launch, offline capture, text and screenshot export, recovery after restart, Clear All, uninstall and reinstall. Record what remains in `%APPDATA%` and confirm the uninstall instructions.
- [ ] Confirm final public release approval after the installer passes verification and clean Windows testing. Tag the tested commit and publish the exact installer, checksum file and release notes on GitHub Releases. Keep the official website download disabled until the published asset, checksum and URL are verified.
