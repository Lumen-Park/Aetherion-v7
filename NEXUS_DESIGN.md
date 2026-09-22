# Nexus interface refresh

Aetherion now uses an interlocking Nexus A across the SVG mark, favicon, loading screen, conversation avatars, and interactive Three.js sculpture. Three softly beveled ribbons frame an open core. Pearl, chrome, smoked glass, and restrained blue-gray highlights replace the mixed material treatment.

The overview is a responsive launchpad with workspace, agent, mission and Council entry points. Its Council metrics are fetched with cancellation and a ten-second timeout; disconnected and demonstration sessions display explicit unavailable states rather than fabricated statistics. The overview clock uses the device timezone and no longer calls an external IP geolocation service.

The institution navigation includes a searchable native dialog with arrow-key selection, Enter navigation, Escape dismissal, empty results, focus return, and a responsive all-pages menu. Ctrl/Cmd+K opens page search outside the workspace. Ctrl/Cmd+Shift+K opens it everywhere. The workspace retains Ctrl/Cmd+K for its existing conversation commands. A navigation button also makes page search available by touch.

Motion respects device reduced-motion preferences and the saved Aetherion motion setting. High-contrast appearance retains opaque surfaces. The loading bar is indeterminate and never claims a percentage of work completed.

## Review locally

From dashboard, install locked dependencies with npm ci, then run npm run dev. Set VITE_PUBLIC_DEMO=true for the explicitly labeled design preview. The development-only /tests/brand-harness.html page displays the loading experience without delaying real startup. It is not a production route.

Validation: production Vite build and all 21 existing Node tests pass. The build retains the existing Three.js chunk-size warning. Live Council/backend operation and configured identity providers require the deployment services; local review covers the demonstration and unavailable states.
