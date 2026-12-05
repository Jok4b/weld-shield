# Weld Shield

A free, open-source Chrome extension that protects your eyes from sudden bright flashes in videos, like welding arcs in DIY and repair videos.

Instead of darkening the whole video, Weld Shield finds just the bright spot and covers it with a dark green, welding-mask-style lens. You keep watching everything else normally.

## Features

- Covers only the glare, not the whole video
- Dims the whole picture for a moment when there's a sudden big flash
- Works on most sites with HTML5 video, including YouTube
- Works in fullscreen
- Adjustable sensitivity and shield darkness
- Runs 100% in your browser. Nothing is uploaded or tracked.

## Install (developer mode)

1. Download this repo (green **Code** button → **Download ZIP**) and unzip it.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `weld-shield` folder.

## How it works

Several times per second, Weld Shield looks at a tiny copy of each video frame, finds the areas that are much brighter than a set level, and places a soft dark patch over them. Bright scenes such as snow or sky are ignored, so only real glare gets covered.

Some sites protect their video so extensions can't read it. Weld Shield skips those videos.

## Roadmap

- Smarter detection of dangerous flashing and strobe effects, to help people with photosensitive epilepsy
- Firefox and Edge support
- Per-site on/off

## Contributing

Issues and pull requests are welcome.

## License

MIT
