# Quick Update

**Capture faster. Communicate smarter.**

Quick Update is a lightweight desktop utility that transforms meeting notes, screenshots and references into structured prompts for your preferred AI assistant. The compact Windows app can stay on top of your browser, meeting app, or editor. Capture and prompt generation work locally without an account, API key, backend, or internet connection.

## Install on Windows x64

Public downloads are on hold. Once an approved Windows x64 release is available, follow the link from the [official website](https://quickupdate.sithikaweerasinghe.com) to [GitHub Releases](https://github.com/SithikaWeerasinghe/quick-update-desktop/releases).

1. Get `Quick-Update-1.0.0-Windows-x64-Setup.exe` and `SHA256SUMS.txt` from the same tagged GitHub release.
2. Compare the installer's SHA-256 hash with its entry in `SHA256SUMS.txt`. Stop if the file or hash is missing or the values differ.

   ```powershell
   Get-FileHash -Algorithm SHA256 -LiteralPath '.\Quick-Update-1.0.0-Windows-x64-Setup.exe'
   ```

3. Run the installer only if your device policy permits it, then open **Quick Update** from Start. To uninstall, close Quick Update and select it under **Settings → Apps → Installed apps**. See the [privacy documentation](PRIVACY.md) for local session storage.

The existing candidate is unsigned. The owner has authorized an unsigned v1.0.0 release after a fresh installer passes final verification and clean Windows testing. Public distribution remains on hold. Windows may display **Unknown publisher** or a SmartScreen warning, and organizational policy may block the installer. Follow your device policy and leave Windows security protections enabled. The checksum verifies the file against the release listing. Publisher identity requires separate verification. [Microsoft SmartScreen guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)

v1 has no configured automatic update mechanism. Check the official GitHub release page for newer approved installers and follow the release instructions.

## Capture and generate a prompt

1. In **Quick Capture**, add a note, paste an Evidence or Reference screenshot, or open **URL** to add an HTTP or HTTPS reference. Click **Add Update** to save. Existing update cards allow note and link edits, screenshot previews, and role changes.
2. Choose **Generate Prompt**. Select the **Developer**, **QA**, or **General** template in the Prompt Workspace, then review or edit the text.
3. Choose **Copy Complete Prompt** and paste it into your assistant. Choose **Copy All Screenshots** next and paste the combined contact sheet separately.
4. If the collection is split, copy and paste each numbered batch before selecting the next. Evidence uses labels such as `E01` and references use `R01`. Each label links the screenshot to its source update. If the captured updates change, regenerate the prompt before exporting.

The title-bar appearance button switches between **Developer Mode**, a charcoal appearance, and **QA / General Mode**, a light green-gray appearance. Both support the same workflow. The appearance setting is independent of the prompt template and survives restart and Clear All. The pin button toggles always-on-top.

## Keyboard shortcuts

| Shortcut | Workspace | Action |
| --- | --- | --- |
| `Ctrl+T` or `Ctrl+Enter` | Capture | Add the current update and refocus the note |
| `Ctrl+V` | Capture | Paste an Evidence screenshot or ordinary text |
| `Ctrl+Shift+V` | Capture | Paste a Reference screenshot |
| `Ctrl+L` | Capture | Open and focus the reference URL field |
| `Ctrl+G` | Capture | Generate the prompt and open the Prompt Workspace |
| `Ctrl+Shift+C` | Prompt | Copy the complete, up-to-date prompt |
| `Escape` | Both | Close a preview or confirmation dialog, or dismiss an active URL form |

## Local storage and privacy

Quick Update keeps one active session in `%APPDATA%\quick-update-desktop`, independent of the install directory. It stores notes, links, and prompt data in `current-session.json`, screenshot files in `session-images`, and the appearance preference in `preferences.json`. Captured data is stored as regular local files without encryption at rest. The app does not upload captured data or fetch reference pages automatically. Explicitly opening a link launches it in your browser. Review sensitive content before pasting it into any external tool.

## Clipboard and screenshot limitations

See [PRIVACY.md](PRIVACY.md) for details on local storage, Clear All, and external sharing.

- Each copy replaces the current clipboard item. The receiving application determines whether an image paste is accepted, and some services may resize it.
- A contact sheet is a single labeled image. Quick Update scales images proportionally as needed and splits larger collections to stay within canvas and clipboard limits. Review original-resolution screenshots in the app’s preview.
- Prompt and screenshots are pasted separately. Quick Update does not analyze screenshot content or read reference websites when generating a prompt.

## Development and packaging

Use Node.js 24 and npm. Build the Windows x64 installer on Windows.

```powershell
npm ci
npm start
npm run lint
npm run typecheck
npm test
npm run make -- --platform=win32 --arch=x64
```

Electron Forge writes the Squirrel installer, full package, and release manifest to `out\make\squirrel.windows\x64`. The application uses Electron, React, TypeScript, and Vite.

See [CHANGELOG.md](CHANGELOG.md) for release notes and [SECURITY-REVIEW.md](SECURITY-REVIEW.md) for the release checklist.

## License

Quick Update's first-party code is licensed under the [MIT License](LICENSE), copyright (c) 2026 Sithika Weerasinghe.

See [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) for bundled dependency notices. Windows packages also include Electron and Chromium notices.
