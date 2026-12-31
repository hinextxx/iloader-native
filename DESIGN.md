# iloader-native

This is an unofficial macOS and Windows x64 port of [iloader](https://github.com/nab138/iloader). The primary task is to install a chosen build on the selected device with the current Apple ID. Keep the original two-column workspace, header links, section order, direct actions, shortcuts and dialogs. At narrow window widths stack the sections in reading order. Use platform text, keyboard focus, window controls and file pickers. No browser, dashboards or new workflows.

Use the shadcn-nsh theme through shared controls in src/ui. Background, card, foreground, muted, border, destructive, primary, secondary and ring roles follow light and dark mode. Use system text at 12–14 pt for hints and controls, 16 pt section titles, 22 pt app title, spacing multiples of 4 pt, 32 pt controls, theme corners and 1 pt separators. Keep the upstream app logo and use the library's SVG icons. Label every field and action. Show meaningful empty, busy, success and error states. Support Tab, Enter, Space, Escape and the original Command or Control shortcuts.

## Motion inventory

Keep the library's motion tokens and platform reduced-motion behavior. Prefer short opacity changes (120 ms), standard dialog transitions and immediate feedback to actions. Never animate progress independently of the operation.

- Buttons, fields and rows show hover, focus, pressed, disabled and selected states. Checks and options use the themed mark and selection changes.
- Startup, refresh, sign-in, logout and deletion show a pending state followed by the actual result. Reveal or hide the credentials form on Add or Cancel.
- Two-factor and certificate-limit dialogs enter above the current view, restore focus on dismissal and allow certificate expansion and selection. Device pairing shows a cancelable dialog only after 100 ms, selection follows success.
- Installation shows stage-local progress, real transfer rates and an ETA when size is known. Show indeterminate progress when the provider gives no total. Keep a cache hit visible throughout signing and placement. Cancellation and retry apply only to downloads. The result stays until dismissal. Keep permission and verification requests accessible above progress.
- App IDs, certificates and pairing lists retain data during refresh where possible. Keep the original confirmation prompts for resets, pairing deletion and export. Batch placement updates in sequence.
- Settings switch between preset and custom input, apply the locale and credential mode after saving, and load download cache details on demand. The log dialog filters records without stealing focus as events arrive.
- Notifications fade in and out. Detailed errors, confirmations, update prompts and management dialogs use the same overlay behavior. Scrolling and window resizing follow the system.

## Windows

Use Control for workspace shortcuts. Keep the menu hidden until Alt or F10 so that it takes no space in the workspace. Show links to Apple's device software and service help when needed. Keep the portable app in a dedicated directory and offer manual ZIP installation if the updater cannot safely replace its contents. Only macOS offers deferred installation.

## AppKit review

Reviewed at the original 800 × 600 window size, a 420-point narrow window and centered dialogs. Screen captures use synthetic accounts and devices. The test-only diagnostics below the forms are absent from the app.

| Group | Result |
| --- | --- |
| Radius, surfaces, color | Light and dark cards, dialogs, inputs and button corners use the native theme. Added a dark tile under the white arrow in the upstream logo. |
| Type, spacing, alignment | Reviewed Chinese and English layouts. The narrow layout stacks the two columns. Constrained the width of text beside links so long recovery advice wraps inside dialogs. |
| Controls and states | Verified accessible field labels, masking, focus ring, hover, selection, disabled states, empty lists, validation errors and success and failure dialogs. The separate mouse-down frame and screen-reader narration have not been reviewed. |
| Motion and keyboard | Checked modal dismissal and interaction after the exit transition, verification focus, shortcut dispatch, selection after cancellation, and delayed pairing. Reduced-motion paths use system preferences. The system-wide setting was left unchanged. |
| Platform | AppKit screenshots cover both appearances, saved accounts, verification, pairing, certificates, App IDs, logs and installer results. Hardware prompts and Apple authentication still require an attended device session. |
