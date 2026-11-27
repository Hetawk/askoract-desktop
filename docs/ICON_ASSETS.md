# Desktop app icons

All Tauri application icons use the project-owned robot doctor artwork. The
portrait source remains unchanged at
[`src/assets/logo_futuristic-robot-doctor-ui-assistant.png`](../src/assets/logo_futuristic-robot-doctor-ui-assistant.png).

[`src-tauri/icons/icon.png`](../src-tauri/icons/icon.png) is the square 1024×1024
master composition: an upper-body crop of the mascot on a dark blue-to-teal
background. The generated platform variants are derived from that master; no
Tauri/Vue scaffold artwork is used.

## Generated files

| File(s) | Dimensions / contents |
|---|---|
| `icon.png` | 1024×1024 master |
| `32x32.png` | 32×32 |
| `128x128.png` | 128×128 |
| `128x128@2x.png` | 256×256 |
| `Square30x30Logo.png`, `Square44x44Logo.png`, `Square71x71Logo.png`, `Square89x89Logo.png`, `Square107x107Logo.png`, `Square142x142Logo.png`, `Square150x150Logo.png`, `Square284x284Logo.png`, `Square310x310Logo.png` | Windows tile sizes named in each filename |
| `StoreLogo.png` | 50×50 |
| `icon.ico` | Multi-resolution Windows icon: 16, 32, 48, 64, 128, and 256px |
| `icon.icns` | Multi-resolution macOS icon: 16, 32, 64, 128, 256, 512, and 1024px PNG chunks |

The configured bundle icons are listed in
[`src-tauri/tauri.conf.json`](../src-tauri/tauri.conf.json). When regenerating,
use the Tauri icon generator from the square master after installing the
project's npm dependencies, then verify every expected output and size.

The PNG and ICO dimensions and ICNS container structure were checked. Native
icon rendering still requires review on Windows, macOS, and Linux; generating
assets alone does not verify a platform bundle.
