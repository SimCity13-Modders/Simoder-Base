/**
 * @summary SimCity UI asset composition policy owned by Simoder-Base.
 *
 * The host only delivers raw `SimCityData` stylesheet text, font bytes, asset bytes and
 * `.layout` JSON. Which stylesheets form the HUD/Launcher cascade, which autogen classes are
 * retained, and how CSS/fonts/layouts are composed are Base UI semantics.
 */

/** Verified original authoring stylesheet instance IDs in `SimCityData` load order. */
export const COMPATIBILITY_BASE_STYLE_IDS: number[] = [
    0x92319616, 0x40969046, 0x8145af53, 0xd743498e,
    0x0292afe2, 0x14d97bd3, 0x06dec864, 0xcd6dd755,
];

/** Full 12-stylesheet HUD + FrontEnd cascade order verified against `SimCity_App.package`. */
export const COMPATIBILITY_HUD_STYLE_IDS: number[] = [
    0x92319616, 0x40969046, 0x24e582ba, 0x7f44f9ee,
    0x8145af53, 0x06dec864, 0xcd6dd755, 0x0292afe2,
    0xd743498e, 0x14d97bd3, 0x2cf7a6e3, 0x5d342a03,
];

/** Curated autogen 9-slice families retained in the compact Launcher fallback bundle. */
export const LAUNCHER_ACTIVE_AUTOGEN_CLASSES: string[] = [
    "btn-genericNormal",
    "btn-genericRollover",
    "btn-genericDown",
    "btn-genericDisabled",
    "btn-generic-toggleNormal",
    "btn-generic-toggleRollover",
    "btn-generic-toggleDown",
    "btn-generic-toggleDisabled",
    "btn-generic-toggleSelectedNormal",
    "btn-generic-toggleSelectedRollover",
    "btn-generic-toggleSelectedDown",
    "btn-generic-toggleSelectedDisabled",
    "window",
    "rlvr-window",
    "popup_white_glass_style",
];

/** Layout type/group identifiers used only for validation and diagnostics. */
export const TYPE_LAYOUT = 0x67771f5c;
export const GROUP_LAYOUT = 0x0b074e5a;

/** Maximum recursive `.layout` inlining depth and total visited nodes. */
export const MAX_LAYOUT_INLINE_DEPTH = 32;
export const MAX_LAYOUT_INLINE_NODES = 4096;

