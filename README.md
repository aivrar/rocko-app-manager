# Rocko App Manager

[![Agent Rocko App](https://img.shields.io/badge/Agent%20Rocko-App%20v1.5-3159ff?style=flat-square)](https://github.com/aivrar/AgentRocko)
[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e?style=flat-square)](LICENSE)

Official starter app, workspace hub, and visual **App Builder** for [**Agent Rocko**](https://github.com/aivrar/AgentRocko) ([agentrocko.com](https://agentrocko.com)).

## What It Does

Agent Rocko keeps its core lean by running optional workspaces and creative studios as isolated **Rocko Apps** inside its Canvas UI. **Rocko App Manager** (`v1.2.0`) is your hub for managing and building them:

- **Visual App Builder:** Pick a starting recipe (*Blank Canvas + SQLite*, *Creative Tool*, *Wrap GitHub Repo*, or *Custom Python App*), configure GPU/VRAM/timeout and Python runtime needs, and generate a validated `rocko-app.json` blueprint without hand-editing JSON.
- **Pin & Organize Workspace Apps:** Keep a shared shortlist of active apps visible to both you and your agents.
- **Queue GitHub Repos to Wrap:** Drop any GitHub repository URL into your workspace queue so Rocko can scaffold, test, and publish a clean isolated wrapper app.

## Install in Agent Rocko

1. Open [**Agent Rocko**](https://github.com/aivrar/AgentRocko) and go to **Apps → Discover** (or **Apps → Installed**, where it is bundled by default).
2. Search `rocko-app-manager` (or `topic:agent-rocko-app`) and click **Install**.
3. Click **Open in Canvas** to start building or managing apps alongside your agents.

## More Rocko Apps

- [rocko-daw](https://github.com/aivrar/rocko-daw) — AI-native multi-track DAW with Web Audio synth, piano roll, MIDI, and FluidSynth
- [rocko-3d-studio](https://github.com/aivrar/rocko-3d-studio) — Image-to-3D GLB/PBR generator wrapping `microsoft/TRELLIS.2`
- [rocko-lora-studio](https://github.com/aivrar/rocko-lora-studio) — Flux, Wan 2.1, and SDXL LoRA training studio wrapping `ostris/ai-toolkit`
- [rocko-talking-studio](https://github.com/aivrar/rocko-talking-studio) — Audio-driven lip-sync talking-head video studio wrapping `TMElyralab/MuseTalk`

Documentation: [Rocko Apps Guide](https://github.com/aivrar/AgentRocko/wiki/Rocko-Apps) · [agentrocko.com](https://agentrocko.com)
