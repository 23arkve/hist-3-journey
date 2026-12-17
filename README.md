# hist-3-journey — *Home, and Onward*

Interactive 3D train journey built with **React + Vite + React Three Fiber (`@react-three/fiber` + `@react-three/drei`)** for History 3. Scroll through the full reflection essay (`reflection-final.md`) to ride one continuous railway from warm Tarlac plains, up through present-day Session Road in Baguio like a tram (with multi-storey shops and cafés, jeepneys, taxis, passersby, pine-and-house-packed hills, drifting fog, and waving friends), and out into dreamy sunny rolling blue-and-purple flower hills under a bright blue sky.

## Run Locally

```bash
npm install
npm run dev
```

## Structure

- `reflection-final.md` — Source reflection text imported verbatim into the scrollable essay panel.
- `src/data/journeyData.ts` — Verbatim parser for `reflection-final.md` and quiet scenic railway waypoints.
- `src/scene/journeySpline.ts` — Single continuous arc-length-parameterized `CatmullRomCurve3` railway, two bridge spans, layered terrain heightfield, and gradual daylight atmosphere blending.
- `src/scene/TrainTrack.tsx` — Continuous gravel ballast and steel rails, instanced wooden sleepers and lineside poles, two bridges, and plain timber railway platforms.
- `src/scene/Train.tsx` & `src/scene/PassengerGirl.tsx` — Articulated 2-car train (locomotive + hollow panoramic passenger coach) with the seated girl passenger (shoulder-length dark hair, red top) by the right-hand window, spinning wheels, and `dt`-integrated steam puffs.
- `src/scene/JourneyRig.tsx` — Single-authority `useFrame` controller syncing the scrollable essay panel with the train, outside & window-seat cameras, viewport framing offset, and light-space texel-snapped soft shadows.
- `src/data/sessionRoadData.ts` — Session Road building palettes, hillside house colors, traffic, passerby styles, and customizable specs for her four waving friends.
- `src/scene/SessionRoad.tsx` & `src/scene/SessionRoadFriends.tsx` — Heavily instanced low-poly Session Road boulevard (sloping street, curbs, sidewalks, crosswalks, multi-storey shops/cafés, awnings, street lamps, overhead tram wires, hillside houses, white Baguio taxis, colorful jeepneys, passersby with jackets & umbrellas, drifting fog wisps) and the four distinct waving friends.
- `src/scene/SkyDome.tsx`, `src/scene/TerrainAndScenery.tsx`, & `src/scene/BarthsBoundary.tsx` — 3-stop gradient sky dome, layered foreground/midground/distant mountains, varied instanced trees, GPU-swaying grass and 760+ blue/purple rolling-hill flowers (with touches of pink and fresh green), big fluffy white cumulus clouds, gliding birds, and Barth's abstract translucent boundary rings.
- `src/components/HudOverlay.tsx` & `src/components/IntroScroll.tsx` — Scrollable verbatim essay panel (right on desktop, bottom on small screens), Outside / Window Seat camera toggle, Auto-Ride, and traditional parchment scroll landing window (`Pirata One` & `Archivo` fonts).

## Controls

- **Scroll the essay** (or hold **`W` / `S`** / scroll over the scene): Move the train forward or backward
- **`Space`** (or **Auto-Ride**): Start or pause a calm, hands-free ride synced with the essay
- **`V`** (or **Outside / Window Seat**): Switch between following the train and sitting inside by the window
- **Click + Drag**: Look around from either view
