# Quick Update privacy

Quick Update processes captured notes, screenshots, reference links, and generated prompts on your device. It works without an account or API key. It has no application telemetry, cloud sync, or automatic upload of captured data.

The current session is saved in `%APPDATA%\quick-update-desktop` by default. Notes, links, templates, and generated or edited prompts are stored in `current-session.json`. Screenshots are stored in `session-images`, and the appearance preference is stored in `preferences.json`. These are ordinary local files without application-level encryption at rest. Other software with access to your Windows profile, backups, or synced folders may be able to read them.

Copy actions put data on the Windows clipboard. Windows clipboard history or sync may retain a copy, depending on your settings. Pasting into an external AI service shares the selected text or images with that service under its own privacy terms. Explicitly opening a reference link opens it in your default browser.

**Clear All** deletes the active session and its local screenshot files after confirmation and retains the appearance preference. It does not securely erase deleted files or remove copies already held in the clipboard, backups, or external services.

## Uninstalling

Quick Update stores its session separately from the application files. Data retention after uninstall has not been verified for the v1 installer. To remove the active session before uninstalling, use **Clear All** and confirm. The appearance preference is retained by Clear All.
