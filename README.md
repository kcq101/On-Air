# On Air

A kids' video studio for phones. Pick a show, stand in front of the camera, and record a 60-second video with TV graphics baked in, or use Free Play to run the show live (for example, mirrored to a TV). Shows come in two shapes: tall (9:16, phone) and wide (16:9, TV). Everything runs on the device: no accounts, no servers, no uploads.

Live at: https://kcq101.github.io/On-Air/

## Files

| File | What it does |
|---|---|
| `index.html` | Screens and layout |
| `styles.css` | Big, kid-friendly UI |
| `app.js` | Screen flow: home → studio → 3-2-1 → record → review; settings form |
| `settings.js` | Defaults, plus saving on the device (localStorage) |
| `camera.js` | Front/back camera, mic, background removal (MediaPipe selfie segmenter), shared MediaPipe loader |
| `renderer.js` | Draws each frame (720×1280 tall or 1280×720 wide): format background → kid → format foreground |
| `recorder.js` | MediaRecorder (MP4 H.264 when possible, otherwise WebM), save and share |
| `faces.js` | Face tracking (MediaPipe Face Landmarker, up to 2 faces), only while a prop is on |
| `props.js` | Face props (hats, glasses, masks, ears) drawn in code |
| `audio.js` | Mixes mic + sound effects into the recording |
| `gfx.js` | Shared drawing helpers |
| `format-news.js` | News Desk show |
| `format-videostar.js` | Video Star show (parody video channel) |
| `format-live.js` | Live Stream show (parody game stream; puts the kid in a webcam box via `camRect`) |

## Adding a show format

1. Create `format-<name>.js` that exports `{ id, name, emoji, color, create(settings, sfx, shape) }`. `shape` is `"tall"` or `"wide"`; keep a layout table for each (see `LAYOUTS` in `format-news.js`). The object that `create()` returns must provide `start(t)`, `onRecordStart(t)`, `drawBack(ctx, t)`, `drawFront(ctx, t)` and `buttons`, and can set `camRect` `{ x, y, w, h, focusY }` to show the kid in a box instead of the whole picture. Use `format-news.js` as the template.
2. In `app.js`, import it, add it to `FORMATS`, and remove it from `COMING_SOON`.
3. If it has its own text, add defaults in `settings.js` and fields in the Settings form in `index.html`.

## Dependencies (loaded from a CDN, cached after the first visit)

- `@mediapipe/tasks-vision@1.2.3` from jsDelivr (about 15 MB of WebAssembly)
- The selfie segmenter model from Google's model storage, with a Hugging Face mirror as fallback
- The face landmarker model (about 4 MB), loaded the first time a prop is used
- The Oswald and Fredoka fonts from Google Fonts
