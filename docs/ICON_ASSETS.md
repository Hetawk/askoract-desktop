# Desktop app icons

All Tauri application icons use the project-owned robot doctor artwork. The
portrait source remains unchanged at
[`src/assets/logo_futuristic-robot-doctor-ui-assistant.png`](../src/assets/logo_futuristic-robot-doctor-ui-assistant.png).

[`src/assets/askoract-app-icon-master.png`](../src/assets/askoract-app-icon-master.png)
is the square 1024×1024 master composition: an upper-body crop of the mascot on
a dark blue-to-teal background. Tauri's generated
[`src-tauri/icons/icon.png`](../src-tauri/icons/icon.png) is 512×512; the
original portrait source and square master remain separate and unchanged by
generation. No Tauri/Vue scaffold artwork is used.

## Generated files

| File(s) | Dimensions / contents |
|---|---|
| `src/assets/askoract-app-icon-master.png` | 1024×1024 source master |
| `icon.png` | 512×512 Tauri CLI output |
| `32x32.png` | 32×32 |
| `128x128.png` | 128×128 |
| `128x128@2x.png` | 256×256 |
| `Square30x30Logo.png`, `Square44x44Logo.png`, `Square71x71Logo.png`, `Square89x89Logo.png`, `Square107x107Logo.png`, `Square142x142Logo.png`, `Square150x150Logo.png`, `Square284x284Logo.png`, `Square310x310Logo.png` | Windows tile sizes named in each filename |
| `StoreLogo.png` | 50×50 |
| `icon.ico` | Multi-resolution Windows icon: 32 (first), 16, 24, 48, 64, and 256px — classic BMP/DIB frames (not PNG-compressed) |
| `icon.icns` | Multi-resolution macOS icon: legacy 16px and 32px image/mask chunks, plus PNG chunks at 32, 64, 128, 256, 512, and 1024px |

The configured bundle icons are listed in
[`src-tauri/tauri.conf.json`](../src-tauri/tauri.conf.json). Windows NSIS also
sets `bundle.windows.nsis.installerIcon` and `uninstallerIcon` to
`icons/icon.ico` — without that, setup `.exe` files keep the generic NSIS
glyph even when the app icon is branded.

PNG/ICNS variants were generated with the project-local Tauri v2 CLI from the
square master. To regenerate those without mixing in mobile assets, direct the
generator to a temporary output directory, then copy only the desktop files
listed above:

```powershell
npm run tauri -- icon src/assets/askoract-app-icon-master.png --output .icon-generator-output
```

After regenerating PNG/ICNS (or whenever `icon.ico` must be NSIS-safe), rebuild
the Windows ICO with classic BMP/DIB frames:

```powershell
py -3.12 scripts/regen_windows_ico.py
```

The CLI also emits `64x64.png` and Android/iOS assets. Those are not included in
the requested desktop icon set; add mobile assets only if a mobile target is
approved.

The PNG and ICO dimensions and ICNS container structure were checked. Native
icon rendering still requires review on Windows, macOS, and Linux; generating
assets alone does not verify a platform bundle.
